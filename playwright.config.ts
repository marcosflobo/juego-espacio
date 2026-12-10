import { defineConfig, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Each worktree must use its own port (E2E_PORT) so parallel agents never test another checkout's build.
const PORT = Number(process.env.E2E_PORT ?? 4173);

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
  // E2E runs against a production build with the debug API enabled (VITE_E2E=1 → window.__game).
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    env: { VITE_E2E: '1' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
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
