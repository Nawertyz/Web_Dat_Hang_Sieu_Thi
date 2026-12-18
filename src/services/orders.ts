/**
 * Order lifecycle: creation, payment, status changes, cancellation and QR expiry.
 *
 * D1 has no interactive transactions, so each multi-step operation is one `db.batch()`, which
 * D1 runs atomically (any failing statement rolls the whole batch back):
 *  - stock is decremented with `SoLuongTon - n`; the CHECK (SoLuongTon >= 0) aborts the batch when
 *    another order took the stock first, so overselling cannot happen under concurrency;
 *  - follow-up statements of a status change (restock, payment, notification) are guarded by
 *    `DonHang.CapNhatToken`, a random token written by the status UPDATE in the same batch, so they
 *    run exactly once and only when the status change itself took effect.
 */
import type { Env } from '../env';
import { badRequest, HttpError, notFound } from '../lib/http';
import { fromMinor, percentDiscountMinor, toMinor } from '../lib/money';
import {
  buildPersistedOrderNote,
  DEFAULT_DELIVERY_LABEL,
  extractDeliveryLabel,
  extractPlainNote,
  normalizeImagePath,
  normalizePaymentMethod,
  orderCode,
  statusText,
  type OrderStatus,
} from '../lib/text';
import { addMinutes, formatVnDateTime, nowIso, toVnOffsetIso } from '../lib/time';
import { buildOrderEmail, sendEmail, type OrderEmailData } from './email';
import { resolvePromotion } from './promotions';

export const FREE_SHIPPING_THRESHOLD_MINOR = toMinor(300_000);
export const SHIPPING_FEE_MINOR = toMinor(15_000);
const CANCELLABLE_BY_CUSTOMER: OrderStatus[] = ['Chờ xác nhận', 'Chờ thanh toán QR'];
const ONLINE_METHODS = new Set(['Chuyển khoản', 'QR', 'Momo', 'VNPay']);

export const shippingFeeFor = (subtotalMinor: number) =>
  subtotalMinor >= FREE_SHIPPING_THRESHOLD_MINOR ? 0 : SHIPPING_FEE_MINOR;

export const qrTtlMinutes = (env: Env) => {
  const n = Number.parseInt(env.QR_PAYMENT_TTL_MINUTES ?? '1', 10);
  return Number.isSafeInteger(n) && n > 0 && n <= 1440 ? n : 1;
};

/** Allowed admin status transitions (BR-ORD-05). Terminal states cannot be changed. */
export const ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  'Chờ xác nhận': ['Đã xác nhận', 'Đang chuẩn bị', 'Đang giao', 'Đã giao', 'Đã hủy'],
  'Chờ thanh toán QR': ['Đã xác nhận', 'Đã hủy'],
  'Đã xác nhận': ['Đang chuẩn bị', 'Đang giao', 'Đã giao', 'Đã hủy'],
  'Đang chuẩn bị': ['Đang giao', 'Đã giao', 'Đã hủy'],
  'Đang giao': ['Đã giao', 'Đã hủy'],
  'Đã giao': [],
  'Hết hạn thanh toán': [],
  'Đã hủy': [],
};

export interface CreateOrderInput {
  phone: string;
  receiver: string;
  email: string;
  city: string;
  district: string;
  ward: string;
  address: string;
  payment: string;
  deliveryLabel: string;
  note: string;
  promoCode: string;
  items: Array<{ productId: number; qty: number }>;
}

interface ProductRow {
  MaSP: number;
  TenSP: string;
  Gia: number;
  SoLuongTon: number;
}

/** Maps a D1 constraint failure inside an order batch to a user-facing message. */
function mapBatchError(error: unknown, products: Map<number, ProductRow>): HttpError {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('SoLuongTon')) {
    const names = [...products.values()].map((p) => p.TenSP).join(', ');
    return new HttpError(
      409,
      `Tồn kho vừa thay đổi, một số sản phẩm không còn đủ số lượng (${names}). Vui lòng kiểm tra lại giỏ hàng.`,
    );
  }
  if (message.includes('KhuyenMai') || message.includes('SoLuong IS NULL')) {
    return new HttpError(409, 'Mã khuyến mãi vừa hết lượt sử dụng. Vui lòng đặt lại đơn hàng.');
  }
  if (message.includes('UQ_KH_Email')) return badRequest('Email đã được dùng cho tài khoản khác.');
  console.error('order batch failed', message);
  return new HttpError(500, 'Không tạo được đơn hàng. Vui lòng thử lại.');
}

