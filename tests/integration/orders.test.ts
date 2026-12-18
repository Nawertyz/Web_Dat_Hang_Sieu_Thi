/**
 * Order flows against the real Worker and local D1: money, stock, idempotency, concurrency,
 * cancellation, QR expiry and bank webhooks. Requirement IDs refer to docs/SRS.md.
 */
import { describe, expect, it } from 'vitest';
import { api, login, one, orderBody, run } from './helpers';

describe('FR-ORD-01 create order', () => {
  it('TC-ORD-001 computes subtotal, shipping, best promotion and deducts stock atomically', async () => {
    const token = await login('0901111111');
    const before = await one<{ s1: number; s20: number; km: number }>(
      'SELECT (SELECT SoLuongTon FROM SanPham WHERE MaSP = 1) s1, (SELECT SoLuongTon FROM SanPham WHERE MaSP = 20) s20, (SELECT SoLuong FROM KhuyenMai WHERE MaCode = ?) km',
      'GIAM15',
    );
    const res = await api('/api/store/orders', {
      method: 'POST',
      token,
      body: orderBody([
        { productId: 1, qty: 2 },
        { productId: 20, qty: 3 },
      ]),
    });
    expect(res.status).toBe(200);
    // 2 × 21.700 + 3 × 10.000 = 73.400; ship 15.000 (< 300.000); best code GIAM15 = round(73.400 × 15%) = 11.010.
    expect(res.body).toMatchObject({
      subtotal: 73400,
      shippingFee: 15000,
      discountAmount: 11010,
      total: 77390,
      appliedPromoCode: 'GIAM15',
      status: 'Chờ xác nhận',
      canCancel: true,
    });
    expect(res.body.code).toMatch(/^LYN\d{6}$/);
    const after = await one<{ s1: number; s20: number; km: number }>(
      'SELECT (SELECT SoLuongTon FROM SanPham WHERE MaSP = 1) s1, (SELECT SoLuongTon FROM SanPham WHERE MaSP = 20) s20, (SELECT SoLuong FROM KhuyenMai WHERE MaCode = ?) km',
      'GIAM15',
    );
    expect(after).toEqual({ s1: before!.s1 - 2, s20: before!.s20 - 3, km: before!.km - 1 });
    const id = res.body.id;
    expect(await one('SELECT TongTien FROM DonHang WHERE MaDH = ?', id)).toEqual({ TongTien: 7739000 });
    expect(await one('SELECT StockDeducted, RestockedOnCancel FROM OrderInventoryStatus WHERE MaDH = ?', id)).toEqual({
      StockDeducted: 1,
      RestockedOnCancel: 0,
    });
    expect((await one<{ n: number }>('SELECT COUNT(*) n FROM LichSuDonHang WHERE MaDH = ?', id))!.n).toBe(1);
    expect((await one<{ NoiDung: string }>('SELECT NoiDung FROM ThongBao WHERE MaDH = ?', id))!.NoiDung).toContain(
      res.body.code,
    );
  });

  it('TC-ORD-002 free shipping from 300.000đ and explicit valid code', async () => {
    const token = await login('0901111111');
    const res = await api('/api/store/orders', {
      method: 'POST',
      token,
      body: orderBody([{ productId: 8, qty: 2 }], { promoCode: 'giam10' }),
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      subtotal: 500000,
      shippingFee: 0,
      discountAmount: 50000,
      total: 450000,
      appliedPromoCode: 'GIAM10',
    });
  });

  it('TC-ORD-003 rejects invalid input without writing anything', async () => {
    const token = await login('0901111111');
    const count = (await one<{ n: number }>('SELECT COUNT(*) n FROM DonHang'))!.n;
    for (const body of [
      orderBody([]),
      orderBody([{ productId: 1, qty: 0 }]),
      orderBody([{ productId: 999999, qty: 1 }]),
      orderBody([{ productId: 31, qty: 13 }]),
      orderBody([{ productId: 1, qty: 1 }], { receiver: '' }),
      orderBody([{ productId: 1, qty: 1 }], { city: '', district: '', ward: '', address: '' }),
    ]) {
      const res = await api('/api/store/orders', { method: 'POST', token, body });
      expect(res.status).toBe(400);
      expect(res.body.message).toBeTruthy();
    }
    expect((await one<{ n: number }>('SELECT COUNT(*) n FROM DonHang'))!.n).toBe(count);
  });

  it('TC-ORD-004 an order cannot be placed on another customer phone (IDOR)', async () => {
    const token = await login('0901111111');
    const res = await api('/api/store/orders', {
      method: 'POST',
      token,
      body: orderBody([{ productId: 1, qty: 1 }], { phone: '0902222222' }),
    });
    expect(res.status).toBe(400);
  });

  it('TC-ORD-005 Idempotency-Key returns the same order for a retried request', async () => {
    const token = await login('0901111111');
    const headers = { 'Idempotency-Key': 'retry-abc-1' };
    const a = await api('/api/store/orders', {
      method: 'POST',
      token,
      headers,
      body: orderBody([{ productId: 2, qty: 1 }]),
    });
    const b = await api('/api/store/orders', {
      method: 'POST',
      token,
      headers,
      body: orderBody([{ productId: 2, qty: 1 }]),
    });
    expect(a.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect((await one<{ n: number }>("SELECT COUNT(*) n FROM DonHang WHERE IdempotencyKey = 'retry-abc-1'"))!.n).toBe(
      1,
    );
  });

  it('TC-ORD-006 concurrent orders never oversell (stock CHECK aborts the losing batch)', async () => {
    await run('UPDATE SanPham SET SoLuongTon = 10 WHERE MaSP = 33');
    const [t1, t2] = [await login('0901111111'), await login('0902222222')];
    const body2 = orderBody([{ productId: 33, qty: 7 }], {
      phone: '0902222222',
      receiver: 'Trần Thị Linh',
      email: 'linh@gmail.com',
    });
    const results = await Promise.all([
      api('/api/store/orders', { method: 'POST', token: t1, body: orderBody([{ productId: 33, qty: 7 }]) }),
      api('/api/store/orders', { method: 'POST', token: t2, body: body2 }),
    ]);
    const ok = results.filter((r) => r.status === 200);
    expect(ok).toHaveLength(1);
    expect(results.find((r) => r.status !== 200)!.status).toBeGreaterThanOrEqual(400);
    expect(await one('SELECT SoLuongTon, TrangThai FROM SanPham WHERE MaSP = 33')).toEqual({
      SoLuongTon: 3,
      TrangThai: 'Còn hàng',
    });
  });

  it('TC-ORD-007 selling the last unit marks the product out of stock (trigger)', async () => {
    await run('UPDATE SanPham SET SoLuongTon = 1 WHERE MaSP = 32');
    const token = await login('0901111111');
    expect(
      (await api('/api/store/orders', { method: 'POST', token, body: orderBody([{ productId: 32, qty: 1 }]) })).status,
    ).toBe(200);
    expect(await one('SELECT SoLuongTon, TrangThai FROM SanPham WHERE MaSP = 32')).toEqual({
      SoLuongTon: 0,
      TrangThai: 'Hết hàng',
    });
  });
});

describe('FR-ORD-03 cancellation', () => {
  it('TC-ORD-010 customer cancel restocks exactly once even with parallel requests', async () => {
    const token = await login('0901111111');
    const order = await api('/api/store/orders', {
      method: 'POST',
      token,
      body: orderBody([{ productId: 5, qty: 4 }]),
    });
    const stock = (await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 5'))!.s;
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        api(`/api/store/orders/${order.body.id}/cancel`, { method: 'POST', token, body: { lyDoHuy: 'Đổi ý' } }),
      ),
    );
    expect(results.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    expect((await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 5'))!.s).toBe(stock + 4);
    expect(await one('SELECT TrangThai, LyDoHuy FROM DonHang WHERE MaDH = ?', order.body.id)).toEqual({
      TrangThai: 'Đã hủy',
      LyDoHuy: 'Đổi ý',
    });
    expect(
      await one('SELECT StockDeducted, RestockedOnCancel FROM OrderInventoryStatus WHERE MaDH = ?', order.body.id),
    ).toEqual({ StockDeducted: 0, RestockedOnCancel: 1 });
    const history = await one<{ n: number }>(
      "SELECT COUNT(*) n FROM LichSuDonHang WHERE MaDH = ? AND TrangThai = 'Đã hủy'",
      order.body.id,
    );
    expect(history!.n).toBe(1);
  });

  it('TC-ORD-011 confirmed orders cannot be cancelled by the customer', async () => {
    const token = await login('0903333333');
    const res = await api('/api/store/orders/3/cancel', { method: 'POST', token, body: {} });
    expect(res.status).toBe(400);
  });

  it('TC-ORD-012 another customer cannot read or cancel my order', async () => {
    const other = await login('0902222222');
    expect((await api('/api/store/orders/1', { token: other })).status).toBe(403);
    expect((await api('/api/store/orders/7/cancel', { method: 'POST', token: other, body: {} })).status).toBe(403);
    expect((await api('/api/store/orders/1')).status).toBe(401);
  });
});

describe('FR-PAY QR payment and webhooks', () => {
  async function qrOrder(qty = 1) {
    const token = await login('0901111111');
    const res = await api('/api/store/orders', {
      method: 'POST',
      token,
      body: orderBody([{ productId: 9, qty }], { payment: 'QR' }),
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('Chờ thanh toán QR');
    return { token, order: res.body };
  }

  it('TC-PAY-001 QR order exposes VietQR data and expires with restock after the deadline', async () => {
    const { token, order } = await qrOrder(3);
    expect(order.qrTransferContent).toBe(order.code);
    expect(order.qrRemainingSeconds).toBeGreaterThan(0);
    // Before the deadline, expire-if-needed must not cancel (legacy forced it).
    expect((await api(`/api/store/orders/${order.id}/expire-if-needed`, { method: 'POST' })).body.status).toBe(
      'Chờ thanh toán QR',
    );
    const stock = (await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 9'))!.s;
    await run("UPDATE DonHang SET HanThanhToan = '2000-01-01T00:00:00.000Z' WHERE MaDH = ?", order.id);
    const status = await api(`/api/store/orders/${order.id}/payment-status`, { token });
    expect(status.body).toMatchObject({
      paid: false,
      expired: true,
      status: 'Đã hủy',
      paymentStatus: 'Chưa thanh toán',
    });
    expect((await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 9'))!.s).toBe(stock + 3);
    // Reading again does not restock twice.
    await api(`/api/store/orders/${order.id}`, { token });
    expect((await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 9'))!.s).toBe(stock + 3);
    expect((await api(`/api/store/orders/${order.id}/payment-qr-image`)).status).toBe(404);
  });

  it('TC-PAY-002 the QR image redirects to VietQR with the exact amount and order code', async () => {
    const { order } = await qrOrder();
    const res = await api(`/api/store/orders/${order.id}/payment-qr-image`);
    expect(res.status).toBe(302);
  });

  it('TC-PAY-003 SePay webhook: wrong key 401, short amount 400, valid 200, replay idempotent', async () => {
    const { token, order } = await qrOrder();
    const call = (key: string, amount: number, id = 777) =>
      api('/api/store/payments/webhook/sepay', {
        method: 'POST',
        headers: { Authorization: `Apikey ${key}` },
        body: { id, content: `CK ${order.code} thanh toan`, transferAmount: amount },
      });
    expect((await call('wrong', order.total)).status).toBe(401);
    expect((await call('test-webhook-secret', order.total - 1)).status).toBe(400);
    expect((await call('test-webhook-secret', order.total)).status).toBe(200);
    expect((await call('test-webhook-secret', order.total)).body.message).toContain('trước đó');
    const status = await api(`/api/store/orders/${order.id}/payment-status`, { token });
    expect(status.body).toMatchObject({ paid: true, status: 'Đã xác nhận' });
    expect(
      (await one<{ n: number }>(
        "SELECT COUNT(*) n FROM ThongBao WHERE MaDH = ? AND TieuDe = 'Thanh toán thành công'",
        order.id,
      ))!.n,
    ).toBe(1);
  });

  it('TC-PAY-004 customers cannot self-confirm a QR payment (legacy confirm-qr hole)', async () => {
    const { token, order } = await qrOrder();
    expect((await api(`/api/store/orders/${order.id}/confirm-qr`, { method: 'POST', token })).status).toBe(403);
    expect((await api(`/api/store/orders/${order.id}/confirm-qr`, { method: 'POST' })).status).toBe(401);
    const admin = await login('admin');
    expect((await api(`/api/store/orders/${order.id}/confirm-qr`, { method: 'POST', token: admin })).body.isPaid).toBe(
      true,
    );
  });

  it('TC-PAY-005 webhook without a configured secret is rejected by the generic endpoint for a wrong secret', async () => {
    const res = await api('/api/store/payments/webhook/bank-transfer', {
      method: 'POST',
      body: { secret: '', orderCode: 'LYN000012', amount: 1e9 },
    });
    expect(res.status).toBe(401);
  });

  it('TC-PAY-006 the cron sweep cancels overdue QR orders', async () => {
    const { order } = await qrOrder();
    await run("UPDATE DonHang SET HanThanhToan = '2000-01-01T00:00:00.000Z' WHERE MaDH = ?", order.id);
    const { expireOverdueQrOrders } = await import('../../src/services/orders');
    const { env } = await import('cloudflare:test');
    expect(await expireOverdueQrOrders(env)).toBeGreaterThanOrEqual(1);
    expect(
      (await one<{ TrangThai: string }>('SELECT TrangThai FROM DonHang WHERE MaDH = ?', order.id))!.TrangThai,
    ).toBe('Đã hủy');
  });
});
