/**
 * Back-office API (/api/admin/*) for the admin and employees, ported from AdminController.
 * Employees may read and search; writes, reports and employee management are admin-only,
 * which the legacy UI implied but the API did not fully enforce (reports were open to staff).
 */
import { Hono, type Context } from 'hono';
import type { AppBindings } from '../env';
import { requireAdminOnly, requireAdminWrite, requireAuth } from '../lib/auth';
import { DEFAULT_ITERATIONS, hashPassword, verifyPassword } from '../lib/crypto';
import { badRequest, bool, int, notFound, readJson, str } from '../lib/http';
import { fromMinor, toMinor } from '../lib/money';
import { isValidEmail, ORDER_STATUSES, type OrderStatus } from '../lib/text';
import { isValidDate, nowIso, toVnOffsetIso, vnDate, vnDayStartIso } from '../lib/time';
import { buildAccountLockEmail, sendEmail } from '../services/email';
import { ADMIN_TRANSITIONS, cancelOrder, sendOrderEmail, updateOrderStatus } from '../services/orders';

export const admin = new Hono<AppBindings>();
admin.use('*', requireAuth(['Admin', 'NhanVien']));

const iterations = (c: Context<AppBindings>) => {
  const n = Number.parseInt(c.env.PASSWORD_ITERATIONS ?? '', 10);
  return Number.isSafeInteger(n) && n >= 10_000 && n <= 100_000 ? n : DEFAULT_ITERATIONS;
};
const background = (c: Context<AppBindings>, task: Promise<unknown>) =>
  c.executionCtx.waitUntil(task.catch((e) => console.error('background task failed', String(e))));
const baseUrl = (c: Context<AppBindings>) => c.env.PUBLIC_BASE_URL ?? new URL(c.req.url).origin;

/** Revenue only counts orders that were not cancelled or expired (legacy reports counted them). */
const REVENUE_FILTER = "TrangThai NOT IN ('Đã hủy', 'Hết hạn thanh toán')";

admin.get('/categories', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT MaLoai AS maLoai, TenLoai AS tenLoai FROM LoaiSanPham ORDER BY TenLoai',
  ).all();
  return c.json(results);
});

admin.get('/suppliers', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT MaNCC AS maNCC, TenNCC AS tenNCC FROM NhaCungCap ORDER BY TenNCC',
  ).all();
  return c.json(results);
});

// ---------- Products ----------

admin.get('/products', async (c) => {
  const q = str(c.req.query('q'), 100).toLocaleLowerCase('vi');
  const categoryId = int(c.req.query('categoryId'));
  const status = str(c.req.query('status'), 50);
  const { results } = await c.env.DB.prepare(
    `SELECT sp.*, l.TenLoai, n.TenNCC FROM SanPham sp JOIN LoaiSanPham l ON l.MaLoai = sp.MaLoai
     JOIN NhaCungCap n ON n.MaNCC = sp.MaNCC
     WHERE (?1 IS NULL OR sp.MaLoai = ?1) AND (?2 = '' OR sp.TrangThai = ?2) ORDER BY sp.MaSP`,
  )
    .bind(Number.isFinite(categoryId) ? categoryId : null, status)
    .all<Record<string, unknown> & { TenSP: string; Gia: number }>();
  return c.json(
    results
      .filter((p) => !q || p.TenSP.toLocaleLowerCase('vi').includes(q))
      .map((p) => ({
        maSP: p.MaSP,
        tenSP: p.TenSP,
        gia: fromMinor(p.Gia),
        soLuongTon: p.SoLuongTon,
        trangThai: p.TrangThai,
        hinhAnh: p.HinhAnh,
        moTa: p.MoTa,
        maLoai: p.MaLoai,
        tenLoai: p.TenLoai,
        maNCC: p.MaNCC,
        tenNCC: p.TenNCC,
      })),
  );
});

