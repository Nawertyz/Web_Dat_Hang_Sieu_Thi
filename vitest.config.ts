import path from 'node:path';
import { readFileSync } from 'node:fs';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, 'migrations')),
          TEST_SEED: readFileSync(path.join(import.meta.dirname, 'seeds/demo_seed.sql'), 'utf8'),
          JWT_SECRET: 'test-secret-test-secret-test-secret-0123456789',
          WEBHOOK_SECRET: 'test-webhook-secret',
          PUBLIC_BASE_URL: 'https://lynmart.test',
          DEMO_MODE: '0', // test real payment behaviour; the public demo sets DEMO_MODE=1
        },
      },
    })),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    setupFiles: ['./tests/setup/apply-migrations.ts'],
    testTimeout: 30_000,
  },
});
