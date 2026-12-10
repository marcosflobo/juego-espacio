import { expect, test } from './fixtures.ts';

test.use({ baseURL: 'http://localhost:5174' });

// Harness-only spec: needs `npx vite --port 5174` running. Run with `UI_HARNESS=1 npx playwright test tests/e2e/ui-flow.spec.ts`.
test.skip(!process.env.UI_HARNESS, 'UI harness dev server not requested');

test.describe('ui harness flow', () => {
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    test('question and results at ' + viewport.width + 'x' + viewport.height, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.goto('/ui-harness.html');

      await page.getByRole('button', { name: 'EMPEZAR' }).click();
      await page.locator('[data-avatar-id]').first().click();
      await page.getByRole('button', { name: 'Marte' }).click();

      await page.evaluate(() => {
        const harness = (window as unknown as { __uiHarness: { bus: { emit: (type: string, payload: unknown) => void } } }).__uiHarness;
        harness.bus.emit('npc/proximity-enter', { npcId: 'mars-npc-01' });
      });

      await expect(page.locator('[data-testid="ui-conversation"]')).toBeVisible();

      const keyPlan = await page.evaluate(() => {
        const harness = (window as unknown as { __uiHarness: { snapshot: () => { npcs: Record<string, { answerOrder: Array<'a' | 'b' | 'c'> | null }> } } }).__uiHarness;
        const answerOrder = harness.snapshot().npcs['mars-npc-01']?.answerOrder ?? ['a', 'b', 'c'];
        const correctIndex = answerOrder.indexOf('b');
        const wrongIndex = answerOrder.findIndex((id) => id !== 'b');
        return {
          wrongKey: String(wrongIndex + 1),
          correctAnswerId: answerOrder[Math.max(correctIndex, 0)] ?? 'b',
        };
      });

      await page.keyboard.press(keyPlan.wrongKey);
      await page.locator('[data-answer-id="' + keyPlan.correctAnswerId + '"]').click();
      await expect(page.getByRole('button', { name: 'Continuar' })).toBeVisible();

      await page.screenshot({ path: testInfo.outputPath('ui-question-' + viewport.width + 'x' + viewport.height + '.png') });

      await page.getByRole('button', { name: 'Continuar' }).click();
      await page.getByRole('button', { name: 'Terminar partida' }).click();
      await expect(page.getByRole('heading', { name: 'Resultados de la partida' })).toBeVisible();

      await page.screenshot({ path: testInfo.outputPath('ui-results-' + viewport.width + 'x' + viewport.height + '.png') });
      await page.getByRole('button', { name: 'Nueva partida' }).click();
      await expect(page.getByRole('heading', { name: 'Elige tu avatar' })).toBeVisible();
    });
  }
});