async function readProduct(c: Context<AppBindings>, requireImage: boolean) {
  const body = await readJson(c.req.raw);
  const tenSP = str(body.tenSP, 200);
  const gia = Number(body.gia);
  const soLuongTon = int(body.soLuongTon);
  const maLoai = int(body.maLoai);
  const maNCC = int(body.maNCC);
  const hinhAnh = str(body.hinhAnh, 255);
  const trangThai = str(body.trangThai, 20);
  if (tenSP.length < 2) throw badRequest('Tên sản phẩm từ 2 đến 200 ký tự.');
  if (!Number.isFinite(gia) || gia < 0 || gia > 1_000_000_000) throw badRequest('Giá sản phẩm không hợp lệ.');
  if (!(soLuongTon >= 0 && soLuongTon <= 100_000)) throw badRequest('Số lượng tồn từ 0 đến 100.000.');
  if (!(maLoai > 0) || !(maNCC > 0)) throw badRequest('Vui lòng chọn danh mục và nhà cung cấp.');
  if (requireImage && !hinhAnh) throw badRequest('Vui lòng nhập ảnh sản phẩm.');
  if (trangThai && trangThai !== 'Còn hàng' && trangThai !== 'Hết hàng')
    throw badRequest('Trạng thái sản phẩm không hợp lệ.');
  if (/^javascript:/i.test(hinhAnh)) throw badRequest('Đường dẫn ảnh không hợp lệ.');
  const refs = await c.env.DB.prepare(
    'SELECT (SELECT 1 FROM LoaiSanPham WHERE MaLoai = ?) AS l, (SELECT 1 FROM NhaCungCap WHERE MaNCC = ?) AS n',
  )
    .bind(maLoai, maNCC)
    .first<{ l: number | null; n: number | null }>();
  if (!refs?.l || !refs.n) throw badRequest('Danh mục hoặc nhà cung cấp không tồn tại.');
  return {
    tenSP,
    gia: toMinor(gia),
    soLuongTon,
    maLoai,
    maNCC,
    hinhAnh,
    moTa: str(body.moTa, 2000) || null,
    trangThai: trangThai || (soLuongTon > 0 ? 'Còn hàng' : 'Hết hàng'),
  };
}

admin.post('/products', async (c) => {
  requireAdminWrite(c);
  const p = await readProduct(c, true);
  await c.env.DB.prepare(
    'INSERT INTO SanPham (TenSP, Gia, SoLuongTon, TrangThai, HinhAnh, MoTa, MaLoai, MaNCC) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(p.tenSP, p.gia, p.soLuongTon, p.trangThai, p.hinhAnh, p.moTa, p.maLoai, p.maNCC)
    .run();
  return c.json({ message: 'Thêm sản phẩm thành công.' });
});

admin.put('/products/:id{[0-9]+}', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const p = await readProduct(c, false);
  const result = await c.env.DB.prepare(
    `UPDATE SanPham SET TenSP = ?, Gia = ?, SoLuongTon = ?, TrangThai = ?, HinhAnh = CASE WHEN ? = '' THEN HinhAnh ELSE ? END,
     MoTa = ?, MaLoai = ?, MaNCC = ? WHERE MaSP = ?`,
  )
    .bind(p.tenSP, p.gia, p.soLuongTon, p.trangThai, p.hinhAnh, p.hinhAnh, p.moTa, p.maLoai, p.maNCC, id)
    .run();
  if (!result.meta.changes) throw notFound('Không tìm thấy sản phẩm.');
  // The stock trigger recomputes TrangThai only when stock changes; apply an explicit choice afterwards.
  await c.env.DB.prepare('UPDATE SanPham SET TrangThai = ? WHERE MaSP = ?').bind(p.trangThai, id).run();
  return c.json({ message: 'Cập nhật sản phẩm thành công.' });
});

/** Products referenced by orders or carts are kept (history) and marked out of stock instead. */
admin.delete('/products/:id{[0-9]+}', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const db = c.env.DB;
  if (!(await db.prepare('SELECT 1 FROM SanPham WHERE MaSP = ?').bind(id).first()))
    throw notFound('Không tìm thấy sản phẩm.');
  const used = await db
    .prepare('SELECT 1 FROM ChiTietDonHang WHERE MaSP = ?1 UNION SELECT 1 FROM DanhGia WHERE MaSP = ?1 LIMIT 1')
    .bind(id)
    .first();
  if (used) {
    await db.batch([
      db.prepare('DELETE FROM ChiTietGioHang WHERE MaSP = ?').bind(id),
      db.prepare("UPDATE SanPham SET SoLuongTon = 0, TrangThai = 'Hết hàng' WHERE MaSP = ?").bind(id),
    ]);
    return c.json({
      message: 'Sản phẩm đang được dùng trong đơn hàng. Hệ thống đã chuyển sang Hết hàng thay vì xóa cứng.',
    });
  }
  await db.batch([
    db.prepare('DELETE FROM ChiTietGioHang WHERE MaSP = ?').bind(id),
    db.prepare('DELETE FROM SanPham WHERE MaSP = ?').bind(id),
  ]);
  return c.json({ message: 'Xóa sản phẩm thành công.' });
});