export async function createOrder(
  env: Env,
  maKH: number,
  input: CreateOrderInput,
  idempotencyKey: string,
): Promise<number> {
  const db = env.DB;
  if (idempotencyKey) {
    const existing = await db
      .prepare('SELECT MaDH FROM DonHang WHERE MaKH = ? AND IdempotencyKey = ?')
      .bind(maKH, idempotencyKey)
      .first<{ MaDH: number }>();
    if (existing) return existing.MaDH;
  }

  const fullAddress = [input.address, input.ward, input.district, input.city].filter((x) => x.trim()).join(', ');
  if (!fullAddress) throw badRequest('Thiếu địa chỉ giao hàng.');
  if (fullAddress.length > 200) throw badRequest('Địa chỉ giao hàng quá dài (tối đa 200 ký tự).');

  // Merge duplicate lines of the same product, as the legacy cart did.
  const quantities = new Map<number, number>();
  for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.qty);
  const ids = [...quantities.keys()];
  const { results } = await db
    .prepare(`SELECT MaSP, TenSP, Gia, SoLuongTon FROM SanPham WHERE MaSP IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<ProductRow>();
  const products = new Map(results.map((p) => [p.MaSP, p]));
  if (products.size !== ids.length) throw badRequest('Có sản phẩm không tồn tại.');

  let subtotal = 0;
  for (const [id, qty] of quantities) {
    const p = products.get(id)!;
    if (p.SoLuongTon < qty) throw badRequest(`Sản phẩm ${p.TenSP} chỉ còn ${p.SoLuongTon} trong tồn kho.`);
    subtotal += p.Gia * qty;
  }

  let note = input.note.trim().slice(0, 200);
  const deliveryLabel = input.deliveryLabel.trim() || DEFAULT_DELIVERY_LABEL;
  const promo = await resolvePromotion(db, input.promoCode, subtotal, true, maKH);
  const shipping = shippingFeeFor(subtotal);
  let total = subtotal + shipping;
  if (promo.valid) {
    total = Math.max(0, total - promo.discountMinor);
    note = note ? `${note} | Áp dụng mã ${promo.code}` : `Áp dụng mã ${promo.code}`;
  }
  const persistedNote = buildPersistedOrderNote(note, deliveryLabel);

  const paymentMethod = normalizePaymentMethod(input.payment);
  const isQr = paymentMethod === 'QR';
  const status: OrderStatus = isQr ? 'Chờ thanh toán QR' : 'Chờ xác nhận';
  const now = nowIso();
  const deadline = isQr ? addMinutes(now, qrTtlMinutes(env)) : null;
  const orderKey = crypto.randomUUID();
  const orderIdSql = '(SELECT MaDH FROM DonHang WHERE OrderKey = ?)';
  const totalText = `${fromMinor(total).toLocaleString('vi-VN')}đ`;

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE KhachHang SET TenKH = ?, Email = CASE WHEN ? <> '' THEN ? ELSE Email END, DiaChi = ? WHERE MaKH = ?`,
      )
      .bind(input.receiver, input.email, input.email, fullAddress, maKH),
    db
      .prepare('INSERT INTO DiaChiGiaoHang (MaKH, DiaChi, GhiChu) VALUES (?, ?, ?)')
      .bind(maKH, fullAddress, persistedNote),
    db
      .prepare(
        `INSERT INTO DonHang (MaKH, NgayDat, TrangThai, TongTien, MaKM, MaDC, LoaiThanhToan, HanThanhToan, OrderKey, IdempotencyKey)
         VALUES (?, ?, ?, ?, ?, last_insert_rowid(), ?, ?, ?, ?)`,
      )
      .bind(
        maKH,
        now,
        status,
        total,
        promo.valid ? promo.promotionId : null,
        paymentMethod,
        deadline,
        orderKey,
        idempotencyKey || null,
      ),
  ];
  for (const [id, qty] of quantities) {
    const p = products.get(id)!;
    statements.push(db.prepare('UPDATE SanPham SET SoLuongTon = SoLuongTon - ? WHERE MaSP = ?').bind(qty, id));
    statements.push(
      db
        .prepare(`INSERT INTO ChiTietDonHang (MaDH, MaSP, SoLuong, DonGia) VALUES (${orderIdSql}, ?, ?, ?)`)
        .bind(orderKey, id, qty, p.Gia),
    );
  }
  if (promo.valid && promo.promotionId !== null) {
    // Limited codes lose one use; the CHECK (SoLuong >= 0) rejects the order if the last use was taken.
    statements.push(
      db
        .prepare('UPDATE KhuyenMai SET SoLuong = SoLuong - 1 WHERE MaKM = ? AND SoLuong IS NOT NULL')
        .bind(promo.promotionId),
    );
  }
  statements.push(
    db
      .prepare(`INSERT INTO ThanhToan (MaDH, PhuongThuc, TrangThai) VALUES (${orderIdSql}, ?, 'Chưa thanh toán')`)
      .bind(orderKey, paymentMethod),
    db
      .prepare(`INSERT INTO LichSuDonHang (MaDH, TrangThai, ThoiGian, GhiChu) VALUES (${orderIdSql}, ?, ?, ?)`)
      .bind(
        orderKey,
        status,
        now,
        isQr
          ? `Tạo đơn chờ thanh toán QR trong ${qrTtlMinutes(env)} phút.`
          : 'Tạo đơn hàng thành công và đã trừ tồn kho.',
      ),
    db
      .prepare(
        `INSERT INTO OrderInventoryStatus (MaDH, StockDeducted, RestockedOnCancel, UpdatedAt) VALUES (${orderIdSql}, 1, 0, ?)`,
      )
      .bind(orderKey, now),
    db
      .prepare(
        `INSERT INTO ThongBao (MaKH, MaDH, TieuDe, NoiDung, Loai, NgayTao)
         SELECT ?, MaDH, ?, 'Đơn hàng LYN' || printf('%06d', MaDH) || ?, 'DonHang', ? FROM DonHang WHERE OrderKey = ?`,
      )
      .bind(
        maKH,
        isQr ? 'Đơn hàng đang chờ thanh toán' : 'Đặt hàng thành công',
        isQr
          ? ` đang chờ thanh toán QR. Tổng tiền: ${totalText}.`
          : ` đã được tạo và tồn kho đã cập nhật. Tổng tiền: ${totalText}.`,
        now,
        orderKey,
      ),
  );

  try {
    await db.batch(statements);
  } catch (error) {
    // A concurrent retry with the same Idempotency-Key may have won the unique index.
    if (idempotencyKey && String(error).includes('UQ_DonHang_Idempotency')) {
      const again = await db
        .prepare('SELECT MaDH FROM DonHang WHERE MaKH = ? AND IdempotencyKey = ?')
        .bind(maKH, idempotencyKey)
        .first<{ MaDH: number }>();
      if (again) return again.MaDH;
    }
    throw mapBatchError(error, products);
  }
  const created = await db
    .prepare('SELECT MaDH FROM DonHang WHERE OrderKey = ?')
    .bind(orderKey)
    .first<{ MaDH: number }>();
  return created!.MaDH;
}

