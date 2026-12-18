/**
 * Money is stored as integer hundredths of a đồng (minor units) so that values imported from
 * SQL Server DECIMAL(x,2) stay exact. The API keeps the original contract and exposes đồng
 * as JSON numbers.
 */
export const toMinor = (dong: number): number => Math.round(dong * 100);
export const fromMinor = (minor: number | null | undefined): number => (minor ?? 0) / 100;

/**
 * Percentage discount rounded to whole đồng with banker's rounding, the behaviour of
 * .NET Math.Round(decimal, 0) used by the legacy API. Integer arithmetic avoids float error.
 */
export function percentDiscountMinor(amountMinor: number, percent: number): number {
  const numerator = amountMinor * percent;
  const quotient = Math.floor(numerator / 10000);
  const twiceRemainder = (numerator - quotient * 10000) * 2;
  const rounded = twiceRemainder > 10000 || (twiceRemainder === 10000 && quotient % 2 !== 0) ? quotient + 1 : quotient;
  return rounded * 100;
}

/** Formats đồng like .NET "N0" in vi-VN emails: 1.234.567đ. */
export function formatVnd(minor: number): string {
  const dong = Math.round(minor / 100);
  return `${dong.toLocaleString('vi-VN')}đ`;
}
