import { defineConfig, devices } from '@playwright/test'

// Browser flows against the production build with /api mocked per test (no backend, no real server data).
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173' },
  // VITE_PORTAINER_URL is only set here so the deep link can be asserted; the real base comes from the image build.
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, env: { VITE_PORTAINER_URL: 'https://portainer.example.org/#!/1/docker', VITE_HOSTINGER_URL: 'https://panel.example.org/vps' } },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'chromium-phone', use: { ...devices['Pixel 7'] } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'] } },
    { name: 'webkit-phone', use: { ...devices['iPhone 15'] } },
  ],
})