interface OrderRow {
  MaDH: number;
  MaKH: number;
  NgayDat: string;
  TrangThai: OrderStatus;
  TongTien: number;
  LoaiThanhToan: string;
  HanThanhToan: string | null;
  LyDoHuy: string | null;
  TenKH: string;
  SoDienThoai: string;
  Email: string;
  KhachDiaChi: string;
  DiaChi: string | null;
  GhiChu: string | null;
  MaCode: string | null;
  PhanTramGiam: number | null;
}

export async function loadOrder(db: D1Database, maDH: number): Promise<OrderRow | null> {
  return db
    .prepare(
      `SELECT dh.MaDH, dh.MaKH, dh.NgayDat, dh.TrangThai, dh.TongTien, dh.LoaiThanhToan, dh.HanThanhToan, dh.LyDoHuy,
              kh.TenKH, kh.SoDienThoai, kh.Email, kh.DiaChi AS KhachDiaChi, dc.DiaChi, dc.GhiChu,
              km.MaCode, km.PhanTramGiam
       FROM DonHang dh
       JOIN KhachHang kh ON kh.MaKH = dh.MaKH
       LEFT JOIN DiaChiGiaoHang dc ON dc.MaDC = dh.MaDC
       LEFT JOIN KhuyenMai km ON km.MaKM = dh.MaKM
       WHERE dh.MaDH = ?`,
    )
    .bind(maDH)
    .first<OrderRow>();
}

