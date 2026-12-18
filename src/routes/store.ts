/**
 * Customer-facing API (/api/store/*). Paths and JSON shapes match the legacy ASP.NET
 * StoreController so the existing frontend keeps working; every endpoint that exposes or
 * changes a customer's data now requires that customer's token (the legacy API trusted the
 * phone number in the URL).
 */
import { Hono, type Context } from 'hono';
import type { AppBindings, AuthUser } from '../env';
import { assertOwnPhone, getLockState, lockedMessage, readUser, requireAuth, requireAdminWrite } from '../lib/auth';
import {
  hashPassword,
  randomDigits,
  sha256Hex,
  timingSafeEqualText,
  verifyPassword,
  DEFAULT_ITERATIONS,
} from '../lib/crypto';
import { badRequest, forbidden, HttpError, int, notFound, readJson, str, unauthorized } from '../lib/http';
import { signToken } from '../lib/jwt';
import { fromMinor, toMinor } from '../lib/money';
import {
  isValidEmail,
  isValidPhone,
  normalizeImagePath,
  normalizePhone,
  normalizeSlug,
  parseOrderCode,
} from '../lib/text';
import { addMinutes, nowIso } from '../lib/time';
import { buildPasswordResetEmail, sendEmail } from '../services/email';
import {
  buildOrderDto,
  buildQrDto,
  cancelOrder,
  confirmPayment,
  createOrder,
  expireQrIfDue,
  loadOrder,
  sendOrderEmail,
  vietQrImageUrl,
} from '../services/orders';
import { buildPromotionOptions, resolvePromotion, toPublicOption, toPublicResolution } from '../services/promotions';

export const store = new Hono<AppBindings>();

const iterations = (c: Context<AppBindings>) => {
  const n = Number.parseInt(c.env.PASSWORD_ITERATIONS ?? '', 10);
  return Number.isSafeInteger(n) && n >= 10_000 && n <= 100_000 ? n : DEFAULT_ITERATIONS;
};
const baseUrl = (c: Context<AppBindings>) => c.env.PUBLIC_BASE_URL ?? new URL(c.req.url).origin;
const background = (c: Context<AppBindings>, task: Promise<unknown>) =>
  c.executionCtx.waitUntil(task.catch((e) => console.error('background task failed', String(e))));

// ---------- Catalog ----------

interface ProductRow {
  MaSP: number;
  TenSP: string;
  Gia: number;
  SoLuongTon: number;
  TrangThai: string;
  HinhAnh: string;
  MoTa: string | null;
  TenLoai: string | null;
  TenNCC: string | null;
}

const PRODUCT_SELECT = `SELECT sp.MaSP, sp.TenSP, sp.Gia, sp.SoLuongTon, sp.TrangThai, sp.HinhAnh, sp.MoTa, l.TenLoai, n.TenNCC
  FROM SanPham sp LEFT JOIN LoaiSanPham l ON l.MaLoai = sp.MaLoai LEFT JOIN NhaCungCap n ON n.MaNCC = sp.MaNCC`;

export function toProductDto(x: ProductRow) {
  return {
    id: x.MaSP,
    name: x.TenSP,
    price: fromMinor(x.Gia),
    stock: x.SoLuongTon,
    isOutOfStock: x.SoLuongTon <= 0 || x.TrangThai === 'Hết hàng',
    img: normalizeImagePath(x.HinhAnh),
    brand: x.TenNCC ?? '',
    unit: x.TenLoai ?? 'Sản phẩm',
    desc: x.MoTa?.trim() ? x.MoTa : `${x.TenSP} thuộc danh mục ${x.TenLoai ?? ''}.`,
    productInfo: x.MoTa?.trim() ? x.MoTa : `Thương hiệu ${x.TenNCC ?? ''}, danh mục ${x.TenLoai ?? ''}.`,
    categoryId: normalizeSlug(x.TenLoai),
    categoryName: x.TenLoai ?? '',
  };
}

store.get('/products', async (c) => {
  const q = str(c.req.query('q'), 100);
  const cat = str(c.req.query('cat'), 100);
  // LIKE in SQLite is case-insensitive only for ASCII; Vietnamese is matched case-insensitively in JS.
  const { results } = await c.env.DB.prepare(`${PRODUCT_SELECT} ORDER BY sp.MaSP`).all<ProductRow>();
  const needle = q.toLocaleLowerCase('vi');
  return c.json(
    results
      .filter(
        (p) =>
          !needle || [p.TenSP, p.TenNCC ?? '', p.TenLoai ?? ''].some((v) => v.toLocaleLowerCase('vi').includes(needle)),
      )
      .map(toProductDto)
      .filter((p) => !cat || p.categoryId === normalizeSlug(cat)),
  );
});

store.get('/products/:id{[0-9]+}', async (c) => {
  const row = await c.env.DB.prepare(`${PRODUCT_SELECT} WHERE sp.MaSP = ?`)
    .bind(int(c.req.param('id')))
    .first<ProductRow>();
  if (!row) return c.json({ message: 'Không tìm thấy sản phẩm.' }, 404);
  return c.json(toProductDto(row));
});

