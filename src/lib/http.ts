/** Error carrying an HTTP status and a user-facing Vietnamese message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const unauthorized = (message = 'Vui lòng đăng nhập lại.') => new HttpError(401, message);
export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này.') => new HttpError(403, message);
export const notFound = (message = 'Không tìm thấy dữ liệu.') => new HttpError(404, message);

/** Reads a JSON body, returning an empty object for an empty body and 400 for malformed JSON. */
export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  const text = await request.text();
  if (!text.trim()) return {} as T;
  if (text.length > 64 * 1024) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.');
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== 'object') throw new Error('not an object');
    return value as T;
  } catch {
    throw badRequest('Dữ liệu gửi lên không đúng định dạng JSON.');
  }
}

export function str(value: unknown, maxLength = 500): string {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, maxLength);
}

export function int(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isSafeInteger(n) ? n : Number.NaN;
}

export function bool(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1';
}