interface ItemRow {
  MaSP: number;
  TenSP: string;
  HinhAnh: string | null;
  TenNCC: string | null;
  SoLuong: number;
  DonGia: number;
}

async function loadItems(db: D1Database, maDH: number): Promise<ItemRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ct.MaSP, sp.TenSP, sp.HinhAnh, ncc.TenNCC, ct.SoLuong, ct.DonGia
       FROM ChiTietDonHang ct JOIN SanPham sp ON sp.MaSP = ct.MaSP
       LEFT JOIN NhaCungCap ncc ON ncc.MaNCC = sp.MaNCC
       WHERE ct.MaDH = ? ORDER BY ct.MaCTDH`,
    )
    .bind(maDH)
    .all<ItemRow>();
  return results;
}

async function latestPayment(db: D1Database, maDH: number) {
  return db
    .prepare('SELECT MaTT, PhuongThuc, TrangThai FROM ThanhToan WHERE MaDH = ? ORDER BY MaTT DESC LIMIT 1')
    .bind(maDH)
    .first<{ MaTT: number; PhuongThuc: string; TrangThai: string }>();
}

const qrDeadline = (order: Pick<OrderRow, 'HanThanhToan' | 'NgayDat'>) =>
  order.HanThanhToan ?? addMinutes(order.NgayDat, 1);

export function buildQrDto(env: Env, order: OrderRow, now = nowIso()) {
  if (order.LoaiThanhToan !== 'QR') return null;
  const expiresAt = qrDeadline(order);
  const remaining = Math.max(0, Math.floor((Date.parse(expiresAt) - Date.parse(now)) / 1000));
  const code = orderCode(order.MaDH);
  return {
    orderId: order.MaDH,
    orderCode: code,
    amount: fromMinor(order.TongTien),
    qrCodeUrl: `/api/store/orders/${order.MaDH}/payment-qr-image?ts=${Math.floor(Date.parse(now) / 1000)}`,
    transferContent: code,
    // DEMO_MODE: the public demo never shows the real account (see payment-qr-image).
    bankName: env.DEMO_MODE === '1' ? 'DEMO – thanh toán giả lập' : (env.VIETQR_BANK_NAME ?? ''),
    bankAccount: env.DEMO_MODE === '1' ? 'DEMO-KHONG-CHUYEN-TIEN' : (env.VIETQR_ACCOUNT_NO ?? ''),
    accountName: env.DEMO_MODE === '1' ? 'LYN MART DEMO' : (env.VIETQR_ACCOUNT_NAME ?? ''),
    expiresAt: toVnOffsetIso(expiresAt),
    remainingSeconds: remaining,
    isExpired: remaining <= 0 || order.TrangThai === 'Hết hạn thanh toán' || order.TrangThai === 'Đã hủy',
    status: order.TrangThai,
  };
}

export function vietQrImageUrl(env: Env, order: Pick<OrderRow, 'MaDH' | 'TongTien'>): string {
  const amount = Math.round(order.TongTien / 100);
  const content = encodeURIComponent(orderCode(order.MaDH));
  const name = encodeURIComponent(env.VIETQR_ACCOUNT_NAME ?? '');
  return `https://img.vietqr.io/image/${env.VIETQR_BANK_ID}-${env.VIETQR_ACCOUNT_NO}-compact2.png?amount=${amount}&addInfo=${content}&accountName=${name}`;
}

