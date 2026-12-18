/** Applies the real migrations and the demo seed to the test D1 database (local workerd D1). */
import { applyD1Migrations, env } from 'cloudflare:test';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
const seeded = await env.DB.prepare('SELECT COUNT(*) AS n FROM SanPham').first<{ n: number }>();
if (!seeded?.n) {
  const statements = env.TEST_SEED.split('\n')
    .filter((line: string) => line.startsWith('INSERT'))
    .map((line: string) => env.DB.prepare(line));
  await env.DB.batch(statements);
}
