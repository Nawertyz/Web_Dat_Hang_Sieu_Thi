#!/usr/bin/env node
import { performance } from 'node:perf_hooks';
/** Sequential latency sample of the main endpoints: node scripts/bench.mjs <baseUrl> [n] */
const [base = 'http://127.0.0.1:8787', nArg = '30'] = process.argv.slice(2);
const n = Number(nArg);
const login = await (
  await fetch(`${base}/api/store/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: '0901111111', password: '123456' }),
  })
).json();
const auth = { authorization: `Bearer ${login.token}` };
const cases = [
  ['GET /api/store/products', () => fetch(`${base}/api/store/products`)],
  ['GET /api/store/categories', () => fetch(`${base}/api/store/categories`)],
  [
    'GET /api/store/promotions/available',
    () => fetch(`${base}/api/store/promotions/available?orderAmount=150000`, { headers: auth }),
  ],
  ['GET /api/store/orders/by-phone', () => fetch(`${base}/api/store/orders/by-phone/0901111111`, { headers: auth })],
  [
    'POST /api/store/auth/login (PBKDF2)',
    () =>
      fetch(`${base}/api/store/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone: '0902222222', password: '123456' }),
      }),
  ],
  ['GET / (static)', () => fetch(`${base}/`)],
];
const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
console.log('| Endpoint | n | p50 ms | p95 ms | max ms | errors |\n|---|---:|---:|---:|---:|---:|');
for (const [name, fn] of cases) {
  const t = [];
  let errors = 0;
  for (let i = 0; i < n; i++) {
    const s = performance.now();
    const r = await fn();
    await r.arrayBuffer();
    if (!r.ok) errors++;
    t.push(performance.now() - s);
  }
  t.sort((a, b) => a - b);
  console.log(
    `| ${name} | ${n} | ${pct(t, 50).toFixed(1)} | ${pct(t, 95).toFixed(1)} | ${t.at(-1).toFixed(1)} | ${errors} |`,
  );
}