/** Legacy OrderDto consumed by checkout, tracking and profile pages. */
export async function buildOrderDto(env: Env, maDH: number) {
  await expireQrIfDue(env, maDH);
  const order = await loadOrder(env.DB, maDH);
  if (!order) return null;
  const items = await loadItems(env.DB, maDH);
  const payment = await latestPayment(env.DB, maDH);
  const paid = await env.DB.prepare(
    "SELECT 1 AS x FROM ThanhToan WHERE MaDH = ? AND TrangThai = 'Đã thanh toán' LIMIT 1",
  )
    .bind(maDH)
    .first();
  const qr = buildQrDto(env, order);
  const subtotal = items.reduce((s, i) => s + i.DonGia * i.SoLuong, 0);
  const shipping = shippingFeeFor(subtotal);
  let discount: number;
  if (order.PhanTramGiam && order.PhanTramGiam > 0) {
    discount = Math.min(subtotal, percentDiscountMinor(subtotal, order.PhanTramGiam));
  } else {
    discount = Math.max(0, subtotal + shipping - order.TongTien);
  }
  return {
    id: order.MaDH,
    code: orderCode(order.MaDH),
    createdAt: toVnOffsetIso(order.NgayDat),
    createdAtText: formatVnDateTime(order.NgayDat),
    receiver: order.TenKH,
    phone: order.SoDienThoai,
    address: order.DiaChi ?? order.KhachDiaChi,
    payment: payment?.PhuongThuc ?? order.LoaiThanhToan ?? 'COD',
    deliveryLabel: extractDeliveryLabel(order.GhiChu) || DEFAULT_DELIVERY_LABEL,
    note: extractPlainNote(order.GhiChu),
    total: fromMinor(order.TongTien),
    subtotal: fromMinor(subtotal),
    shippingFee: fromMinor(shipping),
    discountAmount: fromMinor(discount),
    appliedPromoCode: order.MaCode ?? '',
    status: order.TrangThai,
    statusText: statusText(order.TrangThai),
    canCancel: CANCELLABLE_BY_CUSTOMER.includes(order.TrangThai),
    isPaid: Boolean(paid),
    qrCodeUrl: qr?.qrCodeUrl ?? '',
    qrTransferContent: qr?.transferContent ?? '',
    qrBankName: qr?.bankName ?? '',
    qrBankAccount: qr?.bankAccount ?? '',
    qrAccountName: qr?.accountName ?? '',
    qrExpiresAt: qr?.expiresAt ?? '',
    qrRemainingSeconds: qr?.remainingSeconds ?? 0,
    qrExpired: qr?.isExpired ?? false,
    cancelReason: order.LyDoHuy ?? '',
    items: items.map((i) => ({
      id: i.MaSP,
      name: i.TenSP,
      img: normalizeImagePath(i.HinhAnh),
      brand: i.TenNCC ?? '',
      unit: 'Sản phẩm',
      price: fromMinor(i.DonGia),
      qty: i.SoLuong,
    })),
  };
}

/**
 * Statements that run only when the status UPDATE carrying `token` took effect:
 * restock (once, based on OrderInventoryStatus), payment status and a customer notification.
 */
