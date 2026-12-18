/**
 * Minimal HS256 JWT (RFC 7519) with Web Crypto. Only HS256 is accepted, so tokens with
 * "alg":"none" or a different algorithm are rejected. Lifetime matches the legacy API (8 hours).
 */
import type { AuthUser } from '../env';

const encoder = new TextEncoder();
const ISSUER = 'LYNMart';
const AUDIENCE = 'LYNMartUsers';
export const TOKEN_TTL_SECONDS = 8 * 60 * 60;

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const b64urlJson = (value: unknown): string => b64url(encoder.encode(JSON.stringify(value)));
const fromB64url = (value: string): Uint8Array =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function signToken(user: AuthUser, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' });
  const payload = b64urlJson({
    sub: user.username,
    role: user.role,
    maKH: user.maKH,
    maNV: user.maNV,
    iss: ISSUER,
    aud: AUDIENCE,
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_TTL_SECONDS,
  });
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(new Uint8Array(signature))}`;
}

export async function verifyToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<AuthUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    if (header.alg !== 'HS256') return null;
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromB64url(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!valid) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
    if (claims.iss !== ISSUER || claims.aud !== AUDIENCE) return null;
    if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) return null;
    if (!['Admin', 'NhanVien', 'KhachHang'].includes(claims.role)) return null;
    return {
      username: String(claims.sub),
      role: claims.role,
      maKH: Number.isSafeInteger(claims.maKH) ? claims.maKH : null,
      maNV: Number.isSafeInteger(claims.maNV) ? claims.maNV : null,
    };
  } catch {
    return null;
  }
}
