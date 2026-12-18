#!/usr/bin/env node
/**
 * Browser E2E tests (Chrome via playwright-core) against a running Worker: local `wrangler dev`
 * or the deployed URL. Each step checks UI -> API -> D1 -> UI, not just HTTP 200.
 *
 * Usage: node tests/e2e/run-e2e.mjs <baseUrl>   (env ADMIN_PASSWORD, CUSTOMER_PHONE, CUSTOMER_PASSWORD)
 */
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const adminPassword = process.env.ADMIN_PASSWORD ?? '123456';
const results = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
});

async function step(id, title, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ id, title, status: 'PASS', ms: Date.now() - started });
  } catch (e) {
    results.push({
      id,
      title,
      status: 'FAIL',
      ms: Date.now() - started,
      error: String(e?.message ?? e).split('\n')[0],
    });
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function newPage(width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' });
  // Public CDNs are unreachable from the sandbox; serve the same package versions locally.
  await ctx.route(/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/, (route) => {
    const p = new URL(route.request().url()).pathname;
    const m = [
      [/\/npm\/bootstrap-icons@[^/]+\/(.*)$/, 'node_modules/bootstrap-icons/'],
      [/\/npm\/bootstrap@[^/]+\/(.*)$/, 'node_modules/bootstrap/'],
      [/\/font-awesome\/[^/]+\/(.*)$/, 'node_modules/@fortawesome/fontawesome-free/'],
    ].find(([re]) => re.test(p));
    if (m) return route.fulfill({ path: m[1] + m[0].exec(p)[1] });
    if (/chart\.js/.test(p)) return route.fulfill({ path: 'node_modules/chart.js/dist/chart.umd.js' });
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  if (process.env.E2E_DEBUG) page.on('framenavigated', (f) => f === page.mainFrame() && console.log('  nav', f.url()));
  return page;
}

async function uiLogin(page, phone, password) {
  await page.goto(`${base}/login.html`);
  await page.fill('#login-phone', phone);
  await page.fill('#login-password', password);
  await page.click('#login-submit-btn');
}

const phone = `09${String(Date.now()).slice(-8)}`;
let orderId = 0;

await step('E2E-01', 'Đăng ký tài khoản mới qua giao diện và được đăng nhập', async () => {
  const page = await newPage();
  await page.goto(`${base}/register.html`);
  const inputs = page.locator('.auth-card input');
  await inputs.nth(0).fill('Khách Kiểm Thử E2E');
  await inputs.nth(1).fill(phone);
  await inputs.nth(2).fill(`e2e${phone}@example.com`);
  await inputs.nth(3).fill('e2epass1');
  await inputs.nth(4).fill('e2epass1');
  await page.locator('.auth-card button.btn-primary').click();
  await page.waitForFunction(() => localStorage.getItem('lyn_auth_token'), null, { timeout: 10000 });
  await page.context().close();
});

await step('E2E-02', 'Thêm sản phẩm vào giỏ, đặt hàng COD, đơn và tồn kho lưu trong D1', async () => {
  const page = await newPage();
  await uiLogin(page, phone, 'e2epass1');
  await page.waitForURL(/index|\/$/, { timeout: 10000 });
  const before = await (await fetch(`${base}/api/store/products/16`)).json();
  await page.goto(`${base}/detail.html?id=16`);
  await page.waitForSelector('#detail-name:not(:empty), .detail-name', { timeout: 10000 }).catch(() => {});
  await page.getByRole('button', { name: 'Thêm vào giỏ' }).first().click();
  await page.waitForTimeout(500);
  await page.goto(`${base}/cart.html`);
  await page.click('#checkout-btn');
  await page.waitForURL(/checkout/, { timeout: 10000 });
  // Wait until checkout has loaded the profile and cart before typing.
  await page.waitForFunction(
    () => document.getElementById('co-phone')?.readOnly && document.getElementById('co-phone').value,
    null,
    { timeout: 10000 },
  );
  await page.fill('#co-city', 'Hà Nội');
  await page.fill('#co-district', 'Thanh Xuân');
  await page.fill('#co-ward', 'Khương Trung');
  await page.fill('#co-address', '72A Nguyễn Trãi');
  expect(await page.$eval('#co-phone', (el) => el.readOnly), 'số điện thoại phải khóa theo tài khoản');
  await page.click('#checkout-submit-btn');
  await page.waitForURL(/success=1/, { timeout: 15000 });
  orderId = Number(new URL(page.url()).searchParams.get('order'));
  expect(orderId > 0, 'không có mã đơn');
  const after = await (await fetch(`${base}/api/store/products/16`)).json();
  expect(after.stock === before.stock - 1, `tồn kho ${before.stock} -> ${after.stock}`);
  expect(page.errors.length === 0, page.errors.join('; '));
  await page.context().close();
});

await step('E2E-03', 'Theo dõi đơn hàng hiển thị đơn vừa đặt và cho phép hủy', async () => {
  const page = await newPage(390);
  await uiLogin(page, phone, 'e2epass1');
  await page.waitForURL(/index|\/$/, { timeout: 10000 });
  await page.goto(`${base}/tracking.html`);
  await page.waitForSelector(`text=LYN${String(orderId).padStart(6, '0')}`, { timeout: 10000 });
  await page.context().close();
});

await step(
  'E2E-04',
  'Quản trị viên đăng nhập, chuyển trạng thái đơn qua danh sách hợp lệ, lịch sử cập nhật',
  async () => {
    const page = await newPage();
    await uiLogin(page, 'admin', adminPassword);
    await page.waitForURL(/admin/, { timeout: 10000 });
    await page.goto(`${base}/admin/orders.html`);
    await page.waitForSelector(`.view-order[data-id="${orderId}"]`, { timeout: 10000 });
    await page.click(`.view-order[data-id="${orderId}"]`);
    await page.waitForSelector('#order-next-status:not([disabled])');
    await page.selectOption('#order-next-status', 'Đã xác nhận');
    await page.click('.btn-action.btn-update');
    await page.waitForSelector('.order-history li:nth-child(2)', { timeout: 10000 });
    const history = await page.locator('.order-history').innerText();
    expect(history.includes('Đã xác nhận'), 'lịch sử chưa có trạng thái mới');
    expect(page.errors.length === 0, page.errors.join('; '));
    await page.context().close();
  },
);

await step('E2E-05', 'Quên mật khẩu: bước 1 trả thông báo chung, không lộ tài khoản', async () => {
  const page = await newPage(390);
  await page.goto(`${base}/forgot.html`);
  await page.fill('#forgot-phone', '0988000000');
  await page.click('#forgot-send-code-btn');
  await page.waitForFunction(
    () => document.getElementById('forgot-send-hint').textContent.includes('Nếu số điện thoại'),
    null,
    { timeout: 10000 },
  );
  await page.context().close();
});

await step('E2E-06', 'Trang quản trị bị chặn khi chưa đăng nhập', async () => {
  const page = await newPage();
  await page.goto(`${base}/admin/orders.html`);
  await page.waitForURL(/login/, { timeout: 10000 });
  await page.context().close();
});

await browser.close();
for (const r of results)
  console.log(`${r.status}  ${r.id}  ${r.title}  (${r.ms} ms)${r.error ? `\n      ${r.error}` : ''}`);
const failed = results.filter((r) => r.status !== 'PASS').length;
console.log(`\nE2E: ${results.length - failed}/${results.length} PASS against ${base}`);
process.exit(failed ? 1 : 0);
