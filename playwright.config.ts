import { defineConfig } from '@playwright/test'

const baseURL = process.env.STUDIO_URL || 'http://127.0.0.1:4183/'
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 30000,
  expect: { timeout: 6000 },
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    actionTimeout: 6000,
    screenshot: 'only-on-failure',
  },
  webServer: process.env.STUDIO_URL
    ? undefined
    : {
        command: 'npm run preview -- --port 4183 --host 127.0.0.1 --strictPort',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
})
