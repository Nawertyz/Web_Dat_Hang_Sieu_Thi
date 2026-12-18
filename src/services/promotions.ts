/**
 * Promotion eligibility, ported from StoreController.BuildPromotionOptionsAsync/ResolvePromotionAsync.
 * Business rules (docs/SRS.md BR-PRM-01..05):
 *  - active = TrangThai 'Hoạt động' and now within [NgayBatDau, NgayKetThuc];
 *  - minimum order parsed from the description ("đơn từ 100.000đ");
 *  - loyalty codes (description mentions "khách hàng thân thiết" or code GIAM20) need
 *    at least 15,000,000đ of paid orders;
 *  - discount = round(subtotal × percent / 100) with banker's rounding;
 *  - the best eligible code is the one with the largest discount.
 */
import { fromMinor, percentDiscountMinor, toMinor } from '../lib/money';
import { extractMinimumOrderAmount } from '../lib/text';
import { nowIso } from '../lib/time';

export const VIP_THRESHOLD_MINOR = toMinor(15_000_000);

interface PromotionRow {
  MaKM: number;
  TenKM: string;
  MaCode: string;
  PhanTramGiam: number;
  SoLuong: number | null;
  MoTa: string | null;
}

export interface PromotionOption {
  promotionId: number;
  code: string;
  name: string;
  description: string;
  percent: number;
  discountAmount: number;
  minOrderAmount: number;
  remainingQuantity: number;
  eligible: boolean;
  isBest: boolean;
  message: string;
  discountMinor: number;
}

export interface PromotionResolution {
  valid: boolean;
  code: string;
  message: string;
  discountAmount: number;
  promotionId: number | null;
  name: string;
  percent: number;
  autoApplied: boolean;
  discountMinor: number;
}

/** Sum of order totals that have a confirmed payment; each order counts once. */
export async function paidTotalMinor(db: D1Database, maKH: number | null): Promise<number> {
  if (maKH === null) return 0;
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(dh.TongTien), 0) AS total FROM DonHang dh
       WHERE dh.MaKH = ? AND EXISTS (SELECT 1 FROM ThanhToan tt WHERE tt.MaDH = dh.MaDH AND tt.TrangThai = 'Đã thanh toán')`,
    )
    .bind(maKH)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export async function buildPromotionOptions(
  db: D1Database,
  orderAmountMinor: number,
  maKH: number | null,
  now = nowIso(),
): Promise<PromotionOption[]> {
  const paid = await paidTotalMinor(db, maKH);
  const { results } = await db
    .prepare(
      `SELECT MaKM, TenKM, MaCode, PhanTramGiam, SoLuong, MoTa FROM KhuyenMai
       WHERE TrangThai = 'Hoạt động' AND NgayBatDau <= ? AND NgayKetThuc >= ?
       ORDER BY PhanTramGiam DESC, MaKM`,
    )
    .bind(now, now)
    .all<PromotionRow>();

  const options = results
    .map((p): PromotionOption => {
      const minOrderMinor = toMinor(extractMinimumOrderAmount(p.MoTa));
      const hasStock = p.SoLuong === null || p.SoLuong > 0;
      const requiresVip =
        (p.MoTa ?? '').toLowerCase().includes('khách hàng thân thiết') || p.MaCode.trim().toUpperCase() === 'GIAM20';
      const meetsVip = !requiresVip || paid >= VIP_THRESHOLD_MINOR;
      const meetsAmount = orderAmountMinor >= minOrderMinor && meetsVip;
      const discountMinor = meetsAmount ? percentDiscountMinor(orderAmountMinor, p.PhanTramGiam) : 0;
      let message = p.MoTa ?? '';
      if (!hasStock) message = 'Mã đã hết lượt sử dụng.';
      else if (!meetsAmount) {
        message =
          requiresVip && paid < VIP_THRESHOLD_MINOR
            ? 'Chỉ áp dụng cho khách hàng có tổng mua thành công từ 15.000.000đ'
            : `Chỉ áp dụng cho đơn từ ${fromMinor(minOrderMinor).toLocaleString('vi-VN')}đ`;
      } else if (!message) {
        message = `Đủ điều kiện áp dụng. Giảm ${fromMinor(discountMinor).toLocaleString('vi-VN')}đ`;
      }
      return {
        promotionId: p.MaKM,
        code: p.MaCode.trim().toUpperCase(),
        name: p.TenKM,
        description: p.MoTa ?? `Giảm ${p.PhanTramGiam}% cho đơn đủ điều kiện`,
        percent: p.PhanTramGiam,
        discountAmount: fromMinor(discountMinor),
        minOrderAmount: fromMinor(minOrderMinor),
        remainingQuantity: p.SoLuong ?? 9999,
        eligible: hasStock && meetsAmount,
        isBest: false,
        message,
        discountMinor,
      };
    })
    .filter((o) => o.code);

  const best = options
    .filter((o) => o.eligible && o.discountMinor > 0)
    .sort((a, b) => b.discountMinor - a.discountMinor || b.percent - a.percent || a.code.localeCompare(b.code))[0];
  for (const o of options) o.isBest = best !== undefined && o.code === best.code;
  return options;
}

const invalid = (message: string, extra: Partial<PromotionResolution> = {}): PromotionResolution => ({
  valid: false,
  code: '',
  message,
  discountAmount: 0,
  promotionId: null,
  name: '',
  percent: 0,
  autoApplied: false,
  discountMinor: 0,
  ...extra,
});

export async function resolvePromotion(
  db: D1Database,
  code: string,
  orderAmountMinor: number,
  autoApplyBest: boolean,
  maKH: number | null,
): Promise<PromotionResolution> {
  const options = await buildPromotionOptions(db, orderAmountMinor, maKH);
  if (!options.length) return invalid('Hiện chưa có mã khuyến mãi khả dụng.');
  const normalized = code.trim().toUpperCase();
  let matched: PromotionOption | undefined;
  if (normalized) {
    matched = options.find((o) => o.code === normalized);
    if (!matched) return invalid('Mã khuyến mãi không hợp lệ.', { code: normalized });
    if (!matched.eligible || matched.discountMinor <= 0) {
      return invalid(matched.message, {
        code: matched.code,
        promotionId: matched.promotionId,
        name: matched.name,
        percent: matched.percent,
      });
    }
  } else if (autoApplyBest) {
    matched = options.find((o) => o.isBest && o.eligible && o.discountMinor > 0);
    if (!matched) return invalid('Đơn hàng chưa có mã khuyến mãi phù hợp.');
  } else {
    return invalid('Chưa nhập mã khuyến mãi.');
  }
  return {
    valid: true,
    code: matched.code,
    promotionId: matched.promotionId,
    name: matched.name,
    percent: matched.percent,
    discountAmount: matched.discountAmount,
    discountMinor: matched.discountMinor,
    message: matched.isBest && !normalized ? `Đã tự áp dụng mã tốt nhất: ${matched.code}.` : matched.message,
    autoApplied: !normalized,
  };
}

/** Public JSON shape (legacy PromotionAvailableDto) without internal fields. */
export function toPublicOption(option: PromotionOption): Omit<PromotionOption, 'discountMinor'> {
  const rest: Partial<PromotionOption> = { ...option };
  delete rest.discountMinor;
  return rest as Omit<PromotionOption, 'discountMinor'>;
}
export function toPublicResolution(resolution: PromotionResolution): Omit<PromotionResolution, 'discountMinor'> {
  const rest: Partial<PromotionResolution> = { ...resolution };
  delete rest.discountMinor;
  return rest as Omit<PromotionResolution, 'discountMinor'>;
}