// ---------- Orders ----------

admin.get('/orders', async (c) => {
  const q = str(c.req.query('q'), 100).toLocaleLowerCase('vi');
  const from = str(c.req.query('from'), 10);
  const to = str(c.req.query('to'), 10);
  const status = str(c.req.query('status'), 50);
  const { results } = await c.env.DB.prepare(
    `SELECT dh.MaDH, kh.TenKH, dh.NgayDat, dh.TongTien, dh.TrangThai FROM DonHang dh JOIN KhachHang kh ON kh.MaKH = dh.MaKH
     WHERE (?1 = '' OR dh.NgayDat >= ?1) AND (?2 = '' OR dh.NgayDat < ?2) AND (?3 = '' OR dh.TrangThai = ?3)
     ORDER BY dh.NgayDat DESC, dh.MaDH DESC LIMIT 1000`,
  )
    .bind(
      isValidDate(from) ? vnDayStartIso(from) : '',
      isValidDate(to) ? new Date(Date.parse(vnDayStartIso(to)) + 86_400_000).toISOString() : '',
      status,
    )
    .all<{ MaDH: number; TenKH: string; NgayDat: string; TongTien: number; TrangThai: string }>();
  return c.json(
    results
      .filter(
        (o) =>
          !q ||
          o.TenKH.toLocaleLowerCase('vi').includes(q) ||
          `order${o.MaDH}`.includes(q.replace('#', '')) ||
          `lyn${String(o.MaDH).padStart(6, '0')}`.includes(q),
      )
      .map((o) => ({
        maDH: o.MaDH,
        code: `#ORDER${o.MaDH}`,
        customerName: o.TenKH,
        ngayDat: toVnOffsetIso(o.NgayDat),
        tongTien: fromMinor(o.TongTien),
        trangThai: o.TrangThai,
      })),
  );
});

admin.get('/orders/:id{[0-9]+}', async (c) => {
  const id = int(c.req.param('id'));
  const db = c.env.DB;
  const o = await db
    .prepare(
      `SELECT dh.*, kh.TenKH, kh.SoDienThoai, dc.DiaChi, dc.GhiChu,
              (SELECT PhuongThuc FROM ThanhToan WHERE MaDH = dh.MaDH ORDER BY MaTT DESC LIMIT 1) AS PhuongThuc,
              (SELECT TrangThai FROM ThanhToan WHERE MaDH = dh.MaDH ORDER BY MaTT DESC LIMIT 1) AS TrangThaiThanhToan,
              (SELECT KhachBaoDaChuyen FROM ThanhToan WHERE MaDH = dh.MaDH ORDER BY MaTT DESC LIMIT 1) AS KhachBaoDaChuyen
       FROM DonHang dh JOIN KhachHang kh ON kh.MaKH = dh.MaKH LEFT JOIN DiaChiGiaoHang dc ON dc.MaDC = dh.MaDC WHERE dh.MaDH = ?`,
    )
    .bind(id)
    .first<Record<string, unknown> & { MaDH: number; NgayDat: string; TongTien: number }>();
  if (!o) throw notFound('Không tìm thấy đơn hàng.');
  const { results: items } = await db
    .prepare(
      'SELECT ct.MaSP, sp.TenSP, ct.SoLuong, ct.DonGia, ct.ThanhTien FROM ChiTietDonHang ct JOIN SanPham sp ON sp.MaSP = ct.MaSP WHERE ct.MaDH = ? ORDER BY ct.MaCTDH',
    )
    .bind(id)
    .all<{ MaSP: number; TenSP: string; SoLuong: number; DonGia: number; ThanhTien: number }>();
  const { results: history } = await db
    .prepare('SELECT TrangThai, ThoiGian, GhiChu FROM LichSuDonHang WHERE MaDH = ? ORDER BY ThoiGian, MaLS')
    .bind(id)
    .all<{ TrangThai: string; ThoiGian: string; GhiChu: string | null }>();
  const current = o.TrangThai as OrderStatus;
  return c.json({
    maDH: o.MaDH,
    code: `#ORDER${o.MaDH}`,
    customerName: o.TenKH,
    phone: o.SoDienThoai,
    address: o.DiaChi,
    note: o.GhiChu,
    ngayDat: toVnOffsetIso(o.NgayDat),
    trangThai: current,
    tongTien: fromMinor(o.TongTien),
    lyDoHuy: o.LyDoHuy,
    paymentMethod: o.PhuongThuc ?? 'COD',
    paymentStatus: o.TrangThaiThanhToan ?? 'Chưa thanh toán',
    allowedStatuses: ADMIN_TRANSITIONS[current] ?? [],
    items: items.map((i) => ({
      maSP: i.MaSP,
      tenSP: i.TenSP,
      soLuong: i.SoLuong,
      donGia: fromMinor(i.DonGia),
      thanhTien: fromMinor(i.ThanhTien),
    })),
    history: history.map((h) => ({
      trangThai: h.TrangThai,
      thoiGian: toVnOffsetIso(h.ThoiGian),
      ghiChu: h.GhiChu ?? '',
    })),
  });
});

