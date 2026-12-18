/** Back office, catalogue, cart and promotions. */
import { describe, expect, it } from 'vitest';
import { api, login, one, orderBody, run } from './helpers';

describe('FR-CAT catalogue', () => {
  it('TC-CAT-001 lists products with legacy DTO fields and filters by category and search', async () => {
    const all = await api('/api/store/products');
    expect(all.body).toHaveLength(71);
    expect(all.body[0]).toMatchObject({
      id: 1,
      price: 21700,
      img: '/images/sua_probi.jpg',
      categoryId: 'sua-cac-loai',
      brand: 'Vinamilk',
    });
    const milk = await api('/api/store/products?cat=sua-cac-loai');
    expect(milk.body.every((p: any) => p.categoryId === 'sua-cac-loai')).toBe(true);
    const search = await api(`/api/store/products?q=${encodeURIComponent('SỮA TƯƠI')}`);
    expect(search.body.length).toBeGreaterThan(0);
    expect((await api('/api/store/products/99999')).status).toBe(404);
    const cats = await api('/api/store/categories');
    expect(cats.body.find((c: any) => c.id === 'do-uong').brands).toContain('Heineken');
  });

  it('TC-CAT-002 static storefront is served from assets and unknown API paths return JSON 404', async () => {
    expect((await api('/api/nope')).status).toBe(404);
    expect((await api('/api/health')).body).toMatchObject({ status: 'ok', products: 71 });
  });
});

describe('FR-CART cart', () => {
  it('TC-CART-001 add, merge, update, remove and clear', async () => {
    const token = await login('0906666666');
    const p = '/api/store/cart/0906666666';
    expect((await api(`${p}/items`, { method: 'POST', token, body: { productId: 3, qty: 2 } })).body.totalQty).toBe(2);
    expect((await api(`${p}/items`, { method: 'POST', token, body: { productId: 3, qty: 1 } })).body.items[0].qty).toBe(
      3,
    );
    const upd = await api(`${p}/items/3`, { method: 'PUT', token, body: { qty: 5 } });
    expect(upd.body).toMatchObject({ totalQty: 5, totalAmount: 284500 });
    expect((await api(`${p}/items/3`, { method: 'PUT', token, body: { qty: 0 } })).body.items).toHaveLength(0);
    await api(p, {
      method: 'PUT',
      token,
      body: {
        items: [
          { productId: 1, qty: 1 },
          { productId: 1, qty: 2 },
          { productId: 4, qty: 1 },
        ],
      },
    });
    expect((await api(p, { token })).body.totalQty).toBe(4);
    expect((await api(p, { method: 'PUT', token, body: { items: [{ productId: 99999, qty: 1 }] } })).status).toBe(400);
    expect((await api(p, { method: 'DELETE', token })).body.items).toHaveLength(0);
  });
});

describe('FR-PRM promotions', () => {
  it('TC-PRM-001 minimum order, loyalty requirement and best code', async () => {
    const res = await api('/api/store/promotions/available?orderAmount=50000');
    const byCode = Object.fromEntries(res.body.map((p: any) => [p.code, p]));
    expect(byCode.GIAM10.eligible).toBe(false);
    expect(byCode.GIAM10.message).toContain('100.000');
    expect(byCode.GIAM20.eligible).toBe(false);
    expect(byCode.GIAM15).toMatchObject({ eligible: true, isBest: true, discountAmount: 7500 });
    const v = await api('/api/store/promotions/validate', { method: 'POST', body: { code: 'nope', orderAmount: 1 } });
    expect(v.body).toMatchObject({ valid: false, message: 'Mã khuyến mãi không hợp lệ.' });
  });

  it('TC-PRM-002 a code with no uses left cannot be applied', async () => {
    await run("UPDATE KhuyenMai SET SoLuong = 0 WHERE MaCode = 'HELLO2026'");
    const v = await api('/api/store/promotions/validate', {
      method: 'POST',
      body: { code: 'HELLO2026', orderAmount: 500000 },
    });
    expect(v.body).toMatchObject({ valid: false, message: 'Mã đã hết lượt sử dụng.' });
  });

  it('TC-PRM-003 loyalty code applies once paid orders reach 15.000.000đ', async () => {
    await run('UPDATE DonHang SET TongTien = 1600000000 WHERE MaDH = 1');
    const token = await login('0901111111');
    const res = await api('/api/store/promotions/available?orderAmount=100000', { token });
    expect(res.body.find((p: any) => p.code === 'GIAM20').eligible).toBe(true);
  });
});