store.get('/categories', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l.TenLoai, n.TenNCC FROM SanPham sp JOIN LoaiSanPham l ON l.MaLoai = sp.MaLoai
     JOIN NhaCungCap n ON n.MaNCC = sp.MaNCC GROUP BY l.MaLoai, l.TenLoai, n.TenNCC`,
  ).all<{ TenLoai: string; TenNCC: string }>();
  const map = new Map<string, Set<string>>();
  for (const r of results) {
    if (!map.has(r.TenLoai)) map.set(r.TenLoai, new Set());
    map.get(r.TenLoai)!.add(r.TenNCC);
  }
  return c.json(
    [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'vi'))
      .map(([name, brands]) => ({
        id: normalizeSlug(name),
        name,
        brands: [...brands].sort((a, b) => a.localeCompare(b, 'vi')),
      })),
  );
});

// ---------- Promotions ----------

/** Loyalty status is computed for the caller's own account, never for an arbitrary phone. */
async function callerCustomerId(c: Context<AppBindings>): Promise<number | null> {
  const user = await readUser(c);
  return user?.role === 'KhachHang' ? user.maKH : null;
}

store.get('/promotions/available', async (c) => {
  const amount = Number(c.req.query('orderAmount') ?? 0);
  if (!Number.isFinite(amount) || amount < 0) throw badRequest('Giá trị đơn hàng không hợp lệ.');
  const options = await buildPromotionOptions(c.env.DB, toMinor(amount), await callerCustomerId(c));
  return c.json(options.map(toPublicOption));
});

store.post('/promotions/validate', async (c) => {
  const body = await readJson(c.req.raw);
  const amount = Number(body.orderAmount ?? 0);
  if (!Number.isFinite(amount) || amount < 0) throw badRequest('Giá trị đơn hàng không hợp lệ.');
  const result = await resolvePromotion(
    c.env.DB,
    str(body.code, 50),
    toMinor(amount),
    false,
    await callerCustomerId(c),
  );
  return c.json(toPublicResolution(result));
});

// ---------- Authentication ----------

const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_FAILURES = 5;

async function assertNotThrottled(db: D1Database, username: string) {
  const since = addMinutes(nowIso(), -LOGIN_WINDOW_MINUTES);
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM LoginAttempt WHERE Username = ? AND AttemptAt >= ?')
    .bind(username, since)
    .first<{ n: number }>();
  if ((row?.n ?? 0) >= LOGIN_MAX_FAILURES) {
    throw new HttpError(
      429,
      `Bạn đã nhập sai quá ${LOGIN_MAX_FAILURES} lần. Vui lòng thử lại sau ${LOGIN_WINDOW_MINUTES} phút.`,
    );
  }
}

const recordFailure = (db: D1Database, username: string) =>
  db.batch([
    db.prepare('INSERT INTO LoginAttempt (Username) VALUES (?)').bind(username),
    db.prepare('DELETE FROM LoginAttempt WHERE AttemptAt < ?').bind(addMinutes(nowIso(), -24 * 60)),
  ]);

interface AccountRow {
  Username: string;
  Password: string;
  Role: AuthUser['role'];
  MaKH: number | null;
  MaNV: number | null;
}

/**
 * Login for customers (phone), employees (username) and the admin ("admin").
 * The legacy fallback that accepted "123456" when no admin row existed has been removed.
 */
store.post('/auth/login', async (c) => {
  const body = await readJson(c.req.raw);
  const raw = str(body.phone, 50);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!raw || !password) throw badRequest('Thiếu tên đăng nhập hoặc mật khẩu.');
  const db = c.env.DB;
  const isAdminLogin = raw.toLowerCase() === 'admin';
  const username = isAdminLogin ? 'admin' : normalizePhone(raw);
  await assertNotThrottled(db, username);

  const account = isAdminLogin
    ? await db
        .prepare("SELECT * FROM TaiKhoan WHERE Role = 'Admin' ORDER BY Username = 'admin' DESC LIMIT 1")
        .first<AccountRow>()
    : await db.prepare('SELECT * FROM TaiKhoan WHERE Username = ?').bind(username).first<AccountRow>();
  if (!account) {
    await recordFailure(db, username);
    throw unauthorized(isAdminLogin ? 'Tên đăng nhập hoặc mật khẩu không đúng.' : 'SDT chưa được đăng ký');
  }
  const lock = await getLockState(db, { maKH: account.MaKH, maNV: account.MaNV });
  if (lock.isLocked) throw unauthorized(lockedMessage(lock.reason));
  const check = await verifyPassword(password, account.Password, iterations(c));
  if (!check.ok) {
    await recordFailure(db, username);
    throw unauthorized('Số điện thoại hoặc mật khẩu chưa đúng.');
  }
  await db.prepare('DELETE FROM LoginAttempt WHERE Username = ?').bind(username).run();
  if (check.needsRehash) {
    await db
      .prepare('UPDATE TaiKhoan SET Password = ? WHERE Username = ?')
      .bind(await hashPassword(password, iterations(c)), account.Username)
      .run();
  }

  const secret = c.env.JWT_SECRET;
  if (account.Role === 'Admin') {
    const token = await signToken({ username: account.Username, role: 'Admin', maKH: null, maNV: null }, secret);
    return c.json({
      maKH: 0,
      fullName: 'Admin',
      phone: 'admin',
      email: 'admin@lynmart.local',
      address: '',
      role: 'Admin',
      redirectUrl: '/admin/index.html',
      isAdmin: true,
      token,
    });
  }
  if (account.Role === 'NhanVien' && account.MaNV !== null) {
    const nv = await db
      .prepare('SELECT TenNV, Email FROM NhanVien WHERE MaNV = ?')
      .bind(account.MaNV)
      .first<{ TenNV: string; Email: string }>();
    const token = await signToken(
      { username: account.Username, role: 'NhanVien', maKH: null, maNV: account.MaNV },
      secret,
    );
    return c.json({
      maKH: 0,
      fullName: nv?.TenNV ?? '',
      phone: account.Username,
      email: nv?.Email ?? '',
      address: '',
      role: 'NhanVien',
      redirectUrl: '/admin/index.html',
      isAdmin: false,
      token,
    });
  }
  const kh = await db
    .prepare('SELECT MaKH, TenKH, SoDienThoai, Email, DiaChi FROM KhachHang WHERE MaKH = ?')
    .bind(account.MaKH)
    .first<{ MaKH: number; TenKH: string; SoDienThoai: string; Email: string; DiaChi: string }>();
  if (!kh) throw unauthorized('Số điện thoại hoặc mật khẩu chưa đúng.');
  const token = await signToken({ username: account.Username, role: 'KhachHang', maKH: kh.MaKH, maNV: null }, secret);
  return c.json({
    maKH: kh.MaKH,
    fullName: kh.TenKH,
    phone: kh.SoDienThoai,
    email: kh.Email,
    address: kh.DiaChi,
    role: 'KhachHang',
    redirectUrl: '/index.html',
    isAdmin: false,
    token,
  });
});

store.post('/auth/register', async (c) => {
  const body = await readJson(c.req.raw);
  const fullName = str(body.fullName, 100);
  const phone = normalizePhone(body.phone);
  const email = str(body.email, 100);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!fullName || !phone || !password) throw badRequest('Thiếu thông tin đăng ký.');
  if (!isValidPhone(phone)) throw badRequest('Số điện thoại không hợp lệ.');
  if (email && !isValidEmail(email)) throw badRequest('Email không hợp lệ.');
  if (password.length < 6 || password.length > 128) throw badRequest('Mật khẩu tối thiểu 6 ký tự.');
  const db = c.env.DB;
  const existed = await db
    .prepare(
      `SELECT 1 FROM KhachHang WHERE SoDienThoai = ?1 OR (?2 <> '' AND Email = ?2 COLLATE NOCASE)
              UNION SELECT 1 FROM TaiKhoan WHERE Username = ?1 LIMIT 1`,
    )
    .bind(phone, email)
    .first();
  if (existed) throw badRequest('Số điện thoại hoặc email đã tồn tại.');
  const hash = await hashPassword(password, iterations(c));
  try {
    await db.batch([
      db
        .prepare("INSERT INTO KhachHang (TenKH, SoDienThoai, Email, DiaChi) VALUES (?, ?, ?, '')")
        .bind(fullName, phone, email),
      db
        .prepare(
          "INSERT INTO TaiKhoan (Username, Password, Role, MaKH) VALUES (?, ?, 'KhachHang', last_insert_rowid())",
        )
        .bind(phone, hash),
    ]);
  } catch {
    throw badRequest('Số điện thoại hoặc email đã tồn tại.');
  }
  const kh = await db.prepare('SELECT MaKH FROM KhachHang WHERE SoDienThoai = ?').bind(phone).first<{ MaKH: number }>();
  const token = await signToken({ username: phone, role: 'KhachHang', maKH: kh!.MaKH, maNV: null }, c.env.JWT_SECRET);
  return c.json({
    maKH: kh!.MaKH,
    fullName,
    phone,
    email,
    address: '',
    role: 'KhachHang',
    redirectUrl: '/index.html',
    isAdmin: false,
    token,
  });
});

/**
 * Lock status of the signed-in account. Without a token nothing is revealed, so the endpoint
 * can no longer be used to discover which phone numbers are registered or why they are locked.
 */
store.get('/auth/session-status', async (c) => {
  const user = await readUser(c);
  if (!user) return c.json({ isLocked: false, exists: false, reason: '' });
  const exists = await c.env.DB.prepare('SELECT 1 FROM TaiKhoan WHERE Username = ?').bind(user.username).first();
  if (!exists) return c.json({ isLocked: true, exists: false, reason: 'Tài khoản không còn tồn tại.' });
  const lock = await getLockState(c.env.DB, user);
  return c.json({ isLocked: lock.isLocked, exists: true, reason: lock.reason });
});

const GENERIC_RESET_MESSAGE =
  'Nếu số điện thoại đã đăng ký và có email, mã đặt lại mật khẩu đã được gửi tới email của tài khoản. Mã có hiệu lực 10 phút.';

/** Step 1 of password reset: email a one-time code (the legacy API reset by phone number alone). */
store.post('/auth/forgot-password', async (c) => {
  const body = await readJson(c.req.raw);
  const phone = normalizePhone(body.phone);
  if (!isValidPhone(phone)) throw badRequest('Số điện thoại không hợp lệ.');
  const db = c.env.DB;
  const row = await db
    .prepare(
      `SELECT tk.Username, kh.TenKH, kh.Email FROM TaiKhoan tk JOIN KhachHang kh ON kh.MaKH = tk.MaKH WHERE tk.Username = ?`,
    )
    .bind(phone)
    .first<{ Username: string; TenKH: string; Email: string }>();
  if (row?.Email) {
    const recent = await db
      .prepare('SELECT COUNT(*) AS n FROM PasswordReset WHERE Username = ? AND CreatedAt >= ?')
      .bind(phone, addMinutes(nowIso(), -60))
      .first<{ n: number }>();
    if ((recent?.n ?? 0) < 5) {
      const code = randomDigits(6);
      await db
        .prepare('INSERT INTO PasswordReset (Username, CodeHash, ExpiresAt) VALUES (?, ?, ?)')
        .bind(phone, await sha256Hex(`${phone}:${code}`), addMinutes(nowIso(), 10))
        .run();
      const mail = buildPasswordResetEmail(row.TenKH, code);
      background(c, sendEmail(c.env, { to: row.Email, ...mail }));
    }
  }
  return c.json({ message: GENERIC_RESET_MESSAGE });
});

/** Step 2: set a new password with the emailed code (5 attempts per code, single use). */
store.post('/auth/reset-password', async (c) => {
  const body = await readJson(c.req.raw);
  const phone = normalizePhone(body.phone);
  const code = str(body.code, 10);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^\d{6}$/.test(code)) throw badRequest('Vui lòng nhập mã xác nhận gồm 6 chữ số đã gửi qua email.');
  if (password.length < 6 || password.length > 128) throw badRequest('Mật khẩu tối thiểu 6 ký tự.');
  const db = c.env.DB;
  const reset = await db
    .prepare(
      'SELECT Id, CodeHash, Attempts FROM PasswordReset WHERE Username = ? AND UsedAt IS NULL AND ExpiresAt > ? ORDER BY Id DESC LIMIT 1',
    )
    .bind(phone, nowIso())
    .first<{ Id: number; CodeHash: string; Attempts: number }>();
  const invalid = badRequest('Mã xác nhận không đúng hoặc đã hết hạn.');
  if (!reset || reset.Attempts >= 5) throw invalid;
  if (!timingSafeEqualText(reset.CodeHash, await sha256Hex(`${phone}:${code}`))) {
    await db.prepare('UPDATE PasswordReset SET Attempts = Attempts + 1 WHERE Id = ?').bind(reset.Id).run();
    throw invalid;
  }
  const hash = await hashPassword(password, iterations(c));
  const results = await db.batch([
    db.prepare('UPDATE PasswordReset SET UsedAt = ? WHERE Id = ? AND UsedAt IS NULL').bind(nowIso(), reset.Id),
    db
      .prepare(
        'UPDATE TaiKhoan SET Password = ? WHERE Username = ? AND EXISTS (SELECT 1 FROM PasswordReset WHERE Id = ? AND UsedAt IS NOT NULL)',
      )
      .bind(hash, phone, reset.Id),
    db.prepare('DELETE FROM LoginAttempt WHERE Username = ?').bind(phone),
  ]);
  if ((results[0].meta.changes ?? 0) === 0) throw invalid;
  return c.json({ message: 'Cập nhật mật khẩu thành công.' });
});

// ---------- Profile ----------

const customerAuth = requireAuth(['KhachHang']);

async function profileDto(db: D1Database, maKH: number) {
  const kh = await db
    .prepare('SELECT MaKH, TenKH, SoDienThoai, Email, DiaChi FROM KhachHang WHERE MaKH = ?')
    .bind(maKH)
    .first<{ MaKH: number; TenKH: string; SoDienThoai: string; Email: string; DiaChi: string }>();
  if (!kh) throw notFound('Không tìm thấy khách hàng.');
  return {
    maKH: kh.MaKH,
    fullName: kh.TenKH,
    phone: kh.SoDienThoai,
    email: kh.Email,
    address: kh.DiaChi,
    role: 'KhachHang',
    redirectUrl: '/index.html',
    isAdmin: false,
    token: '',
  };
}

store.get('/users/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  return c.json(await profileDto(c.env.DB, maKH));
});

/**
 * Updates the profile. Changing the phone number renames the login (TaiKhoan.Username) in the
 * same batch; changing the password requires the current password.
 */
store.put('/users/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const body = await readJson(c.req.raw);
  const db = c.env.DB;
  const current = await profileDto(db, maKH);
  const newPhone = body.phone ? normalizePhone(body.phone) : current.phone;
  const email = body.email ? str(body.email, 100) : current.email;
  const fullName = body.fullName ? str(body.fullName, 100) : current.fullName;
  const address = body.address ? str(body.address, 200) : current.address;
  const password = typeof body.password === 'string' ? body.password : '';
  if (newPhone !== current.phone && !isValidPhone(newPhone)) throw badRequest('Số điện thoại không hợp lệ.');
  if (email && !isValidEmail(email)) throw badRequest('Email không hợp lệ.');
  if (newPhone !== current.phone) {
    const taken = await db
      .prepare(
        'SELECT 1 FROM KhachHang WHERE SoDienThoai = ?1 AND MaKH <> ?2 UNION SELECT 1 FROM TaiKhoan WHERE Username = ?1 AND (MaKH IS NULL OR MaKH <> ?2)',
      )
      .bind(newPhone, maKH)
      .first();
    if (taken) throw badRequest('Số điện thoại đã tồn tại.');
  }
  const statements = [
    db
      .prepare('UPDATE KhachHang SET TenKH = ?, SoDienThoai = ?, Email = ?, DiaChi = ? WHERE MaKH = ?')
      .bind(fullName, newPhone, email, address, maKH),
    db.prepare('UPDATE TaiKhoan SET Username = ? WHERE MaKH = ?').bind(newPhone, maKH),
  ];
  if (password) {
    if (password.length < 6 || password.length > 128) throw badRequest('Mật khẩu tối thiểu 6 ký tự.');
    const account = await db
      .prepare('SELECT Password FROM TaiKhoan WHERE MaKH = ?')
      .bind(maKH)
      .first<{ Password: string }>();
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    if (!account || !(await verifyPassword(currentPassword, account.Password)).ok) {
      throw badRequest('Mật khẩu hiện tại không đúng.');
    }
    statements.push(
      db
        .prepare('UPDATE TaiKhoan SET Password = ? WHERE MaKH = ?')
        .bind(await hashPassword(password, iterations(c)), maKH),
    );
  }
  try {
    await db.batch(statements);
  } catch (e) {
    if (String(e).includes('UQ_KH_Email')) throw badRequest('Email đã được dùng cho tài khoản khác.');
    throw e;
  }
  const profile = await profileDto(db, maKH);
  // A new phone is a new username, so the client receives a fresh token.
  const token = await signToken({ username: newPhone, role: 'KhachHang', maKH, maNV: null }, c.env.JWT_SECRET);
  return c.json({ ...profile, token });
});

// ---------- Cart ----------

async function cartDto(db: D1Database, maKH: number) {
  const cart = await ensureCart(db, maKH);
  const { results } = await db
    .prepare(
      `SELECT ct.MaSP, sp.TenSP, sp.HinhAnh, sp.Gia, n.TenNCC, ct.SoLuong FROM ChiTietGioHang ct
       JOIN SanPham sp ON sp.MaSP = ct.MaSP LEFT JOIN NhaCungCap n ON n.MaNCC = sp.MaNCC
       WHERE ct.MaGH = ? ORDER BY ct.MaCTGH`,
    )
    .bind(cart)
    .all<{ MaSP: number; TenSP: string; HinhAnh: string; Gia: number; TenNCC: string | null; SoLuong: number }>();
  const phone = await db
    .prepare('SELECT SoDienThoai FROM KhachHang WHERE MaKH = ?')
    .bind(maKH)
    .first<{ SoDienThoai: string }>();
  const items = results.map((x) => ({
    id: x.MaSP,
    name: x.TenSP,
    img: normalizeImagePath(x.HinhAnh),
    brand: x.TenNCC ?? '',
    unit: 'Sản phẩm',
    price: fromMinor(x.Gia),
    qty: x.SoLuong,
    lineTotal: fromMinor(x.Gia * x.SoLuong),
  }));
  return {
    cartId: cart,
    customerId: maKH,
    phone: phone?.SoDienThoai ?? '',
    totalQty: items.reduce((s, i) => s + i.qty, 0),
    totalAmount: fromMinor(results.reduce((s, x) => s + x.Gia * x.SoLuong, 0)),
    items,
  };
}

async function ensureCart(db: D1Database, maKH: number): Promise<number> {
  await db.prepare('INSERT OR IGNORE INTO GioHang (MaKH) VALUES (?)').bind(maKH).run();
  const row = await db.prepare('SELECT MaGH FROM GioHang WHERE MaKH = ?').bind(maKH).first<{ MaGH: number }>();
  return row!.MaGH;
}

const MAX_LINE_QTY = 999;

function readCartLine(body: Record<string, unknown>) {
  const productId = int(body.productId);
  const qty = int(body.qty);
  if (!(productId > 0) || !Number.isFinite(qty)) throw badRequest('Dữ liệu giỏ hàng không hợp lệ.');
  return { productId, qty: Math.min(qty, MAX_LINE_QTY) };
}

async function assertProduct(db: D1Database, id: number) {
  if (!(await db.prepare('SELECT 1 FROM SanPham WHERE MaSP = ?').bind(id).first()))
    throw notFound('Không tìm thấy sản phẩm.');
}

store.get('/cart/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  return c.json(await cartDto(c.env.DB, maKH));
});

store.put('/cart/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const body = await readJson<{ items?: Array<Record<string, unknown>> }>(c.req.raw);
  const merged = new Map<number, number>();
  for (const raw of Array.isArray(body.items) ? body.items.slice(0, 200) : []) {
    const id = int(raw.productId);
    const qty = int(raw.qty);
    if (id > 0 && qty > 0) merged.set(id, Math.min(MAX_LINE_QTY, (merged.get(id) ?? 0) + qty));
  }
  const db = c.env.DB;
  if (merged.size) {
    const ids = [...merged.keys()];
    const found = await db
      .prepare(`SELECT COUNT(*) AS n FROM SanPham WHERE MaSP IN (${ids.map(() => '?').join(',')})`)
      .bind(...ids)
      .first<{ n: number }>();
    if (found?.n !== ids.length) throw badRequest('Có sản phẩm trong giỏ hàng không tồn tại.');
  }
  const cart = await ensureCart(db, maKH);
  await db.batch([
    db.prepare('DELETE FROM ChiTietGioHang WHERE MaGH = ?').bind(cart),
    ...[...merged].map(([id, qty]) =>
      db.prepare('INSERT INTO ChiTietGioHang (MaGH, MaSP, SoLuong) VALUES (?, ?, ?)').bind(cart, id, qty),
    ),
  ]);
  return c.json(await cartDto(db, maKH));
});

store.post('/cart/:phone/items', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const { productId, qty } = readCartLine(await readJson(c.req.raw));
  if (qty <= 0) throw badRequest('Dữ liệu giỏ hàng không hợp lệ.');
  await assertProduct(c.env.DB, productId);
  const cart = await ensureCart(c.env.DB, maKH);
  await c.env.DB.prepare(
    `INSERT INTO ChiTietGioHang (MaGH, MaSP, SoLuong) VALUES (?1, ?2, ?3)
     ON CONFLICT (MaGH, MaSP) DO UPDATE SET SoLuong = MIN(SoLuong + excluded.SoLuong, ${MAX_LINE_QTY})`,
  )
    .bind(cart, productId, qty)
    .run();
  return c.json(await cartDto(c.env.DB, maKH));
});

store.put('/cart/:phone/items/:productId{[0-9]+}', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const productId = int(c.req.param('productId'));
  const { qty } = readCartLine({ ...(await readJson(c.req.raw)), productId });
  const db = c.env.DB;
  const cart = await ensureCart(db, maKH);
  if (qty <= 0) {
    await db.prepare('DELETE FROM ChiTietGioHang WHERE MaGH = ? AND MaSP = ?').bind(cart, productId).run();
  } else {
    await assertProduct(db, productId);
    await db
      .prepare(
        'INSERT INTO ChiTietGioHang (MaGH, MaSP, SoLuong) VALUES (?1, ?2, ?3) ON CONFLICT (MaGH, MaSP) DO UPDATE SET SoLuong = excluded.SoLuong',
      )
      .bind(cart, productId, qty)
      .run();
  }
  return c.json(await cartDto(db, maKH));
});

store.delete('/cart/:phone/items/:productId{[0-9]+}', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const cart = await ensureCart(c.env.DB, maKH);
  await c.env.DB.prepare('DELETE FROM ChiTietGioHang WHERE MaGH = ? AND MaSP = ?')
    .bind(cart, int(c.req.param('productId')))
    .run();
  return c.json(await cartDto(c.env.DB, maKH));
});

store.delete('/cart/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const cart = await ensureCart(c.env.DB, maKH);
  await c.env.DB.prepare('DELETE FROM ChiTietGioHang WHERE MaGH = ?').bind(cart).run();
  return c.json(await cartDto(c.env.DB, maKH));
});

// ---------- Orders ----------

store.post('/orders', customerAuth, async (c) => {
  const user = c.get('user');
  const body = await readJson<Record<string, unknown> & { items?: Array<Record<string, unknown>> }>(c.req.raw);
  const phone = normalizePhone(body.phone);
  const receiver = str(body.receiver, 100);
  if (!phone) throw badRequest('Thiếu số điện thoại.');
  if (!receiver) throw badRequest('Thiếu tên người nhận.');
  const items = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
  if (!items.length) throw badRequest('Giỏ hàng trống.');
  const parsed = items.map((x) => ({ productId: int(x.productId), qty: int(x.qty) }));
  if (parsed.some((x) => !(x.productId > 0) || !(x.qty > 0) || x.qty > MAX_LINE_QTY)) {
    throw badRequest('Sản phẩm trong đơn không hợp lệ.');
  }
  const own = await c.env.DB.prepare('SELECT SoDienThoai FROM KhachHang WHERE MaKH = ?')
    .bind(user.maKH)
    .first<{ SoDienThoai: string }>();
  if (!own || own.SoDienThoai !== phone) {
    throw badRequest(
      'Số điện thoại nhận hàng phải là số của tài khoản đang đăng nhập. Hãy cập nhật số điện thoại trong Hồ sơ nếu cần.',
    );
  }
  const email = str(body.email, 100);
  if (email && !isValidEmail(email)) throw badRequest('Email không hợp lệ.');
  const maDH = await createOrder(
    c.env,
    user.maKH!,
    {
      phone,
      receiver,
      email,
      city: str(body.city, 60),
      district: str(body.district, 60),
      ward: str(body.ward, 60),
      address: str(body.address, 150),
      payment: str(body.payment, 50),
      deliveryLabel: str(body.deliveryLabel, 60),
      note: str(body.note, 200),
      promoCode: str(body.promoCode, 50),
      items: parsed,
    },
    str(c.req.header('Idempotency-Key'), 80),
  );
  const dto = await buildOrderDto(c.env, maDH);
  if (dto && dto.payment !== 'QR') background(c, sendOrderEmail(c.env, maDH, 'Đặt hàng thành công', baseUrl(c)));
  return c.json(dto);
});

/** Loads an order and checks that it belongs to the signed-in customer. */
async function ownOrder(c: Context<AppBindings>, id: number) {
  const user = c.get('user');
  const order = await loadOrder(c.env.DB, id);
  if (!order) throw notFound('Không tìm thấy đơn hàng.');
  if (user.role !== 'KhachHang' || order.MaKH !== user.maKH) throw forbidden('Bạn không có quyền xem đơn hàng này.');
  return order;
}

store.get('/orders/by-phone/:phone', customerAuth, async (c) => {
  const maKH = await assertOwnPhone(c, c.req.param('phone'));
  const { results } = await c.env.DB.prepare(
    'SELECT MaDH FROM DonHang WHERE MaKH = ? ORDER BY NgayDat DESC, MaDH DESC LIMIT 200',
  )
    .bind(maKH)
    .all<{ MaDH: number }>();
  const orders = [];
  for (const row of results) {
    const dto = await buildOrderDto(c.env, row.MaDH);
    if (dto) orders.push(dto);
  }
  return c.json(orders);
});

store.get('/orders/:id{[0-9]+}', customerAuth, async (c) => {
  const id = int(c.req.param('id'));
  await ownOrder(c, id);
  return c.json(await buildOrderDto(c.env, id));
});

store.get('/orders/:id{[0-9]+}/payment-qr', customerAuth, async (c) => {
  const id = int(c.req.param('id'));
  await ownOrder(c, id);
  await expireQrIfDue(c.env, id);
  const dto = buildQrDto(c.env, (await loadOrder(c.env.DB, id))!);
  if (!dto) return c.json({ message: 'Không tìm thấy đơn hàng.' }, 404);
  if (dto.isExpired) return c.json({ message: 'Mã QR đã hết hiệu lực.' }, 410);
  return c.json(dto);
});

/**
 * Redirects to the VietQR image. Used as an <img src>, so it carries no token; it only reveals the
 * shop's own bank details and the amount for a QR order that is still awaiting payment.
 */
store.get('/orders/:id{[0-9]+}/payment-qr-image', async (c) => {
  const id = int(c.req.param('id'));
  await expireQrIfDue(c.env, id);
  const order = await loadOrder(c.env.DB, id);
  if (!order) return c.json({ message: 'Không tìm thấy đơn hàng.' }, 404);
  if (order.LoaiThanhToan !== 'QR') return c.json({ message: 'Đơn hàng không dùng QR.' }, 404);
  if (order.TrangThai !== 'Chờ thanh toán QR')
    return c.json({ message: 'Mã QR không tồn tại hoặc đã hết hiệu lực.' }, 404);
  c.header('Cache-Control', 'no-store');
  if (c.env.DEMO_MODE === '1') {
    // Public demo: never show a real bank account. The order still waits for payment and expires as usual.
    const amount = fromMinor(order.TongTien).toLocaleString('vi-VN');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" fill="#fff" stroke="#b45309" stroke-width="6" stroke-dasharray="14 8"/><text x="160" y="120" font-family="Arial,sans-serif" font-size="34" font-weight="700" fill="#b45309" text-anchor="middle">DEMO</text><text x="160" y="165" font-family="Arial,sans-serif" font-size="16" fill="#1f2937" text-anchor="middle">Thanh toán giả lập</text><text x="160" y="192" font-family="Arial,sans-serif" font-size="16" fill="#1f2937" text-anchor="middle">Không chuyển tiền thật</text><text x="160" y="235" font-family="Arial,sans-serif" font-size="18" font-weight="700" fill="#1f2937" text-anchor="middle">${amount} đ · ĐH #${id}</text></svg>`;
    return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
  }
  if (!c.env.VIETQR_BANK_ID || !c.env.VIETQR_ACCOUNT_NO)
    return c.json({ message: 'Cửa hàng chưa cấu hình tài khoản nhận tiền.' }, 503);
  return c.redirect(vietQrImageUrl(c.env, order), 302);
});