function followUps(
  db: D1Database,
  maDH: number,
  token: string,
  now: string,
  opts: {
    restock?: boolean;
    unpaidPaymentStatus?: 'Chưa thanh toán' | 'Đã hủy';
    markPaid?: { method: string; txId: string | null };
    notification?: { title: string; content: string };
  },
): D1PreparedStatement[] {
  const guard = 'EXISTS (SELECT 1 FROM DonHang WHERE MaDH = ?1 AND CapNhatToken = ?2)';
  const out: D1PreparedStatement[] = [];
  if (opts.restock) {
    out.push(
      db
        .prepare(
          `INSERT INTO OrderInventoryStatus (MaDH, StockDeducted, RestockedOnCancel, UpdatedAt)
           SELECT ?1, 0, 0, ?3 WHERE ${guard} AND NOT EXISTS (SELECT 1 FROM OrderInventoryStatus WHERE MaDH = ?1)`,
        )
        .bind(maDH, token, now),
      db
        .prepare(
          `UPDATE SanPham SET SoLuongTon = SoLuongTon + (SELECT SUM(SoLuong) FROM ChiTietDonHang WHERE MaDH = ?1 AND MaSP = SanPham.MaSP)
           WHERE MaSP IN (SELECT MaSP FROM ChiTietDonHang WHERE MaDH = ?1) AND ${guard}
             AND EXISTS (SELECT 1 FROM OrderInventoryStatus WHERE MaDH = ?1 AND StockDeducted = 1 AND RestockedOnCancel = 0)`,
        )
        .bind(maDH, token),
      db
        .prepare(
          `UPDATE OrderInventoryStatus SET StockDeducted = 0, RestockedOnCancel = 1, UpdatedAt = ?3
           WHERE MaDH = ?1 AND StockDeducted = 1 AND RestockedOnCancel = 0 AND ${guard}`,
        )
        .bind(maDH, token, now),
    );
  }
  if (opts.unpaidPaymentStatus) {
    out.push(
      db
        .prepare(
          `UPDATE ThanhToan SET TrangThai = ?3 WHERE MaTT = (SELECT MAX(MaTT) FROM ThanhToan WHERE MaDH = ?1)
           AND TrangThai <> 'Đã thanh toán' AND ${guard}`,
        )
        .bind(maDH, token, opts.unpaidPaymentStatus),
    );
  }
  if (opts.markPaid) {
    out.push(
      db
        .prepare(
          `UPDATE ThanhToan SET TrangThai = 'Đã thanh toán', NgayThanhToan = ?3, PhuongThuc = ?4, MaGiaoDich = ?5
           WHERE MaTT = (SELECT MAX(MaTT) FROM ThanhToan WHERE MaDH = ?1) AND TrangThai <> 'Đã thanh toán' AND ${guard}`,
        )
        .bind(maDH, token, now, opts.markPaid.method, opts.markPaid.txId),
    );
  }
  if (opts.notification) {
    out.push(
      db
        .prepare(
          `INSERT INTO ThongBao (MaKH, MaDH, TieuDe, NoiDung, Loai, NgayTao)
           SELECT MaKH, MaDH, ?3, ?4, 'DonHang', ?5 FROM DonHang WHERE MaDH = ?1 AND CapNhatToken = ?2`,
        )
        .bind(maDH, token, opts.notification.title, opts.notification.content, now),
    );
  }
  return out;
}

/** Cancels a QR order whose payment deadline has passed (idempotent, safe to call from any reader). */
export async function expireQrIfDue(env: Env, maDH: number, now = nowIso()): Promise<boolean> {
  const db = env.DB;
  const token = crypto.randomUUID();
  const reason = 'Đơn hàng hủy vì quá thời hạn thanh toán QR';
  const results = await db.batch([
    db
      .prepare(
        `UPDATE DonHang SET TrangThai = 'Đã hủy', LyDoHuy = COALESCE(NULLIF(LyDoHuy, ''), ?3),
                HanThanhToan = COALESCE(HanThanhToan, strftime('%Y-%m-%dT%H:%M:%fZ', NgayDat, '+1 minutes')),
                GhiChuCapNhat = ?3, CapNhatToken = ?2
         WHERE MaDH = ?1 AND LoaiThanhToan = 'QR' AND TrangThai = 'Chờ thanh toán QR'
           AND COALESCE(HanThanhToan, strftime('%Y-%m-%dT%H:%M:%fZ', NgayDat, '+1 minutes')) <= ?4
           AND NOT EXISTS (SELECT 1 FROM ThanhToan WHERE MaDH = ?1 AND TrangThai = 'Đã thanh toán')`,
      )
      .bind(maDH, token, reason, now),
    ...followUps(db, maDH, token, now, {
      restock: true,
      unpaidPaymentStatus: 'Chưa thanh toán',
      notification: {
        title: 'Đơn hàng đã hủy',
        content: `Đơn hàng ${orderCode(maDH)} đã bị hủy vì quá thời hạn thanh toán QR.`,
      },
    }),
  ]);
  return (results[0].meta.changes ?? 0) > 0;
}

