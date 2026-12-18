#!/usr/bin/env python3
"""
Static asset upload for Workers when Wrangler cannot authenticate (for example when deploying
through the Cloudflare API connector). Mirrors Wrangler's protocol:

  manifest <dir> <out.json>          -> {"/path": {"hash": blake3(base64(content)+ext)[:32], "size": n}}
  upload <dir> <manifest.json> <session.json>
                                     -> uploads the buckets requested by the upload session with the
                                        session's short-lived JWT and prints the completion JWT.
The session JSON is the result of POST /accounts/{id}/workers/scripts/{name}/assets-upload-session.
"""
import base64, json, mimetypes, os, sys, urllib.request, uuid
from blake3 import blake3

def files(root):
    for d, _, names in os.walk(root):
        for n in sorted(names):
            p = os.path.join(d, n)
            yield '/' + os.path.relpath(p, root).replace(os.sep, '/'), p

def file_hash(path):
    content = open(path, 'rb').read()
    ext = os.path.splitext(path)[1][1:]
    return blake3(base64.b64encode(content) + ext.encode()).hexdigest()[:32], len(content)

def manifest(root, out):
    m = {}
    for rel, p in files(root):
        h, size = file_hash(p)
        m[rel] = {'hash': h, 'size': size}
    json.dump(m, open(out, 'w'), indent=1)
    print(f'{len(m)} files, {sum(v["size"] for v in m.values())} bytes')

def upload(root, manifest_path, session_path):
    m = json.load(open(manifest_path))
    session = json.load(open(session_path))
    session = session.get('result', session)
    by_hash = {v['hash']: rel for rel, v in m.items()}
    jwt = session['jwt']
    completion = None
    for bucket in session.get('buckets', []):
        boundary = uuid.uuid4().hex
        body = b''
        for h in bucket:
            p = os.path.join(root, by_hash[h].lstrip('/'))
            ctype = mimetypes.guess_type(p)[0] or 'application/octet-stream'
            data = base64.b64encode(open(p, 'rb').read())
            body += (f'--{boundary}\r\nContent-Disposition: form-data; name="{h}"; filename="{h}"\r\n'
                     f'Content-Type: {ctype}\r\n\r\n').encode() + data + b'\r\n'
        body += f'--{boundary}--\r\n'.encode()
        account = session['account_id']
        req = urllib.request.Request(
            f'https://api.cloudflare.com/client/v4/accounts/{account}/workers/assets/upload?base64=true',
            data=body, method='POST',
            headers={'Authorization': f'Bearer {jwt}', 'Content-Type': f'multipart/form-data; boundary={boundary}'})
        with urllib.request.urlopen(req, timeout=120) as r:
            res = json.load(r)
        if not res.get('success'):
            sys.exit(f'upload failed: {res.get("errors")}')
        completion = res['result'].get('jwt') or completion
        print(f'uploaded bucket of {len(bucket)} files')
    print('COMPLETION_JWT=' + (completion or jwt))

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'manifest': manifest(sys.argv[2], sys.argv[3])
    elif cmd == 'upload': upload(sys.argv[2], sys.argv[3], sys.argv[4])
    else: sys.exit(__doc__)