store.get('/orders/:id{[0-9]+}/payment-status', customerAuth, async (c) => {
  const id = int(c.req.param('id'));
  await ownOrder(c, id);
  await expireQrIfDue(c.env, id);
  const order = (await loadOrder(c.env.DB, id))!;
  const payment = await c.env.DB.prepare('SELECT TrangThai FROM ThanhToan WHERE MaDH = ? ORDER BY MaTT DESC LIMIT 1')
    .bind(id)
    .first<{ TrangThai: string }>();
  return c.json({
    paid: payment?.TrangThai === 'Đã thanh toán',
    expired: order.TrangThai === 'Đã hủy',
    status: order.TrangThai,
    paymentStatus: payment?.TrangThai ?? 'Chưa thanh toán',
  });
});

/** Expires the QR order only when its deadline has really passed (legacy version forced it). */
store.post('/orders/:id{[0-9]+}/expire-if-needed', async (c) => {
  const id = int(c.req.param('id'));
  await expireQrIfDue(c.env, id);
  const order = await loadOrder(c.env.DB, id);
  if (!order) return c.json({ message: 'Không tìm thấy đơn hàng.' }, 404);
  return c.json({ success: true, status: order.TrangThai });
});

/** Customer gives up a pending QR payment; the order is cancelled and restocked. */
store.post('/orders/:id{[0-9]+}/invalidate-qr', customerAuth, async (c) => {
  const id = int(c.req.param('id'));
  const order = await ownOrder(c, id);
  if (order.LoaiThanhToan === 'QR' && order.TrangThai === 'Chờ thanh toán QR') {
    await cancelOrder(c.env, id, 'Đơn hàng hủy vì quá thời hạn thanh toán QR', 'customer').catch(() => undefined);
  }
  return c.json({ success: true });
});

