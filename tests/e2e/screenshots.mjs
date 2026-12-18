#!/usr/bin/env node
/**
 * Captures the main pages at mobile and desktop widths, logged in as customer and admin.
 * Usage: node tests/e2e/screenshots.mjs <baseUrl> <outDir>
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const [base = 'http://127.0.0.1:8787', out = 'docs/screenshots/after'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
});

async function session(phone, password) {
  const r = await fetch(`${base}/api/store/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone, password }),
  });
  return r.json();
}
const customer = await session('0901111111', '123456');
const admin = await session('admin', process.env.ADMIN_PASSWORD ?? '123456');

const pages = [
  ['home', '/index.html', null],
  ['detail', '/detail.html?id=3', null],
  ['login', '/login.html', null],
  ['register', '/register.html', null],
  ['forgot', '/forgot.html', null],
  ['cart', '/cart.html', customer],
  ['checkout', '/checkout.html', customer],
  ['tracking', '/tracking.html', customer],
  ['profile', '/profile.html', customer],
  ['admin-dashboard', '/admin/index.html', admin],
  ['admin-orders', '/admin/orders.html', admin],
  ['admin-customers', '/admin/customers.html', admin],
  ['admin-employees', '/admin/employees.html', admin],
  ['admin-reports', '/admin/reports.html', admin],
];
const consoleErrors = [];
for (const [w, h, tag] of [
  [390, 844, 'mobile'],
  [1440, 900, 'desktop'],
]) {
  for (const [name, path, user] of pages) {
    if (tag === 'mobile' && name.startsWith('admin') && name !== 'admin-orders') continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'vi-VN' });
    if (user) {
      await ctx.addInitScript((u) => {
        localStorage.setItem('lyn_logged_in', '1');
        localStorage.setItem('lyn_current_phone', u.phone);
        localStorage.setItem('lyn_user_profile', JSON.stringify(u));
        localStorage.setItem('lyn_user_role', u.role);
        localStorage.setItem('lyn_auth_token', u.token);
        sessionStorage.setItem('lyn_session_bootstrapped', '1');
      }, user);
    }
    // The sandbox cannot reach public CDNs; serve the same package versions from node_modules.
    await ctx.route(/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/, (route) => {
      const url = new URL(route.request().url());
      const map = [
        [/\/npm\/bootstrap-icons@[^/]+\/(.*)$/, 'node_modules/bootstrap-icons/$1'],
        [/\/npm\/bootstrap@[^/]+\/(.*)$/, 'node_modules/bootstrap/$1'],
        [/\/npm\/chart\.js.*$/, 'node_modules/chart.js/dist/chart.umd.js'],
        [/\/font-awesome\/[^/]+\/(.*)$/, 'node_modules/@fortawesome/fontawesome-free/$1'],
      ];
      for (const [re, target] of map) {
        const m = re.exec(url.pathname);
        if (m) return route.fulfill({ path: target.replace('$1', m[1] ?? '') });
      }
      return route.abort();
    });
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(`${tag} ${name}: ${m.text()}`));
    page.on('pageerror', (e) => consoleErrors.push(`${tag} ${name}: ${e.message}`));
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${tag}-${name}.png`, fullPage: false });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 2) consoleErrors.push(`${tag} ${name}: horizontal overflow ${overflow}px`);
    await ctx.close();
  }
}
await browser.close();
console.log(consoleErrors.length ? consoleErrors.join('\n') : 'no console errors / overflow');
