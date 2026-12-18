/** Instants are stored as UTC ISO 8601; display and business dates use Vietnam time (UTC+7, no DST). */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const nowIso = (now: Date = new Date()): string => now.toISOString();

export const addMinutes = (iso: string, minutes: number): string =>
  new Date(Date.parse(iso) + minutes * 60_000).toISOString();

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function vnParts(iso: string) {
  const d = new Date(Date.parse(iso) + VN_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    min: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}

/** dd/MM/yyyy HH:mm in Vietnam time (legacy "CreatedAtText"). */
export function formatVnDateTime(iso: string): string {
  const p = vnParts(iso);
  return `${pad(p.d)}/${pad(p.m)}/${p.y} ${pad(p.h)}:${pad(p.min)}`;
}

/** dd/MM/yyyy HH:mm:ss in Vietnam time. */
export function formatVnDateTimeSeconds(iso: string): string {
  const p = vnParts(iso);
  return `${formatVnDateTime(iso)}:${pad(p.s)}`;
}

/** yyyy-MM-dd business date in Vietnam time. */
export function vnDate(iso: string): string {
  const p = vnParts(iso);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** ISO instant for 00:00 Vietnam time of a yyyy-MM-dd date. */
export function vnDayStartIso(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - VN_OFFSET_MS).toISOString();
}

/**
 * Local Vietnam time with offset, matching the legacy ASP.NET `ToString("o")` contract
 * that the frontend parses with `new Date(...)`.
 */
export function toVnOffsetIso(iso: string): string {
  const p = vnParts(iso);
  const ms = pad(new Date(iso).getUTCMilliseconds(), 3);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.min)}:${pad(p.s)}.${ms}+07:00`;
}

export const isValidDate = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