store.post('/orders/:id{[0-9]+}/cancel', customerAuth, async (c) => {
  const id = int(c.req.param('id'));
  await ownOrder(c, id);
  const body = await readJson(c.req.raw);
  const reason = str(body.lyDoHuy, 500) || 'Khách hàng yêu cầu hủy đơn hàng.';
  const result = await cancelOrder(c.env, id, reason, 'customer');
  if (result === 'cancelled') background(c, sendOrderEmail(c.env, id, 'Đơn hàng đã hủy', baseUrl(c)));
  return c.json(await buildOrderDto(c.env, id));
});

/**
 * Manual QR confirmation. The legacy endpoint let anyone mark any order as paid without proof;
 * it is now limited to the admin, who confirms after checking the bank statement.
 */
store.post('/orders/:id{[0-9]+}/confirm-qr', requireAuth(['Admin']), async (c) => {
  requireAdminWrite(c);
  const id = int(c.req.param('id'));
  const order = await loadOrder(c.env.DB, id);
  if (!order) throw notFound('Không tìm thấy đơn hàng.');
  if (order.LoaiThanhToan !== 'QR') throw badRequest('Đơn hàng này không sử dụng thanh toán QR.');
  const result = await confirmPayment(c.env, id, {
    amountMinor: null,
    source: 'Quản trị viên xác nhận đã nhận chuyển khoản QR.',
    txId: null,
  });
  if (result === 'confirmed') background(c, sendOrderEmail(c.env, id, 'Thanh toán thành công', baseUrl(c)));
  return c.json(await buildOrderDto(c.env, id));
});

