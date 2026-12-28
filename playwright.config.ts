import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

for (const envFile of ['.env', '.env.local']) {
  try {
    process.loadEnvFile(path.resolve(__dirname, envFile));
  } catch {
    // Missing env file is fine; shell/CI env vars take precedence.
  }
}

const venvPython = path.resolve(__dirname, '.venv/bin/python');
const pythonBin = fs.existsSync(venvPython) ? venvPython : 'python3';
const apiOnly = process.env.PW_API_ONLY === '1';
const BACKEND_PORT = process.env.PW_BACKEND_PORT || '8001';
const FRONTEND_PORT = process.env.PW_FRONTEND_PORT || '3001';
const backendUrl = `http://127.0.0.1:${BACKEND_PORT}`;
const frontendUrl = `http://localhost:${FRONTEND_PORT}`;

const webServer: NonNullable<Parameters<typeof defineConfig>[0]['webServer']> = [
  {
    command: `${pythonBin} -m uvicorn backend.app.main:app --host 127.0.0.1 --port ${BACKEND_PORT}`,
    url: `${backendUrl}/api/health`,
    env: { ...process.env, GOOGLE_API_KEY: '', GEMINI_API_KEY: '' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
];

if (!apiOnly) {
  webServer.push({
    command: process.env.CI
      ? `npx next start -p ${FRONTEND_PORT}`
      : `npx next dev -p ${FRONTEND_PORT}`,
    cwd: path.resolve(__dirname, 'frontend'),
    url: `${frontendUrl}/login`,
    env: {
      ...process.env,
      BACKEND_URL: backendUrl,
      NEXT_PUBLIC_APP_URL: frontendUrl,
    },
    reuseExistingServer: false,
    timeout: 120_000,
  });
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['html', { open: 'never' }]],
  use: {
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'api',
      testMatch: /\/(api|acceptance)\.spec\.ts/,
      use: { baseURL: backendUrl },
    },
    {
      name: 'setup',
      testMatch: /\/auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: frontendUrl },
    },
    {
      name: 'chromium-unauth',
      testMatch: /\/auth\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: frontendUrl },
    },
    {
      name: 'chromium',
      testMatch: /\/(workstation|lessons)\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: frontendUrl,
        storageState: 'playwright/.auth/user.json',
      },
    },
  ],
  webServer,
});
