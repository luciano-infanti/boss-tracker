import { defineConfig } from '@playwright/test';

// Rodar: npm run test:e2e. A primeira parte (compilar e subir os cenários) está em tests/e2e/support/setup.ts.
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/support/setup.ts',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 30_000,
  reporter: [['list']],
  use: { browserName: 'chromium', viewport: { width: 1280, height: 900 }, trace: 'off', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
});
