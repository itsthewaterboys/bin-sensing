import { defineConfig } from '@playwright/test'
// Set CHROME to use a browser that is already installed.
const launchOptions = { ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.env.FAKE_VIDEO ? [`--use-file-for-fake-video-capture=${process.env.FAKE_VIDEO}`] : [])] }
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 60_000, reporter: 'list',
  use: { baseURL: 'http://localhost:3100', launchOptions, screenshot: 'only-on-failure' },
  webServer: {
    command: 'rm -rf .data/screens-test && npm run -s seed && npm run -s start -- -p 3100', port: 3100, timeout: 120_000, reuseExistingServer: false,
    env: { DEMO: '1', LOCAL_DATABASE: '.data/screens-test' },
  },
})
