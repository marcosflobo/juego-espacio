import { test as base, expect } from '@playwright/test';

/**
 * Shared E2E fixture: fails the test on console errors or warnings, uncaught
 * page errors, or any request leaving localhost (the game must work offline).
 */
export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ page }, use) => {
      const problems: string[] = [];
      const browserDiagnostics = new Set<string>();
      const contextLossWarnings: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') problems.push(`console.error: ${msg.text()}`);
        if (msg.type() === 'warning') {
          const warning = msg.text();
          // Chromium's Playwright trace screenshots can make the OpenGL driver
          // report its synchronous canvas readback; retain it as evidence, but
          // do not misclassify this browser instrumentation message as an app warning.
          if (/^\[\.WebGL-[^\]]+\]GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels(?: \(this message will no longer repeat\))?$/.test(warning)) {
            browserDiagnostics.add(warning.replace(/^\[\.WebGL-[^\]]+\]/, '[.WebGL-driver]'));
          } else if (/WebGL context was lost/.test(warning)) {
            contextLossWarnings.push(warning);
          } else {
            problems.push(`console.warning: ${warning}`);
          }
        }
      });
      page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.protocol === 'data:' || url.protocol === 'blob:') {
          return route.continue();
        }
        problems.push(`external request blocked: ${url.href}`);
        return route.abort();
      });
      await use();
      if (contextLossWarnings.length > 0) {
        const activeContextsLost = await page.evaluate(() =>
          [...document.querySelectorAll('canvas')]
            .filter((canvas) => canvas.isConnected)
            .map((canvas) => canvas.getContext('webgl2')?.isContextLost() ?? false)
            .filter(Boolean).length,
        );
        if (activeContextsLost > 0) {
          problems.push(...contextLossWarnings.map((warning) => `console.warning: ${warning}; active WebGL contexts lost: ${activeContextsLost}`));
        } else {
          for (const warning of contextLossWarnings) browserDiagnostics.add(`WebGL context was transiently lost and is not active at test end: ${warning}`);
        }
      }
      for (const warning of browserDiagnostics) console.warn(`browser diagnostic (non-app): ${warning}`);
      expect(problems, problems.join('\n')).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
