import { expect, test } from '@playwright/test';

for (const n of [500, 1000]) {
  test(`crowd ${n} @ ≥58 fps on real GPU`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/spike/crowd.html?n=${n}`);
    await page.waitForFunction(() => (window as any).__spike?.result, null, { timeout: 90_000 });
    const r = await page.evaluate(() => (window as any).__spike.result);
    console.log(`crowd ${n}:`, JSON.stringify(r));
    await page.screenshot({ path: `test-results/crowd-${n}.png` });
    expect(r.renderer).not.toMatch(/SwiftShader|llvmpipe|Software/i);
    if (n === 500) expect(r.avgFps).toBeGreaterThanOrEqual(58); // 1000 is informational
  });
}