admin.put('/orders/:id{[0-9]+}/status', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const body = await readJson(c.req.raw);
  let status = str(body.trangThai, 50);
  status = status === 'Hoàn thành' ? 'Đã giao' : status === 'Hủy' ? 'Đã hủy' : status;
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) throw badRequest('Trạng thái không hợp lệ.');
  await updateOrderStatus(c.env, id, status as OrderStatus, c.get('user').maNV);
  const subject =
    status === 'Đang giao'
      ? 'Đơn hàng chuẩn bị giao đến'
      : status === 'Đã giao'
        ? 'Đơn hàng đã giao thành công'
        : status === 'Đã hủy'
          ? 'Đơn hàng bị hủy'
          : 'Cập nhật trạng thái đơn hàng';
  background(c, sendOrderEmail(c.env, id, subject, baseUrl(c)));
  return c.json({ message: 'Cập nhật trạng thái thành công.', maDH: id, trangThai: status });
});

admin.post('/orders/:id{[0-9]+}/cancel', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const body = await readJson(c.req.raw);
  const reason = str(body.lyDoHuy, 500) || 'Đơn hàng đã bị hủy bởi quản trị viên.';
  const result = await cancelOrder(c.env, id, reason, 'admin', c.get('user').maNV);
  if (result === 'already') return c.json({ message: 'Đơn hàng đã ở trạng thái hủy.', maDH: id, trangThai: 'Đã hủy' });
  background(c, sendOrderEmail(c.env, id, 'Đơn hàng bị hủy', baseUrl(c)));
  return c.json({ message: 'Đã hủy đơn hàng.', maDH: id, trangThai: 'Đã hủy' });
});

// ---------- Customers ----------

const VISIBLE_CUSTOMERS = "NOT EXISTS (SELECT 1 FROM TaiKhoan tk WHERE tk.MaKH = kh.MaKH AND tk.Role = 'Admin')";

admin.get('/customers', async (c) => {
  const q = str(c.req.query('q'), 100).toLocaleLowerCase('vi');
  const { results } = await c.env.DB.prepare(
    `SELECT kh.*, COALESCE(s.IsLocked, 0) AS IsLocked,
            (SELECT COALESCE(SUM(TongTien), 0) FROM DonHang WHERE MaKH = kh.MaKH AND ${REVENUE_FILTER}) AS Tong
     FROM KhachHang kh LEFT JOIN AdminCustomerStatus s ON s.MaKH = kh.MaKH WHERE ${VISIBLE_CUSTOMERS} ORDER BY kh.MaKH`,
  ).all<{
    MaKH: number;
    TenKH: string;
    SoDienThoai: string;
    Email: string;
    DiaChi: string;
    IsLocked: number;
    Tong: number;
  }>();
  return c.json(
    results
      .filter((k) => !q || [k.TenKH, k.SoDienThoai, k.Email].some((v) => v.toLocaleLowerCase('vi').includes(q)))
      .map((k) => ({
        maKH: k.MaKH,
        tenKH: k.TenKH,
        soDienThoai: k.SoDienThoai,
        email: k.Email,
        diaChi: k.DiaChi,
        isLocked: k.IsLocked === 1,
        tongTienDaMua: fromMinor(k.Tong),
      })),
  );
});

