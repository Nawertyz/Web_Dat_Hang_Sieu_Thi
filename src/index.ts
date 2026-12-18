/**
 * LYN Mart Worker entry point: JSON API under /api/*, static storefront and back office from
 * Workers Static Assets (wwwroot), and a cron trigger that cancels overdue QR orders.
 */
import { Hono } from 'hono';
import type { AppBindings, Env } from './env';
import { HttpError } from './lib/http';
import { admin } from './routes/admin';
import { store } from './routes/store';
import { expireOverdueQrOrders } from './services/orders';

const app = new Hono<AppBindings>();

app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});

app.get('/api/health', async (c) => {
  const row = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM SanPham').first<{ n: number }>();
  return c.json({ status: 'ok', database: 'd1', products: row?.n ?? 0 });
});
app.route('/api/store', store);
app.route('/api/admin', admin);
app.all('/api/*', (c) => c.json({ message: 'Không tìm thấy API.' }, 404));

// Everything else is a static file; "/" serves index.html like UseDefaultFiles in ASP.NET.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((error, c) => {
  if (error instanceof HttpError) return c.json({ message: error.message }, error.status as 400);
  console.error('unhandled error', error instanceof Error ? error.stack : String(error));
  return c.json({ message: 'Hệ thống đang bận, vui lòng thử lại sau.' }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(expireOverdueQrOrders(env).then((n) => console.log(`expired QR orders: ${n}`)));
  },
} satisfies ExportedHandler<Env>;

export { app };