// ---------- Bank webhooks ----------

function assertWebhookSecret(c: Context<AppBindings>, provided: string) {
  const expected = c.env.WEBHOOK_SECRET ?? '';
  // Fail closed: without a configured secret no payment can be confirmed automatically.
  if (!expected || !timingSafeEqualText(provided, expected)) throw unauthorized('Sai webhook secret.');
}

async function handleTransfer(
  c: Context<AppBindings>,
  content: string,
  orderCodeText: string,
  amount: number,
  txId: string | null,
) {
  const id = parseOrderCode(orderCodeText, content);
  if (id <= 0) throw badRequest('Mã đơn hàng không hợp lệ.');
  const expected = `LYN${String(id).padStart(6, '0')}`;
  if (!`${content} ${orderCodeText}`.toUpperCase().includes(expected)) {
    throw badRequest('Nội dung chuyển khoản chưa chứa mã đơn hàng.');
  }
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('Số tiền chuyển khoản không hợp lệ.');
  const result = await confirmPayment(c.env, id, {
    amountMinor: toMinor(amount),
    source: 'Xác nhận chuyển khoản thành công qua webhook.',
    txId,
  });
  if (result === 'already') return c.json({ message: 'Đơn đã được xác nhận trước đó.' });
  background(c, sendOrderEmail(c.env, id, 'Thanh toán thành công', baseUrl(c)));
  return c.json({ success: true, message: 'Đã xác nhận chuyển khoản thành công.' });
}

store.post('/payments/webhook/sepay', async (c) => {
  const auth = c.req.header('Authorization') ?? '';
  assertWebhookSecret(c, auth.startsWith('Apikey ') ? auth.slice(7) : '');
  const body = await readJson(c.req.raw);
  const content = str(body.content ?? body.description, 500);
  const match = /LYN\d+/.exec(content.toUpperCase());
  if (!match) throw badRequest('Không tìm thấy mã đơn');
  const amount = Number(body.transferAmount ?? body.amount ?? 0);
  const txId =
    body.id !== undefined
      ? `sepay:${str(body.id, 60)}`
      : body.referenceCode
        ? `sepay-ref:${str(body.referenceCode, 60)}`
        : null;
  return handleTransfer(c, content, match[0], amount, txId);
});

store.post('/payments/webhook/bank-transfer', async (c) => {
  const body = await readJson(c.req.raw);
  assertWebhookSecret(c, str(body.secret, 200));
  return handleTransfer(
    c,
    str(body.transferContent, 500),
    str(body.orderCode, 50),
    Number(body.amount ?? 0),
    body.transactionId ? `bank:${str(body.transactionId, 60)}` : null,
  );
});