admin.get('/customers/:id{[0-9]+}', async (c) => {
  const id = int(c.req.param('id'));
  const db = c.env.DB;
  const k = await db
    .prepare(
      `SELECT kh.*, s.IsLocked, s.Reason FROM KhachHang kh LEFT JOIN AdminCustomerStatus s ON s.MaKH = kh.MaKH WHERE kh.MaKH = ? AND ${VISIBLE_CUSTOMERS}`,
    )
    .bind(id)
    .first<{
      MaKH: number;
      TenKH: string;
      SoDienThoai: string;
      Email: string;
      DiaChi: string;
      IsLocked: number | null;
      Reason: string | null;
    }>();
  if (!k) throw notFound('Không tìm thấy khách hàng.');
  const { results: orders } = await db
    .prepare('SELECT MaDH, NgayDat, TongTien, TrangThai FROM DonHang WHERE MaKH = ? ORDER BY NgayDat DESC')
    .bind(id)
    .all<{ MaDH: number; NgayDat: string; TongTien: number; TrangThai: string }>();
  return c.json({
    maKH: k.MaKH,
    tenKH: k.TenKH,
    soDienThoai: k.SoDienThoai,
    email: k.Email,
    diaChi: k.DiaChi,
    isLocked: k.IsLocked === 1,
    lockReason: k.Reason ?? '',
    tongTienDaMua: fromMinor(
      orders
        .filter((o) => o.TrangThai !== 'Đã hủy' && o.TrangThai !== 'Hết hạn thanh toán')
        .reduce((s, o) => s + o.TongTien, 0),
    ),
    orders: orders.map((o) => ({
      maDH: o.MaDH,
      ngayDat: toVnOffsetIso(o.NgayDat),
      tongTien: fromMinor(o.TongTien),
      trangThai: o.TrangThai,
    })),
  });
});

admin.put('/customers/:id{[0-9]+}', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const body = await readJson(c.req.raw);
  const tenKH = str(body.tenKH, 100);
  const sdt = str(body.soDienThoai, 15).replace(/\s+/g, '');
  const email = str(body.email, 100);
  const diaChi = str(body.diaChi, 200);
  if (!tenKH || !sdt) throw badRequest('Vui lòng nhập tên và số điện thoại.');
  if (email && !isValidEmail(email)) throw badRequest('Email không hợp lệ.');
  const db = c.env.DB;
  const taken = await db
    .prepare(
      'SELECT 1 FROM KhachHang WHERE SoDienThoai = ?1 AND MaKH <> ?2 UNION SELECT 1 FROM TaiKhoan WHERE Username = ?1 AND (MaKH IS NULL OR MaKH <> ?2)',
    )
    .bind(sdt, id)
    .first();
  if (taken) throw badRequest('Số điện thoại đã tồn tại.');
  try {
    const results = await db.batch([
      db
        .prepare(
          `UPDATE KhachHang SET TenKH = ?, SoDienThoai = ?, Email = ?, DiaChi = ? WHERE MaKH = ? AND ${VISIBLE_CUSTOMERS.replaceAll('kh.MaKH', 'KhachHang.MaKH')}`,
        )
        .bind(tenKH, sdt, email, diaChi, id),
      db.prepare('UPDATE TaiKhoan SET Username = ? WHERE MaKH = ?').bind(sdt, id),
    ]);
    if (!results[0].meta.changes) throw notFound('Không tìm thấy khách hàng.');
  } catch (e) {
    if (String(e).includes('UQ_KH_Email')) throw badRequest('Email đã được dùng cho tài khoản khác.');
    throw e;
  }
  return c.json({ message: 'Cập nhật khách hàng thành công.' });
});