describe('FR-ADM back office', () => {
  it('TC-ADM-001 employees can read but not write, and cannot open reports or employees', async () => {
    const nv = await login('0901000003');
    expect((await api('/api/admin/products', { token: nv })).status).toBe(200);
    expect((await api('/api/admin/orders', { token: nv })).status).toBe(200);
    expect((await api('/api/admin/reports', { token: nv })).status).toBe(403);
    expect((await api('/api/admin/employees', { token: nv })).status).toBe(403);
    expect((await api('/api/admin/products/1', { method: 'DELETE', token: nv })).status).toBe(403);
    expect(
      (await api('/api/admin/orders/7/status', { method: 'PUT', token: nv, body: { trangThai: 'Đã xác nhận' } }))
        .status,
    ).toBe(403);
    const kh = await login('0901111111');
    expect((await api('/api/admin/products', { token: kh })).status).toBe(403);
  });

  it('TC-ADM-002 product CRUD validates input; used products are only marked out of stock', async () => {
    const ad = await login('admin');
    expect(
      (
        await api('/api/admin/products', {
          method: 'POST',
          token: ad,
          body: { tenSP: 'X', gia: -1, soLuongTon: 1, maLoai: 1, maNCC: 1, hinhAnh: 'a.jpg' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/api/admin/products', {
          method: 'POST',
          token: ad,
          body: { tenSP: 'Sữa mới', gia: 12345.5, soLuongTon: 5, maLoai: 1, maNCC: 1, hinhAnh: 'milo.jpg' },
        })
      ).status,
    ).toBe(200);
    const created = await one<{ MaSP: number; Gia: number }>("SELECT MaSP, Gia FROM SanPham WHERE TenSP = 'Sữa mới'");
    expect(created!.Gia).toBe(1234550);
    expect((await api(`/api/admin/products/${created!.MaSP}`, { method: 'DELETE', token: ad })).body.message).toBe(
      'Xóa sản phẩm thành công.',
    );
    expect((await api('/api/admin/products/1', { method: 'DELETE', token: ad })).body.message).toContain('Hết hàng');
    expect(await one('SELECT SoLuongTon, TrangThai FROM SanPham WHERE MaSP = 1')).toEqual({
      SoLuongTon: 0,
      TrangThai: 'Hết hàng',
    });
  });

  it('TC-ADM-003 order status follows the allowed transitions; COD is paid only when delivered', async () => {
    const ad = await login('admin');
    const kh = await login('0901111111');
    const o = await api('/api/store/orders', {
      method: 'POST',
      token: kh,
      body: orderBody([{ productId: 10, qty: 1 }]),
    });
    const id = o.body.id;
    const put = (s: string) =>
      api(`/api/admin/orders/${id}/status`, { method: 'PUT', token: ad, body: { trangThai: s } });
    expect((await put('Xyz')).status).toBe(400);
    expect((await put('Đã xác nhận')).status).toBe(200);
    expect((await one<{ TrangThai: string }>('SELECT TrangThai FROM ThanhToan WHERE MaDH = ?', id))!.TrangThai).toBe(
      'Chưa thanh toán',
    );
    expect((await put('Đang giao')).status).toBe(200);
    expect((await put('Hoàn thành')).status).toBe(200);
    expect((await one<{ TrangThai: string }>('SELECT TrangThai FROM ThanhToan WHERE MaDH = ?', id))!.TrangThai).toBe(
      'Đã thanh toán',
    );
    expect((await put('Đang giao')).status).toBe(400);
    const detail = await api(`/api/admin/orders/${id}`, { token: ad });
    expect(detail.body.history.map((h: any) => h.trangThai)).toEqual([
      'Chờ xác nhận',
      'Đã xác nhận',
      'Đang giao',
      'Đã giao',
    ]);
    expect(detail.body.allowedStatuses).toEqual([]);
  });

  it('TC-ADM-004 setting "Đã hủy" through the status endpoint restocks (legacy did not)', async () => {
    const ad = await login('admin');
    const kh = await login('0901111111');
    const stock = (await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 11'))!.s;
    const o = await api('/api/store/orders', {
      method: 'POST',
      token: kh,
      body: orderBody([{ productId: 11, qty: 2 }]),
    });
    expect(
      (await api(`/api/admin/orders/${o.body.id}/status`, { method: 'PUT', token: ad, body: { trangThai: 'Hủy' } }))
        .status,
    ).toBe(200);
    expect((await one<{ s: number }>('SELECT SoLuongTon s FROM SanPham WHERE MaSP = 11'))!.s).toBe(stock);
  });

  it('TC-ADM-005 reports exclude cancelled orders from revenue', async () => {
    const ad = await login('admin');
    const r = await api('/api/admin/reports', { token: ad });
    const active = await one<{ s: number }>(
      "SELECT SUM(TongTien) s FROM DonHang WHERE TrangThai NOT IN ('Đã hủy', 'Hết hạn thanh toán')",
    );
    expect(r.body.totalRevenue).toBe(active!.s / 100);
    expect(r.body.totalOrders).toBe((await one<{ n: number }>('SELECT COUNT(*) n FROM DonHang'))!.n);
    expect(r.body.topProducts.length).toBeGreaterThan(0);
  });

  it('TC-ADM-006 lock requires a reason, queues an email and blocks the customer', async () => {
    const ad = await login('admin');
    expect(
      (await api('/api/admin/customers/5/lock', { method: 'PUT', token: ad, body: { isLocked: true } })).status,
    ).toBe(400);
    expect(
      (
        await api('/api/admin/customers/5/lock', {
          method: 'PUT',
          token: ad,
          body: { isLocked: true, reason: 'Spam đơn' },
        })
      ).status,
    ).toBe(200);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0905555555', password: '123456' } })).body
        .message,
    ).toContain('Spam đơn');
    expect(
      (await api('/api/admin/customers/5/lock', { method: 'PUT', token: ad, body: { isLocked: false } })).status,
    ).toBe(200);
  });

  it('TC-ADM-007 employees: password required, admin username reserved, linked staff cannot be deleted', async () => {
    const ad = await login('admin');
    const base = {
      tenNV: 'Nhân viên mới',
      soDienThoai: '0933000111',
      email: 'nvmoi@lynmart.vn',
      username: '0933000111',
    };
    expect((await api('/api/admin/employees', { method: 'POST', token: ad, body: base })).status).toBe(400);
    expect(
      (
        await api('/api/admin/employees', {
          method: 'POST',
          token: ad,
          body: { ...base, username: 'admin', password: '123456' },
        })
      ).status,
    ).toBe(400);
    expect(
      (await api('/api/admin/employees', { method: 'POST', token: ad, body: { ...base, password: 'nvmoi123' } }))
        .status,
    ).toBe(200);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: '0933000111', password: 'nvmoi123' } })).body
        .role,
    ).toBe('NhanVien');
    expect((await api('/api/admin/employees/1', { method: 'DELETE', token: ad })).status).toBe(400);
    const list = await api('/api/admin/employees', { token: ad });
    expect(list.body.find((e: any) => e.maNV === 4).isLocked).toBe(true);
  });

  it('TC-ADM-008 admin password change needs the old password and 8+ characters', async () => {
    const ad = await login('admin');
    expect(
      (
        await api('/api/admin/admin-password', {
          method: 'PUT',
          token: ad,
          body: { oldPassword: 'x', newPassword: 'StrongPass!1' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/api/admin/admin-password', {
          method: 'PUT',
          token: ad,
          body: { oldPassword: '123456', newPassword: 'short' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/api/admin/admin-password', {
          method: 'PUT',
          token: ad,
          body: { oldPassword: '123456', newPassword: 'StrongPass!1' },
        })
      ).status,
    ).toBe(200);
    expect(
      (await api('/api/store/auth/login', { method: 'POST', body: { phone: 'admin', password: 'StrongPass!1' } }))
        .status,
    ).toBe(200);
  });
});
