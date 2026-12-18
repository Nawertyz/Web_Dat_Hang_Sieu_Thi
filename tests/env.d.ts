/** Bindings visible to tests through `env` from cloudflare:test. */
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    ASSETS: Fetcher;
    JWT_SECRET: string;
    WEBHOOK_SECRET?: string;
    PUBLIC_BASE_URL?: string;
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
    TEST_SEED: string;
  }
  interface GlobalProps {
    mainModule: typeof import('../src/index');
  }
}
