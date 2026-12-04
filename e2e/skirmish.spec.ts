import { expect, test, type Page } from '@playwright/test';

const v = (page: Page, fn: string) => page.evaluate(`window.__vanguard.${fn}`);

test.describe('render', () => {
  test('units appear after the first wave and fight', async ({ page }) => {
    await page.goto('/?debug&autostart=normal&seed=7');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.evaluate(() => { const g = (window as any).__vanguard; for (let i = 0; i < 5; i++) g.dispatch({ type: 'queue', side: 0, unitId: 'levy' }); g.setSpeed(3); });
    await page.waitForFunction(() => (window as any).__vanguard.state().units.length >= 5, null, { timeout: 15000 });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: 'test-results/battle.png' });
    expect(await v(page, 'drawnUnits()')).toBeGreaterThanOrEqual(1);
  });

  test('hidden tab auto-pauses', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => ((window as any).__vanguard?.state?.()?.tick ?? 0) > 10);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const t0 = await v(page, 'state().tick');
    await page.waitForTimeout(800);
    expect(await v(page, 'state().tick')).toBe(t0);
    expect(await v(page, 'paused()')).toBe(true);
  });

  test('HiDPI capped and resize keeps aspect', async ({ browser }) => { // Review Focus #2
    const ctx = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.pixelRatio);
    expect(await v(page, 'pixelRatio()')).toBe(1.5);
    await page.setViewportSize({ width: 800, height: 600 });
    await expect.poll(() => page.evaluate(() => { const c = document.querySelector('canvas')!; return [c.width, c.height]; })).toEqual([1200, 900]);
    expect(await v(page, 'cameraAspect()')).toBeCloseTo(800 / 600, 3);
    await ctx.close();
  });
});