/** Cancels every overdue QR order; called by the cron trigger. */
export async function expireOverdueQrOrders(env: Env, now = nowIso()): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT MaDH FROM DonHang WHERE LoaiThanhToan = 'QR' AND TrangThai = 'Chờ thanh toán QR'
     AND COALESCE(HanThanhToan, strftime('%Y-%m-%dT%H:%M:%fZ', NgayDat, '+1 minutes')) <= ? LIMIT 50`,
  )
    .bind(now)
    .all<{ MaDH: number }>();
  let count = 0;
  for (const row of results) if (await expireQrIfDue(env, row.MaDH, now)) count++;
  return count;
}

export async function cancelOrder(
  env: Env,
  maDH: number,
  reason: string,
  by: 'customer' | 'admin',
  maNV: number | null = null,
): Promise<'cancelled' | 'already'> {
  const db = env.DB;
  const order = await loadOrder(db, maDH);
  if (!order) throw notFound('Không tìm thấy đơn hàng.');
  if (order.TrangThai === 'Đã hủy') return 'already';
  const allowed =
    by === 'customer'
      ? CANCELLABLE_BY_CUSTOMER
      : (Object.keys(ADMIN_TRANSITIONS) as OrderStatus[]).filter((s) => ADMIN_TRANSITIONS[s].includes('Đã hủy'));
  if (!allowed.includes(order.TrangThai)) throw badRequest('Đơn hàng này không thể hủy ở thời điểm hiện tại.');
  const now = nowIso();
  const token = crypto.randomUUID();
  const placeholders = allowed.map((_, i) => `?${i + 5}`).join(', ');
  const results = await db.batch([
    db
      .prepare(
        `UPDATE DonHang SET TrangThai = 'Đã hủy', LyDoHuy = ?3, GhiChuCapNhat = ?3, CapNhatToken = ?2, MaNV = COALESCE(?4, MaNV)
         WHERE MaDH = ?1 AND TrangThai IN (${placeholders})`,
      )
      .bind(maDH, token, reason, maNV, ...allowed),
    ...followUps(db, maDH, token, now, {
      restock: true,
      unpaidPaymentStatus: order.LoaiThanhToan === 'QR' ? 'Đã hủy' : undefined,
      notification: {
        title: by === 'customer' ? 'Đơn hàng đã hủy' : 'Đơn hàng bị hủy',
        content: `Đơn hàng ${orderCode(maDH)} đã ${by === 'customer' ? 'được hủy' : 'bị hủy'}. ${reason}`,
      },
    }),
  ]);
  if ((results[0].meta.changes ?? 0) === 0)
    throw new HttpError(409, 'Trạng thái đơn hàng vừa thay đổi. Vui lòng tải lại.');
  return 'cancelled';
}

/**
 * Records a confirmed payment and moves a pending order to 'Đã xác nhận'. Used by the bank
 * webhooks and by admin reconciliation; a bank transaction id can confirm only one payment.
 */
export async function confirmPayment(
  env: Env,
  maDH: number,
  opts: { amountMinor: number | null; source: string; txId: string | null; maNV?: number | null },
): Promise<'confirmed' | 'already'> {
  await expireQrIfDue(env, maDH);
  const db = env.DB;
  const order = await loadOrder(db, maDH);
  if (!order) throw notFound('Không tìm thấy đơn hàng.');
  if (order.TrangThai === 'Đã hủy') throw badRequest('Đơn hàng đã hết hạn thanh toán.');
  const payment = await latestPayment(db, maDH);
  if (!payment) throw notFound('Không tìm thấy thanh toán.');
  if (payment.TrangThai === 'Đã thanh toán') return 'already';
  if (opts.amountMinor !== null && opts.amountMinor < order.TongTien) throw badRequest('Số tiền chuyển khoản chưa đủ.');
  if (opts.txId) {
    const used = await db.prepare('SELECT MaDH FROM ThanhToan WHERE MaGiaoDich = ?').bind(opts.txId).first();
    if (used) return 'already';
  }
  const now = nowIso();
  const token = crypto.randomUUID();
  const method = order.LoaiThanhToan === 'QR' ? 'QR' : 'Chuyển khoản';
  const results = await db.batch([
    db
      .prepare(
        `UPDATE DonHang SET TrangThai = CASE WHEN TrangThai IN ('Chờ xác nhận', 'Chờ thanh toán QR') THEN 'Đã xác nhận' ELSE TrangThai END,
                GhiChuCapNhat = ?3, CapNhatToken = ?2, MaNV = COALESCE(?4, MaNV)
         WHERE MaDH = ?1 AND TrangThai <> 'Đã hủy'
           AND NOT EXISTS (SELECT 1 FROM ThanhToan WHERE MaDH = ?1 AND TrangThai = 'Đã thanh toán')`,
      )
      .bind(maDH, token, opts.source, opts.maNV ?? null),
    ...followUps(db, maDH, token, now, {
      markPaid: { method, txId: opts.txId },
      notification: {
        title: 'Thanh toán thành công',
        content: `Đơn hàng ${orderCode(maDH)} đã thanh toán thành công.`,
      },
    }),
  ]);
  return (results[0].meta.changes ?? 0) > 0 ? 'confirmed' : 'already';
}

/** Admin status change following ADMIN_TRANSITIONS; cancellation is routed to cancelOrder. */
export async function updateOrderStatus(env: Env, maDH: number, next: OrderStatus, maNV: number | null) {
  const db = env.DB;
  const order = await loadOrder(db, maDH);
  if (!order) throw notFound('Không tìm thấy đơn hàng.');
  if (next === order.TrangThai) return;
  if (!ADMIN_TRANSITIONS[order.TrangThai].includes(next)) {
    throw badRequest(`Không thể chuyển đơn hàng từ "${order.TrangThai}" sang "${next}".`);
  }
  if (next === 'Đã hủy') {
    await cancelOrder(env, maDH, 'Đơn hàng đã bị hủy bởi quản trị viên.', 'admin', maNV);
    return;
  }
  const now = nowIso();
  const token = crypto.randomUUID();
  // Online payments are confirmed when the shop confirms the order (legacy rule); cash on
  // delivery is only collected when the order is delivered.
  const markPaid = ONLINE_METHODS.has(order.LoaiThanhToan) ? next !== 'Chờ xác nhận' : next === 'Đã giao';
  const results = await db.batch([
    db
      .prepare(
        `UPDATE DonHang SET TrangThai = ?3, GhiChuCapNhat = ?4, CapNhatToken = ?2, MaNV = COALESCE(?6, MaNV)
         WHERE MaDH = ?1 AND TrangThai = ?5`,
      )
      .bind(maDH, token, next, `Admin cập nhật trạng thái sang ${next}`, order.TrangThai, maNV),
    ...followUps(db, maDH, token, now, {
      markPaid: markPaid ? { method: order.LoaiThanhToan, txId: null } : undefined,
      notification: {
        title: 'Cập nhật trạng thái đơn hàng',
        content: `Đơn hàng ${orderCode(maDH)} đã chuyển sang trạng thái ${next}.`,
      },
    }),
  ]);
  if ((results[0].meta.changes ?? 0) === 0)
    throw new HttpError(409, 'Trạng thái đơn hàng vừa thay đổi. Vui lòng tải lại.');
}

/** Sends the order email in the background; failures are kept in EmailOutbox. */
export async function sendOrderEmail(env: Env, maDH: number, title: string, baseUrl: string): Promise<void> {
  const order = await loadOrder(env.DB, maDH);
  if (!order || !order.Email) return;
  const items = await loadItems(env.DB, maDH);
  const data: OrderEmailData = {
    maDH,
    tenKH: order.TenKH,
    trangThai: order.TrangThai,
    loaiThanhToan: order.LoaiThanhToan,
    diaChi: order.DiaChi ?? order.KhachDiaChi,
    ghiChu: order.GhiChu,
    lyDoHuy: order.LyDoHuy,
    maCode: order.MaCode,
    tongTien: order.TongTien,
    hanThanhToan: order.HanThanhToan,
    items: items.map((i) => ({ tenSP: i.TenSP, hinhAnh: i.HinhAnh, soLuong: i.SoLuong, donGia: i.DonGia })),
  };
  const mail = buildOrderEmail(data, title, baseUrl, false);
  await sendEmail(env, { to: order.Email, ...mail });
}
