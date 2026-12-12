import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";

const phase = process.argv[2];
if (!["before", "after"].includes(phase)) throw new Error("Specify before or after");
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const results = {};
try {
  for (const planet of ["jupiter", "saturn", "uranus", "neptune"]) {
    results[planet] = {};
    for (const [width, height] of [[1920, 1080], [1366, 768]]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto("http://localhost:4194/?devinput=1");
      await page.waitForFunction(() => window.__game);
      await page.evaluate(async (id) => {
        window.__game.setSeed(3062026);
        await window.__game.quickStart("explorer-1", id);
      }, planet);
      await page.waitForTimeout(5000);
      const stats = await page.evaluate(() => window.__game.frameStats());
      if (width === 1920) await page.screenshot({ path: `docs/evidence/d-023/${planet}-${phase}.png` });
      const framing = [];
      for (let n = 1; n <= 5; n++) {
        const npc = `${planet}-npc-0${n}`;
        framing.push(await page.evaluate((id) => {
          const teleport = window.__game.teleportToNpc(id);
          const report = window.__game.settleCamera();
          window.__game.closeConversation(id);
          return { teleport, report };
        }, npc));
      }
      results[planet][`${width}x${height}`] = { stats, framing, errors };
      await page.close();
    }
    console.log(planet, JSON.stringify(results[planet]));
  }
  await writeFile(`docs/evidence/d-023/${phase}.json`, JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
