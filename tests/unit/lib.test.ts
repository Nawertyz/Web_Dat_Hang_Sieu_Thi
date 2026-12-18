/** Unit tests for money, text, time and crypto helpers (boundary values and legacy parity). */
import { describe, expect, it } from 'vitest';
import { formatVnd, fromMinor, percentDiscountMinor, toMinor } from '../../src/lib/money';
import {
  buildPersistedOrderNote,
  extractDeliveryLabel,
  extractMinimumOrderAmount,
  extractPlainNote,
  isValidPhone,
  normalizePaymentMethod,
  normalizeSlug,
  orderCode,
  parseOrderCode,
} from '../../src/lib/text';
import { formatVnDateTime, toVnOffsetIso, vnDate, vnDayStartIso } from '../../src/lib/time';
import { hashPassword, randomDigits, verifyPassword } from '../../src/lib/crypto';

describe('money', () => {
  it('converts đồng and hundredths exactly', () => {
    expect(toMinor(21700)).toBe(2170000);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(fromMinor(7739000)).toBe(77390);
  });
  it('percent discount uses banker rounding like .NET Math.Round', () => {
    expect(percentDiscountMinor(toMinor(73400), 15)).toBe(toMinor(11010));
    expect(percentDiscountMinor(toMinor(25), 10)).toBe(toMinor(2)); // 2.5 -> 2
    expect(percentDiscountMinor(toMinor(35), 10)).toBe(toMinor(4)); // 3.5 -> 4
    expect(percentDiscountMinor(toMinor(1000), 0)).toBe(0);
    expect(percentDiscountMinor(toMinor(1000), 100)).toBe(toMinor(1000));
  });
  it('formats VND', () => expect(formatVnd(toMinor(1234567))).toBe('1.234.567đ'));
});

describe('text', () => {
  it('slug matches the .NET NormalizeSlug', () => {
    expect(normalizeSlug('Rau - Củ - Trái Cây')).toBe('rau-cu-trai-cay');
    expect(normalizeSlug('Đồ Uống')).toBe('do-uong');
  });
  it('payment aliases fall back to COD', () => {
    expect(normalizePaymentMethod('QR ngân hàng')).toBe('QR');
    expect(normalizePaymentMethod('Thanh toán khi nhận hàng')).toBe('COD');
    expect(normalizePaymentMethod('bitcoin')).toBe('COD');
  });
  it('delivery label round trip', () => {
    const n = buildPersistedOrderNote('Gọi trước | Áp dụng mã GIAM10', 'Ngày mai 08:00 - 11:00');
    expect(extractDeliveryLabel(n)).toBe('Ngày mai 08:00 - 11:00');
    expect(extractPlainNote(n)).toBe('Gọi trước | Áp dụng mã GIAM10');
    expect(extractPlainNote(null)).toBe('');
  });
  it('minimum order and order codes', () => {
    expect(extractMinimumOrderAmount('Áp dụng cho mọi đơn từ 100.000đ')).toBe(100000);
    expect(extractMinimumOrderAmount('Khuyến mãi giữa tháng')).toBe(0);
    expect(orderCode(12)).toBe('LYN000012');
    expect(parseOrderCode('CK LYN000012 cam on')).toBe(12);
    expect(parseOrderCode('', null)).toBe(0);
  });
  it('phone validation boundaries', () => {
    expect(isValidPhone('0901111111')).toBe(true);
    expect(isValidPhone('090111111')).toBe(false);
    expect(isValidPhone('09011111111')).toBe(false);
    expect(isValidPhone('1901111111')).toBe(false);
  });
});

describe('time (Asia/Ho_Chi_Minh)', () => {
  it('formats and buckets by Vietnam date across UTC midnight', () => {
    expect(formatVnDateTime('2026-12-15T17:30:00.000Z')).toBe('16/12/2026 00:30');
    expect(vnDate('2026-12-15T16:59:59.000Z')).toBe('2026-12-15');
    expect(vnDate('2026-12-15T17:00:00.000Z')).toBe('2026-12-16');
    expect(vnDayStartIso('2026-12-16')).toBe('2026-12-15T17:00:00.000Z');
    expect(toVnOffsetIso('2026-12-15T17:30:00.000Z')).toBe('2026-12-16T00:30:00.000+07:00');
  });
});

describe('crypto', () => {
  it('hashes with salt and verifies; flags low iteration hashes for upgrade', async () => {
    const a = await hashPassword('secret1', 10000);
    const b = await hashPassword('secret1', 10000);
    expect(a).not.toBe(b);
    expect(await verifyPassword('secret1', a, 20000)).toEqual({ ok: true, needsRehash: true });
    expect((await verifyPassword('secret2', a)).ok).toBe(false);
    expect((await verifyPassword('x', 'plaintext')).ok).toBe(false);
    expect((await verifyPassword('x', 'pbkdf2-sha256$99999999$AA==$AA==')).ok).toBe(false);
  });
  it('random codes are 6 digits', () => {
    for (let i = 0; i < 50; i++) expect(randomDigits()).toMatch(/^\d{6}$/);
  });
});