admin.put('/customers/:id{[0-9]+}/lock', async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const body = await readJson(c.req.raw);
  const isLocked = bool(body.isLocked);
  const reason = isLocked ? str(body.reason, 500) : '';
  if (isLocked && !reason) throw badRequest('Vui lòng nhập lý do khóa tài khoản.');
  const db = c.env.DB;
  const k = await db
    .prepare(`SELECT TenKH, Email FROM KhachHang kh WHERE MaKH = ? AND ${VISIBLE_CUSTOMERS}`)
    .bind(id)
    .first<{ TenKH: string; Email: string }>();
  if (!k) throw notFound('Không tìm thấy khách hàng.');
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO AdminCustomerStatus (MaKH, IsLocked, Reason, UpdatedAt) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (MaKH) DO UPDATE SET IsLocked = excluded.IsLocked, Reason = excluded.Reason, UpdatedAt = excluded.UpdatedAt`,
    )
    .bind(id, isLocked ? 1 : 0, reason || null, now)
    .run();
  if (k.Email) {
    const mail = buildAccountLockEmail(k.TenKH, isLocked, reason, now);
    background(c, sendEmail(c.env, { to: k.Email, ...mail }));
  }
  return c.json({
    message: isLocked
      ? 'Đã khóa tài khoản khách hàng và gửi email thông báo.'
      : 'Đã mở khóa tài khoản khách hàng và gửi email thông báo.',
  });
});

// ---------- Employees (admin only) ----------

admin.get('/employees', async (c) => {
  requireAdminOnly(c);
  const { results } = await c.env.DB.prepare(
    `SELECT nv.*, tk.Username, tk.Role, p.IsLocked, p.CanManageProducts, p.CanManageOrders, p.CanManageCustomers, p.CanViewReports, p.CanManageEmployees
     FROM NhanVien nv LEFT JOIN TaiKhoan tk ON tk.MaNV = nv.MaNV LEFT JOIN AdminEmployeePermission p ON p.MaNV = nv.MaNV ORDER BY nv.MaNV`,
  ).all<Record<string, number | string | null> & { MaNV: number }>();
  const flag = (v: unknown, fallback: boolean) => (v === null || v === undefined ? fallback : v === 1);
  return c.json(
    results.map((r) => ({
      maNV: r.MaNV,
      tenNV: r.TenNV,
      soDienThoai: r.SoDienThoai,
      email: r.Email,
      username: r.Username ?? r.SoDienThoai,
      role: r.Role ?? 'NhanVien',
      isLocked: flag(r.IsLocked, false),
      permissions: {
        canManageProducts: flag(r.CanManageProducts, true),
        canManageOrders: flag(r.CanManageOrders, true),
        canManageCustomers: flag(r.CanManageCustomers, true),
        canViewReports: flag(r.CanViewReports, true),
        canManageEmployees: flag(r.CanManageEmployees, false),
      },
    })),
  );
});

async function readEmployee(c: Context<AppBindings>) {
  const body = await readJson(c.req.raw);
  const tenNV = str(body.tenNV, 100);
  const soDienThoai = str(body.soDienThoai, 15).replace(/\s+/g, '');
  const email = str(body.email, 100);
  const username = str(body.username, 50) || soDienThoai;
  const password = typeof body.password === 'string' ? body.password : '';
  if (!tenNV || !soDienThoai || !email) throw badRequest('Vui lòng nhập tên, số điện thoại và email nhân viên.');
  if (!isValidEmail(email)) throw badRequest('Email không hợp lệ.');
  if (username.toLowerCase() === 'admin') throw badRequest('Tên đăng nhập "admin" đã được dành riêng.');
  if (password && password.length < 6) throw badRequest('Mật khẩu tối thiểu 6 ký tự.');
  return { tenNV, soDienThoai, email, username, password };
}

/**
 * Creates an employee account. The legacy default password "123456" and the ability to create a
 * second admin through the employee form were removed: a password is required and the role is
 * always NhanVien.
 */
admin.post('/employees', async (c) => {
  requireAdminOnly(c);
  const e = await readEmployee(c);
  if (!e.password) throw badRequest('Vui lòng đặt mật khẩu cho nhân viên (tối thiểu 6 ký tự).');
  const db = c.env.DB;
  if (await db.prepare('SELECT 1 FROM TaiKhoan WHERE Username = ?').bind(e.username).first())
    throw badRequest('Tên đăng nhập đã tồn tại.');
  try {
    await db.batch([
      db
        .prepare('INSERT INTO NhanVien (TenNV, SoDienThoai, Email) VALUES (?, ?, ?)')
        .bind(e.tenNV, e.soDienThoai, e.email),
      db
        .prepare("INSERT INTO TaiKhoan (Username, Password, Role, MaNV) VALUES (?, ?, 'NhanVien', last_insert_rowid())")
        .bind(e.username, await hashPassword(e.password, iterations(c))),
    ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw badRequest('Số điện thoại hoặc email nhân viên đã tồn tại.');
    throw err;
  }
  return c.json({ message: 'Thêm nhân viên thành công.' });
});

admin.put('/employees/:id{[0-9]+}', async (c) => {
  requireAdminOnly(c);
  const id = int(c.req.param('id'));
  const e = await readEmployee(c);
  const db = c.env.DB;
  if (
    await db
      .prepare('SELECT 1 FROM TaiKhoan WHERE Username = ? AND (MaNV IS NULL OR MaNV <> ?)')
      .bind(e.username, id)
      .first()
  ) {
    throw badRequest('Tên đăng nhập đã tồn tại.');
  }
  const statements = [
    db
      .prepare('UPDATE NhanVien SET TenNV = ?, SoDienThoai = ?, Email = ? WHERE MaNV = ?')
      .bind(e.tenNV, e.soDienThoai, e.email, id),
    db.prepare('UPDATE TaiKhoan SET Username = ? WHERE MaNV = ?').bind(e.username, id),
  ];
  if (e.password)
    statements.push(
      db
        .prepare('UPDATE TaiKhoan SET Password = ? WHERE MaNV = ?')
        .bind(await hashPassword(e.password, iterations(c)), id),
    );
  try {
    const results = await db.batch(statements);
    if (!results[0].meta.changes) throw notFound('Không tìm thấy nhân viên.');
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw badRequest('Số điện thoại hoặc email nhân viên đã tồn tại.');
    throw err;
  }
  return c.json({ message: 'Cập nhật nhân viên thành công.' });
});

admin.delete('/employees/:id{[0-9]+}', async (c) => {
  requireAdminOnly(c);
  const id = int(c.req.param('id'));
  const db = c.env.DB;
  const used = await db
    .prepare(
      'SELECT 1 FROM DonHang WHERE MaNV = ?1 UNION SELECT 1 FROM LichSuDonHang WHERE MaNV = ?1 UNION SELECT 1 FROM ThanhToan WHERE MaNV = ?1 LIMIT 1',
    )
    .bind(id)
    .first();
  if (used) throw badRequest('Không thể xóa nhân viên đang gắn với đơn hàng. Hãy khóa tài khoản thay vì xóa.');
  const results = await db.batch([
    db.prepare('DELETE FROM AdminEmployeePermission WHERE MaNV = ?').bind(id),
    db.prepare('DELETE FROM TaiKhoan WHERE MaNV = ?').bind(id),
    db.prepare('DELETE FROM NhanVien WHERE MaNV = ?').bind(id),
  ]);
  if (!results[2].meta.changes) throw notFound('Không tìm thấy nhân viên.');
  return c.json({ message: 'Xóa nhân viên thành công.' });
});

admin.put('/employees/:id{[0-9]+}/permissions', async (c) => {
  requireAdminOnly(c);
  const id = int(c.req.param('id'));
  const b = await readJson(c.req.raw);
  if (!(await c.env.DB.prepare('SELECT 1 FROM NhanVien WHERE MaNV = ?').bind(id).first()))
    throw notFound('Không tìm thấy nhân viên.');
  const v = (k: string) => (bool(b[k]) ? 1 : 0);
  await c.env.DB.prepare(
    `INSERT INTO AdminEmployeePermission (MaNV, IsLocked, CanManageProducts, CanManageOrders, CanManageCustomers, CanViewReports, CanManageEmployees)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (MaNV) DO UPDATE SET IsLocked = excluded.IsLocked, CanManageProducts = excluded.CanManageProducts,
       CanManageOrders = excluded.CanManageOrders, CanManageCustomers = excluded.CanManageCustomers,
       CanViewReports = excluded.CanViewReports, CanManageEmployees = excluded.CanManageEmployees`,
  )
    .bind(
      id,
      v('isLocked'),
      v('canManageProducts'),
      v('canManageOrders'),
      v('canManageCustomers'),
      v('canViewReports'),
      v('canManageEmployees'),
    )
    .run();
  return c.json({ message: 'Lưu phân quyền thành công.' });
});

admin.put('/admin-password', async (c) => {
  requireAdminOnly(c);
  const body = await readJson(c.req.raw);
  const oldPassword = typeof body.oldPassword === 'string' ? body.oldPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (newPassword.length < 8) throw badRequest('Mật khẩu mới của quản trị viên tối thiểu 8 ký tự.');
  const db = c.env.DB;
  const account = await db
    .prepare('SELECT Username, Password FROM TaiKhoan WHERE Username = ?')
    .bind(c.get('user').username)
    .first<{ Username: string; Password: string }>();
  if (!account || !(await verifyPassword(oldPassword, account.Password)).ok)
    throw badRequest('Mật khẩu cũ không đúng.');
  await db
    .prepare('UPDATE TaiKhoan SET Password = ? WHERE Username = ?')
    .bind(await hashPassword(newPassword, iterations(c)), account.Username)
    .run();
  return c.json({ message: 'Đổi mật khẩu admin thành công.' });
});

// ---------- Reports (admin only) ----------

admin.get('/reports', async (c) => {
  requireAdminOnly(c);
  const db = c.env.DB;
  const customers = await db
    .prepare(`SELECT COUNT(*) AS n FROM KhachHang kh WHERE ${VISIBLE_CUSTOMERS}`)
    .first<{ n: number }>();
  const range = await db
    .prepare('SELECT MIN(NgayDat) AS minD, MAX(NgayDat) AS maxD FROM DonHang')
    .first<{ minD: string | null; maxD: string | null }>();
  if (!range?.minD || !range.maxD) {
    return c.json({
      totalRevenue: 0,
      totalOrders: 0,
      totalCustomers: customers?.n ?? 0,
      dateRange: { from: null, to: null },
      daily: [],
      topProducts: [],
      statusCounts: [],
    });
  }
  let start = isValidDate(c.req.query('from') ?? '') ? c.req.query('from')! : vnDate(range.minD);
  let end = isValidDate(c.req.query('to') ?? '') ? c.req.query('to')! : vnDate(range.maxD);
  if (start > end) [start, end] = [end, start];
  const fromIso = vnDayStartIso(start);
  const toIso = new Date(Date.parse(vnDayStartIso(end)) + 86_400_000).toISOString();
  const { results: orders } = await db
    .prepare('SELECT MaDH, NgayDat, TongTien, TrangThai FROM DonHang WHERE NgayDat >= ? AND NgayDat < ?')
    .bind(fromIso, toIso)
    .all<{ MaDH: number; NgayDat: string; TongTien: number; TrangThai: string }>();
  const counted = orders.filter((o) => o.TrangThai !== 'Đã hủy' && o.TrangThai !== 'Hết hạn thanh toán');
  const daily = new Map<string, number>();
  for (const o of counted) {
    const d = vnDate(o.NgayDat);
    daily.set(d, (daily.get(d) ?? 0) + o.TongTien);
  }
  const statusCounts = new Map<string, number>();
  for (const o of orders) statusCounts.set(o.TrangThai, (statusCounts.get(o.TrangThai) ?? 0) + 1);
  const { results: top } = await db
    .prepare(
      `SELECT ct.MaSP, sp.TenSP, SUM(ct.SoLuong) AS SoLuong, SUM(ct.ThanhTien) AS DoanhThu FROM ChiTietDonHang ct
       JOIN DonHang dh ON dh.MaDH = ct.MaDH JOIN SanPham sp ON sp.MaSP = ct.MaSP
       WHERE dh.NgayDat >= ? AND dh.NgayDat < ? AND dh.${REVENUE_FILTER}
       GROUP BY ct.MaSP, sp.TenSP ORDER BY SoLuong DESC, ct.MaSP LIMIT 10`,
    )
    .bind(fromIso, toIso)
    .all<{ MaSP: number; TenSP: string; SoLuong: number; DoanhThu: number }>();
  return c.json({
    totalRevenue: fromMinor(counted.reduce((s, o) => s + o.TongTien, 0)),
    totalOrders: orders.length,
    totalCustomers: customers?.n ?? 0,
    dateRange: { from: start, to: end },
    daily: [...daily.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, v]) => ({ date: `${d.slice(8, 10)}/${d.slice(5, 7)}`, revenue: fromMinor(v) })),
    topProducts: top.map((t) => ({
      maSP: t.MaSP,
      tenSP: t.TenSP,
      soLuong: t.SoLuong,
      doanhThu: fromMinor(t.DoanhThu),
    })),
    statusCounts: [...statusCounts.entries()].map(([status, count]) => ({ status, count })),
  });
});
