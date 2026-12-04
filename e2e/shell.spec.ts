import { expect, test } from '@playwright/test';

test('scene renders on real GPU', async ({ page }) => {
  await page.goto('/?debug');
  await expect(page.locator('canvas')).toBeVisible();
  const r = await page.evaluate(() => (window as any).__vanguard.rendererInfo());
  expect(r).not.toMatch(/SwiftShader|llvmpipe|Software/i);
  await page.screenshot({ path: 'test-results/shell.png' });
});
