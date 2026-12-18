import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules', '.wrangler', 'legacy-dotnet', 'wwwroot/lib', 'dist', 'qa'] },
  js.configs.recommended,
  ...tseslint.configs.recommended.map((c) => ({ ...c, files: ['**/*.ts'] })),
  {
    files: ['**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/e2e/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        window: 'readonly',
      },
    },
  },
  {
    files: ['wwwroot/js/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        location: 'readonly',
        fetch: 'readonly',
        console: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        setTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        clearTimeout: 'readonly',
        URLSearchParams: 'readonly',
        CustomEvent: 'readonly',
        crypto: 'readonly',
        Chart: 'readonly',
        Blob: 'readonly',
        URL: 'readonly',
        navigator: 'readonly',
        history: 'readonly',
        HTMLElement: 'readonly',
        Date: 'readonly',
        Intl: 'readonly',
      },
    },
    // Classic scripts share functions through the global scope, so cross-file usage is invisible here.
    rules: { 'no-undef': 'off', 'no-unused-vars': 'off', 'no-empty': 'off' },
  },
);
