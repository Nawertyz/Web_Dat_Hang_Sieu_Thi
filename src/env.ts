/**
 * Bindings and configuration available to the Worker.
 * Secrets (JWT_SECRET, SMTP_PASS, WEBHOOK_SECRET) are set with `wrangler secret put`
 * and are never committed. Local values live in `.dev.vars` (git-ignored).
 */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  WEBHOOK_SECRET?: string;
  /** PBKDF2 iterations for new password hashes; existing hashes keep their own count. */
  PASSWORD_ITERATIONS?: string;
  /** Minutes a QR order waits for payment before it is cancelled and restocked. */
  QR_PAYMENT_TTL_MINUTES?: string;
  VIETQR_BANK_ID?: string;
  DEMO_MODE?: string;
  VIETQR_ACCOUNT_NO?: string;
  VIETQR_ACCOUNT_NAME?: string;
  VIETQR_BANK_NAME?: string;
  MAIL_FROM_NAME?: string;
  MAIL_FROM_EMAIL?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  PUBLIC_BASE_URL?: string;
}

/** Authenticated identity decoded from a verified JWT. */
export interface AuthUser {
  username: string;
  role: 'Admin' | 'NhanVien' | 'KhachHang';
  maKH: number | null;
  maNV: number | null;
}

export type AppBindings = { Bindings: Env; Variables: { user: AuthUser } };
