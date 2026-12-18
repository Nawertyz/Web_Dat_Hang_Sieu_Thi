/** Authentication, authorization (replacing the legacy trust-the-phone model) and account security. */
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { signToken } from '../../src/lib/jwt';
import { api, login, one, run } from './helpers';

describe('FR-AUTH login and registration', () => {
  it('TC-AUTH-001 customer, employee and admin log in with migrated hashed passwords', async () => {
    const kh = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: '0901111111', password: '123456' },
    });
    expect(kh.status).toBe(200);
    expect(kh.body).toMatchObject({ role: 'KhachHang', maKH: 1, redirectUrl: '/index.html', isAdmin: false });
    const nv = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: '0901000003', password: '123456' },
    });
    expect(nv.body).toMatchObject({ role: 'NhanVien', redirectUrl: '/admin/index.html' });
    const ad = await api('/api/store/auth/login', { method: 'POST', body: { phone: 'ADMIN', password: '123456' } });
    expect(ad.body).toMatchObject({ role: 'Admin', isAdmin: true });
  });

  it('TC-AUTH-002 wrong password, unknown phone and locked accounts are refused', async () => {
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0902222222', password: 'sai' } })).status,
    ).toBe(401);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0999999999', password: 'x' } })).body
        .message,
    ).toBe('SDT chưa được đăng ký');
    const locked = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: '0904444444', password: '123456' },
    });
    expect(locked.status).toBe(401);
    expect(locked.body.message).toContain('Không nhận hàng nhiều lần');
    const lockedNv = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: '0901000006', password: '123456' },
    });
    expect(lockedNv.status).toBe(401);
  });

  it('TC-AUTH-003 five failures within 15 minutes throttle the account (429)', async () => {
    for (let i = 0; i < 5; i++)
      await api('/api/store/auth/login', { method: 'POST', body: { phone: '0905555555', password: 'bad' } });
    const res = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: '0905555555', password: '123456' },
    });
    expect(res.status).toBe(429);
  });

  it('TC-AUTH-004 no default admin password when the admin account is missing', async () => {
    await run("DELETE FROM TaiKhoan WHERE Role = 'Admin'");
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: 'admin', password: '123456' } })).status,
    ).toBe(401);
  });

  it('TC-AUTH-005 register validates input, stores a hash and rejects duplicates', async () => {
    const bad = await api('/api/store/auth/register', {
      method: 'POST',
      body: { fullName: 'A', phone: '123', password: '123456' },
    });
    expect(bad.status).toBe(400);
    const ok = await api('/api/store/auth/register', {
      method: 'POST',
      body: { fullName: 'Khách Mới', phone: '0911222333', email: 'moi@example.com', password: 'matkhau1' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
    const stored = await one<{ Password: string }>('SELECT Password FROM TaiKhoan WHERE Username = ?', '0911222333');
    expect(stored!.Password.startsWith('pbkdf2-sha256$')).toBe(true);
    expect(stored!.Password).not.toContain('matkhau1');
    const dup = await api('/api/store/auth/register', {
      method: 'POST',
      body: { fullName: 'X', phone: '0911222333', password: '123456' },
    });
    expect(dup.status).toBe(400);
    const dupEmail = await api('/api/store/auth/register', {
      method: 'POST',
      body: { fullName: 'X', phone: '0911222334', email: 'MOI@example.com', password: '123456' },
    });
    expect(dupEmail.status).toBe(400);
  });
});

describe('NFR-SEC tokens and object-level authorization', () => {
  it('TC-SEC-001 forged, tampered, expired and alg=none tokens are rejected', async () => {
    const forged = await signToken(
      { username: '0902222222', role: 'KhachHang', maKH: 2, maNV: null },
      'another-secret-another-secret-another-secret',
    );
    expect((await api('/api/store/users/0902222222', { token: forged })).status).toBe(401);
    const real = await login('0901111111');
    const [h, , s] = real.split('.');
    const payload = btoa(
      JSON.stringify({ sub: '0902222222', role: 'Admin', maKH: 2, iss: 'LYNMart', aud: 'LYNMartUsers', exp: 9e9 }),
    ).replace(/=+$/, '');
    expect((await api('/api/admin/customers', { token: `${h}.${payload}.${s}` })).status).toBe(401);
    const none = `${btoa(JSON.stringify({ alg: 'none' }))}.${payload}.`;
    expect((await api('/api/admin/customers', { token: none })).status).toBe(401);
    const expired = await signToken(
      { username: '0901111111', role: 'KhachHang', maKH: 1, maNV: null },
      env.JWT_SECRET,
      1_000_000,
    );
    expect((await api('/api/store/users/0901111111', { token: expired })).status).toBe(401);
  });

  it('TC-SEC-002 customer data by phone requires the owner token (legacy IDOR closed)', async () => {
    const token = await login('0901111111');
    for (const path of [
      '/api/store/users/0902222222',
      '/api/store/cart/0902222222',
      '/api/store/orders/by-phone/0902222222',
    ]) {
      expect((await api(path)).status).toBe(401);
      expect((await api(path, { token })).status).toBe(403);
    }
    expect(
      (await api('/api/store/users/0902222222', { method: 'PUT', token, body: { password: 'hacked1' } })).status,
    ).toBe(403);
    expect((await api('/api/store/users/0901111111', { token })).body.fullName).toBe('Nguyễn Văn Long');
    expect((await api('/api/store/orders/by-phone/0901111111', { token })).body.length).toBeGreaterThan(0);
  });

  it('TC-SEC-003 locking a customer revokes access immediately', async () => {
    const token = await login('0907777777');
    expect((await api('/api/store/cart/0907777777', { token })).status).toBe(200);
    await run("UPDATE AdminCustomerStatus SET IsLocked = 1, Reason = 'Kiểm thử' WHERE MaKH = 7");
    const res = await api('/api/store/cart/0907777777', { token });
    expect(res.status).toBe(401);
    expect(res.body.message).toContain('Kiểm thử');
    const status = await api('/api/store/auth/session-status', { token });
    expect(status.body).toMatchObject({ isLocked: true, reason: 'Kiểm thử' });
  });

  it('TC-SEC-004 session-status without a token reveals nothing about other accounts', async () => {
    const res = await api('/api/store/auth/session-status?phone=0909999999');
    expect(res.body).toEqual({ isLocked: false, exists: false, reason: '' });
  });

  it('TC-SEC-005 malformed JSON and oversized bodies are rejected cleanly', async () => {
    const { exports } = await import('cloudflare:workers');
    const res = await exports.default.fetch(
      new Request('https://x/api/store/auth/login', { method: 'POST', body: '{bad' }),
    );
    expect(res.status).toBe(400);
    const big = await exports.default.fetch(
      new Request('https://x/api/store/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: 'x'.repeat(70000) }),
      }),
    );
    expect(big.status).toBe(413);
  });

  it('TC-SEC-006 SQL injection attempts are treated as data', async () => {
    const res = await api(`/api/store/products?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    const login = await api('/api/store/auth/login', {
      method: 'POST',
      body: { phone: "' OR '1'='1", password: "' OR '1'='1" },
    });
    expect(login.status).toBe(401);
  });
});

describe('FR-AUTH-05 password reset with emailed code', () => {
  it('TC-AUTH-010 reset needs the emailed code; wrong code counted; code single use', async () => {
    const generic = await api('/api/store/auth/forgot-password', { method: 'POST', body: { phone: '0903333333' } });
    expect(generic.status).toBe(200);
    const unknown = await api('/api/store/auth/forgot-password', { method: 'POST', body: { phone: '0988888888' } });
    expect(unknown.body.message).toBe(generic.body.message);
    // No SMTP in tests: the email lands in EmailOutbox (background task).
    let body = '';
    for (let i = 0; i < 50 && !body; i++) {
      body =
        (
          await one<{ BodyText: string }>(
            "SELECT BodyText FROM EmailOutbox WHERE ToEmail = 'trang@gmail.com' ORDER BY Id DESC",
          )
        )?.BodyText ?? '';
      if (!body) await new Promise((r) => setTimeout(r, 20));
    }
    const code = /(\d{6})/.exec(body)![1];
    // Legacy behaviour (reset by phone only) is gone.
    expect(
      (
        await api('/api/store/auth/reset-password', {
          method: 'POST',
          body: { phone: '0903333333', password: 'moi12345' },
        })
      ).status,
    ).toBe(400);
    const wrong = code === '000000' ? '111111' : '000000';
    expect(
      (
        await api('/api/store/auth/reset-password', {
          method: 'POST',
          body: { phone: '0903333333', code: wrong, password: 'moi12345' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/api/store/auth/reset-password', {
          method: 'POST',
          body: { phone: '0903333333', code, password: 'moi12345' },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await api('/api/store/auth/reset-password', {
          method: 'POST',
          body: { phone: '0903333333', code, password: 'khac1234' },
        })
      ).status,
    ).toBe(400);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0903333333', password: 'moi12345' } }))
        .status,
    ).toBe(200);
  });

  it('TC-AUTH-011 profile password change requires the current password', async () => {
    const token = await login('0908888888');
    expect(
      (
        await api('/api/store/users/0908888888', {
          method: 'PUT',
          token,
          body: { password: 'newpass1', currentPassword: 'sai' },
        })
      ).status,
    ).toBe(400);
    const ok = await api('/api/store/users/0908888888', {
      method: 'PUT',
      token,
      body: { password: 'newpass1', currentPassword: '123456' },
    });
    expect(ok.status).toBe(200);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0908888888', password: 'newpass1' } }))
        .status,
    ).toBe(200);
  });

  it('TC-AUTH-012 changing phone renames the login and returns a new token', async () => {
    const token = await login('0910000000');
    const res = await api('/api/store/users/0910000000', { method: 'PUT', token, body: { phone: '0910000001' } });
    expect(res.status).toBe(200);
    expect(res.body.phone).toBe('0910000001');
    expect((await api('/api/store/users/0910000001', { token: res.body.token })).status).toBe(200);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0910000001', password: '123456' } }))
        .status,
    ).toBe(200);
    expect((await api('/api/store/users/0910000000', { token })).status).toBe(401);
  });
});
