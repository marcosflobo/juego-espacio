import { defineConfig, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4173;

// Workaround: on macOS 27 Playwright's Firefox cannot access ~/Library/Application Support
// and exits with "Could not find profile folder". An isolated fake home fixes the launch.
const firefoxHome = join(tmpdir(), 'pw-firefox-home');
mkdirSync(firefoxHome, { recursive: true });

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    viewport: { width: 1920, height: 1080 },
  },
  // E2E runs against the production build, which is what players get.
  webServer: {
    command: 'npm run build && npm run preview',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1920, height: 1080 },
        launchOptions: {
          env: { ...process.env, CFFIXED_USER_HOME: firefoxHome },
          firefoxUserPrefs: { 'webgl.force-enabled': true },
        },
      },
    },
  ],
});
