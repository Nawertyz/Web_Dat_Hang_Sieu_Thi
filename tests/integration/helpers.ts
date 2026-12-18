/** Test helpers: calls the real Worker (Hono app + local D1) through its fetch handler. */
import { env } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';

export const BASE = 'https://lynmart.test';

export async function api<T = any>(
  path: string,
  init: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(init.headers ?? {}) };
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  const res = await exports.default.fetch(
    new Request(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: 'manual',
    }),
  );
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body (redirect, static file) */
  }
  return { status: res.status, body };
}

export async function login(phone: string, password = '123456'): Promise<string> {
  const res = await api('/api/store/auth/login', { method: 'POST', body: { phone, password } });
  if (res.status !== 200) throw new Error(`login ${phone} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

export const one = <T = any>(sql: string, ...params: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...params)
    .first<T>();
export const run = (sql: string, ...params: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...params)
    .run();

export const orderBody = (items: Array<{ productId: number; qty: number }>, extra: Record<string, unknown> = {}) => ({
  phone: '0901111111',
  receiver: 'Nguyễn Văn Long',
  email: 'long@gmail.com',
  city: 'Hà Nội',
  district: 'Cầu Giấy',
  ward: 'Dịch Vọng',
  address: '12 Trần Thái Tông',
  payment: 'Thanh toán khi nhận hàng',
  deliveryLabel: 'Hôm nay 15:00 - 18:00',
  note: '',
  promoCode: '',
  items,
  ...extra,
});
