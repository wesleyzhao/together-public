import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './e2e',
  use: { baseURL, serviceWorkers: 'block' },
  webServer: {
    command: 'PORT=4173 npm start',
    // An invalid sentinel makes a regression to loading preset albums fail locally.
    env: { TOGETHER_ALBUM: 'invalid-test-preset' },
    url: baseURL,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
      },
    },
    {
      name: 'iPhone',
      use: {
        ...devices['iPhone 13'],
        launchOptions: { executablePath: process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH },
      },
    },
  ],
})
