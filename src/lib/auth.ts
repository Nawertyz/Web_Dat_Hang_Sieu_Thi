/**
 * Authentication and authorization guards. The legacy API trusted a phone number in the URL;
 * every customer resource is now bound to the identity inside a verified JWT, and lock state is
 * re-read from D1 on each request so that locking an account takes effect immediately.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { AppBindings, AuthUser } from '../env';
import { forbidden, HttpError, unauthorized } from './http';
import { verifyToken } from './jwt';
import { normalizePhone } from './text';

export function bearerToken(request: Request): string {
  const header = request.headers.get('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function readUser(c: Context<AppBindings>): Promise<AuthUser | null> {
  const token = bearerToken(c.req.raw);
  if (!token) return null;
  return verifyToken(token, c.env.JWT_SECRET);
}

export interface LockState {
  isLocked: boolean;
  reason: string;
}

export async function getLockState(db: D1Database, user: Pick<AuthUser, 'maKH' | 'maNV'>): Promise<LockState> {
  if (user.maKH !== null) {
    const row = await db
      .prepare('SELECT IsLocked, Reason FROM AdminCustomerStatus WHERE MaKH = ?')
      .bind(user.maKH)
      .first<{ IsLocked: number; Reason: string | null }>();
    if (row?.IsLocked) return { isLocked: true, reason: row.Reason ?? '' };
  }
  if (user.maNV !== null) {
    const row = await db
      .prepare('SELECT IsLocked FROM AdminEmployeePermission WHERE MaNV = ?')
      .bind(user.maNV)
      .first<{ IsLocked: number }>();
    if (row?.IsLocked) return { isLocked: true, reason: '' };
  }
  return { isLocked: false, reason: '' };
}

export const lockedMessage = (reason: string) =>
  reason ? `Tài khoản đã bị khóa. Lý do: ${reason}` : 'Tài khoản đã bị khóa.';

/** Requires a valid token whose account still exists and is not locked. */
export function requireAuth(roles?: AuthUser['role'][]): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const user = await readUser(c);
    if (!user) throw unauthorized();
    if (roles && !roles.includes(user.role)) throw forbidden();
    const account = await c.env.DB.prepare('SELECT Username FROM TaiKhoan WHERE Username = ?')
      .bind(user.username)
      .first();
    if (!account) throw unauthorized('Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.');
    const lock = await getLockState(c.env.DB, user);
    if (lock.isLocked) throw new HttpError(401, lockedMessage(lock.reason));
    c.set('user', user);
    await next();
  };
}

/**
 * Resolves the customer addressed by a {phone} path segment and checks that it belongs to the
 * caller. Returns the customer id; a mismatch is reported as 403 without revealing whether the
 * phone number exists.
 */
export async function assertOwnPhone(c: Context<AppBindings>, phoneParam: string): Promise<number> {
  const user = c.get('user');
  if (user.role !== 'KhachHang' || user.maKH === null) throw forbidden();
  const row = await c.env.DB.prepare('SELECT SoDienThoai FROM KhachHang WHERE MaKH = ?')
    .bind(user.maKH)
    .first<{ SoDienThoai: string }>();
  if (!row || row.SoDienThoai !== normalizePhone(phoneParam)) throw forbidden();
  return user.maKH;
}

export type Permission =
  'CanManageProducts' | 'CanManageOrders' | 'CanManageCustomers' | 'CanViewReports' | 'CanManageEmployees';

/**
 * Admin has every permission. Employees keep the legacy rule (read-only back office); write
 * operations stay admin-only until the owner approves enabling per-permission writes for staff
 * (see docs/BACKLOG: US-ADM-09, Pending Approval).
 */
export function requireAdminWrite(c: Context<AppBindings>): void {
  if (c.get('user').role !== 'Admin') {
    throw forbidden('Tài khoản nhân viên chỉ được xem và tìm kiếm dữ liệu.');
  }
}

/** Reports and employee management were hidden from staff in the legacy UI; enforce it server-side. */
export function requireAdminOnly(c: Context<AppBindings>): void {
  if (c.get('user').role !== 'Admin') {
    throw forbidden('Mục này chỉ dành cho quản trị viên.');
  }
}
