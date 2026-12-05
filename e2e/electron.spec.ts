import { _electron as electron, expect, test } from '@playwright/test';
import { execSync } from 'node:child_process';

// Review Focus #4: the built app loads dist/index.html over file:// — absolute asset paths would leave a black screen.
test.beforeAll(() => {
  execSync('npm run build -w @vanguard/game', { stdio: 'inherit' });
});

test('built electron app shows the canvas from file://', async () => {
  const app = await electron.launch({ args: ['packages/game'], env: { ...process.env, VITE_DEV_SERVER_URL: '' } });
  const win = await app.firstWindow();
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push(e.message));
  expect(win.url()).toMatch(/^file:/);
  await expect(win.locator('canvas')).toBeVisible();
  // The renderer resizes the canvas from its 300x150 default only if the JS bundle actually loaded.
  await expect.poll(() => win.evaluate(() => document.querySelector('canvas')!.width)).toBeGreaterThan(300);
  // Booted for real: the loading screen is gone (models loaded) and the menu is up.
  await expect(win.locator('#boot')).toHaveCount(0, { timeout: 30_000 });
  await expect(win.getByRole('heading', { name: 'VANGUARD' })).toBeVisible();
  const size = await win.evaluate(() => [window.innerWidth, window.innerHeight]);
  expect(size[0]).toBeGreaterThan(800);
  await win.screenshot({ path: 'test-results/electron.png' });
  await app.close();
  expect(errors).toEqual([]);
});
