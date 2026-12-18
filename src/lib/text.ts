/** Text helpers ported from the legacy StoreController so the API contract stays identical. */

export const ORDER_STATUSES = [
  'Chờ xác nhận',
  'Đã xác nhận',
  'Đang chuẩn bị',
  'Đang giao',
  'Đã giao',
  'Chờ thanh toán QR',
  'Hết hạn thanh toán',
  'Đã hủy',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** The legacy API only removed whitespace; phone numbers are stored exactly as entered. */
export const normalizePhone = (phone: unknown): string => String(phone ?? '').replace(/\s+/g, '');

export const isValidPhone = (phone: string): boolean => /^0\d{9}$/.test(phone);

export const isValidEmail = (email: string): boolean => email.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Category slug identical to the .NET NormalizeSlug (diacritics removed, đ -> d). */
export function normalizeSlug(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function htmlEncode(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const orderCode = (maDH: number): string => `LYN${String(maDH).padStart(6, '0')}`;

const PAYMENT_ALIASES: Record<string, string> = {
  cod: 'COD',
  cash: 'COD',
  'tien mat': 'COD',
  'thanh toán khi nhận hàng': 'COD',
  'thanh toan khi nhan hang': 'COD',
  momo: 'Momo',
  'ví điện tử': 'Momo',
  'vi dien tu': 'Momo',
  vnpay: 'VNPay',
  qr: 'QR',
  'qr ngân hàng': 'QR',
  'qr ngan hang': 'QR',
  'chuyển khoản': 'Chuyển khoản',
  'chuyen khoan': 'Chuyển khoản',
  'chuyển khoản ngân hàng': 'Chuyển khoản',
  'chuyen khoan ngan hang': 'Chuyển khoản',
  bank: 'Chuyển khoản',
  banking: 'Chuyển khoản',
};

/** Unknown payment labels fall back to COD, as in the legacy API. */
export const normalizePaymentMethod = (payment: unknown): string =>
  PAYMENT_ALIASES[
    String(payment ?? '')
      .trim()
      .toLowerCase()
  ] ?? 'COD';

export const DEFAULT_DELIVERY_LABEL = 'Hôm nay 15:00 - 18:00';

/** Delivery slot and customer note share one column: "[DELIVERY]slot[/DELIVERY] note". */
export function buildPersistedOrderNote(note: string, deliveryLabel: string): string {
  const normalizedNote = note.trim();
  const delivery = deliveryLabel.trim() || DEFAULT_DELIVERY_LABEL;
  return normalizedNote ? `[DELIVERY]${delivery}[/DELIVERY] ${normalizedNote}` : `[DELIVERY]${delivery}[/DELIVERY]`;
}

export function extractDeliveryLabel(note: string | null | undefined): string {
  if (!note) return '';
  const lower = note.toLowerCase();
  const start = lower.indexOf('[delivery]');
  if (start < 0) return '';
  const from = start + '[delivery]'.length;
  const end = lower.indexOf('[/delivery]', from);
  return (end >= 0 ? note.slice(from, end) : note.slice(from)).trim();
}

export function extractPlainNote(note: string | null | undefined): string {
  if (!note) return '';
  let result = note;
  const delivery = extractDeliveryLabel(result);
  if (delivery) {
    const marker = `[DELIVERY]${delivery}[/DELIVERY]`;
    const index = result.toLowerCase().indexOf(marker.toLowerCase());
    if (index >= 0) result = result.slice(0, index) + result.slice(index + marker.length);
  }
  return result
    .trim()
    .replace(/^\|+|\|+$/g, '')
    .trim();
}

/** Minimum order amount parsed from a promotion description such as "đơn từ 100.000đ". */
export function extractMinimumOrderAmount(text: string | null | undefined): number {
  if (!text) return 0;
  const match = /(?:từ|tu)\s*([\d.,]+)/i.exec(text);
  if (!match) return 0;
  const digits = match[1].replace(/\D/g, '');
  return digits ? Number.parseInt(digits, 10) : 0;
}

export function statusText(status: string): string {
  switch (status) {
    case 'Chờ xác nhận':
      return 'Đơn hàng đang chờ xác nhận';
    case 'Đã xác nhận':
      return 'Đơn hàng đã được xác nhận';
    case 'Đang chuẩn bị':
      return 'Đơn hàng đang được chuẩn bị';
    case 'Đang giao':
      return 'Đơn hàng đang được giao';
    case 'Đã giao':
      return 'Đơn hàng đã giao thành công';
    case 'Chờ thanh toán QR':
      return 'Đơn hàng đang chờ thanh toán QR';
    case 'Hết hạn thanh toán':
      return 'Đơn hàng đã hết hạn thanh toán';
    case 'Đã hủy':
      return 'Đơn hàng đã bị hủy';
    default:
      return 'Đang xử lý';
  }
}

export function normalizeImagePath(image: string | null | undefined): string {
  if (!image || !image.trim()) return '/images/placeholder.svg';
  if (/^https?:\/\//i.test(image) || image.startsWith('/')) return image;
  return `/images/${image.replace(/^\/+/, '')}`;
}

/** Order code in a bank transfer description: LYN000123, DH123 or a bare number. */
export function parseOrderCode(...values: Array<string | null | undefined>): number {
  for (const raw of values) {
    if (!raw || !raw.trim()) continue;
    const match = /(?:LYN|DH|ORDER)?(\d{1,12})/.exec(raw.toUpperCase());
    if (match) {
      const id = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647) return id;
    }
  }
  return 0;
}
