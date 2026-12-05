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

test.describe('ui', () => {
  const tick = (page: Page) => v(page, 'state().tick') as Promise<number>;

  test('menu → skirmish → hotkey queues a levy and spends its cost', async ({ page }) => {
    await page.goto('/?debug');
    await expect(page.getByText('VANGUARD')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'test-results/menu.png' });
    await page.getByRole('button', { name: /^Normal/ }).click();
    await page.waitForFunction(() => !!(window as any).__vanguard.state());
    const g0 = (await v(page, 'state().players[0].gold')) as number;
    const cost = (await v(page, 'game.content.units.levy.cost')) as number;
    await page.keyboard.press('Digit1');
    await expect.poll(() => v(page, 'state().players[0].gold')).toBe(g0 - cost);
    await expect(page.getByTestId('card-levy')).toContainText('1');
    await page.keyboard.press('Shift+Digit1');
    await expect.poll(() => v(page, 'state().players[0].gold')).toBe(g0);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Digit1');
    await page.keyboard.press('Digit2');
    await page.evaluate(() => (window as any).__vanguard.setSpeed(3));
    await page.waitForFunction(() => (window as any).__vanguard.state().units.length >= 8, null, { timeout: 20000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'test-results/hud.png' });
  });

  test('space pauses the wave timer', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => ((window as any).__vanguard?.state?.()?.tick ?? 0) > 5);
    await page.keyboard.press('Space');
    const t0 = await tick(page);
    await page.waitForTimeout(1000);
    expect(await tick(page)).toBe(t0);
    await expect(page.getByText('PAUSED')).toBeVisible();
    await page.keyboard.press('Space');
    await expect.poll(() => tick(page)).toBeGreaterThan(t0);
  });

  test('escape opens the pause menu; surrender shows defeat', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Surrender' }).click();
    await expect(page.getByText('Defeat')).toBeVisible();
  });

  test('defeat screen and rematch', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.evaluate(() => (window as any).__vanguard.forceBaseHp(0, 0));
    await expect(page.getByText('Defeat')).toBeVisible();
    await page.screenshot({ path: 'test-results/defeat.png' });
    await page.getByRole('button', { name: 'Rematch' }).click();
    await expect(page.getByTestId('gold')).toBeVisible();
    expect(await tick(page)).toBeLessThan(60);
  });

  test('10 rematches do not leak GPU memory', async ({ page }) => { // Review Focus #5
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.waitForTimeout(300);
    const first = ((await v(page, 'memory()')) as { geometries: number }).geometries;
    for (let i = 0; i < 10; i++) {
      await page.evaluate(() => (window as any).__vanguard.forceBaseHp(1, 0));
      await expect(page.getByText('Victory')).toBeVisible();
      await page.getByRole('button', { name: 'Rematch' }).click();
      await expect(page.getByText('Victory')).toHaveCount(0);
    }
    await page.waitForTimeout(300);
    expect(((await v(page, 'memory()')) as { geometries: number }).geometries).toBeLessThanOrEqual(first + 2);
  });

  test('recruiting while paused takes effect immediately', async ({ page }) => { // review: Important 2
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => ((window as any).__vanguard?.state?.()?.tick ?? 0) > 3);
    await page.keyboard.press('Space');
    const t0 = await tick(page);
    const g0 = (await v(page, 'state().players[0].gold')) as number;
    await page.keyboard.press('Digit1');
    await expect.poll(() => v(page, 'state().players[0].gold')).toBe(g0 - ((await v(page, 'game.content.units.levy.cost')) as number));
    await expect(page.getByTestId('card-levy')).toContainText('1');
    expect(await tick(page)).toBe(t0);
  });

  test('Esc twice keeps a Space-pause paused', async ({ page }) => { // review: Minor 5
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
    expect(await v(page, 'paused()')).toBe(true);
  });

  test('main menu after a match brings the attract battle back', async ({ page }) => { // review: Minor 4
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.evaluate(() => (window as any).__vanguard.forceBaseHp(1, 0));
    await page.getByRole('button', { name: 'Main menu' }).click();
    await expect(page.getByText('VANGUARD')).toBeVisible();
    expect(await v(page, 'game.demo')).toBe(true);
  });

  test('time limit ending is explained and the clock shows', async ({ page }) => { // review: Minor 3
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await expect(page.getByTestId('clock')).toContainText('20:00');
    await page.evaluate(() => { const g = (window as any).__vanguard.game; g.battle.state.tick = g.content.rules.timeLimitTicks - 3; });
    await expect(page.getByText(/Time ran out/)).toBeVisible();
  });

  test('Q/W/E set the army stance; buttons light up and dispatch too', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    await page.keyboard.press('KeyW');
    await expect.poll(() => v(page, 'state().players[0].stance')).toBe('hold');
    await expect(page.getByTestId('stance-hold')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('stance-fallback').click();
    await expect.poll(() => v(page, 'state().players[0].stance')).toBe('fallback');
    await page.keyboard.press('KeyQ');
    await expect.poll(() => v(page, 'state().players[0].stance')).toBe('advance');
  });

  test('clicking the minimap moves the camera there', async ({ page }) => {
    await page.goto('/?debug&autostart=normal');
    await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
    const box = (await page.getByTestId('minimap').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2);
    await expect.poll(async () => ((await v(page, 'camera()')) as { x: number }).x).toBeGreaterThan(10);
    expect(((await v(page, 'camera()')) as { following: boolean }).following).toBe(false);
  });
});

test('200 KayKit units in battle at 1080p hold ≥ 58 fps', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?debug&autostart=normal&seed=5');
  await page.waitForFunction(() => !!(window as any).__vanguard?.state?.());
  await page.evaluate(() => {
    const g = (window as any).__vanguard;
    const st = g.game.battle.state;
    g.game.battle.paused = true; // paused, commands apply at once (running, they'd queue behind the AI's own buys)
    for (const side of [0, 1]) {
      st.players[side].gold = 1e6;
      for (let i = 0; i < 110; i++) g.dispatch({ type: 'queue', side, unitId: i % 3 ? 'levy' : 'bowman' });
    }
    g.game.battle.paused = false;
    g.setSpeed(3);
  });
  await page.waitForFunction(() => (window as any).__vanguard.state().units.length >= 200, null, { timeout: 30_000 });
  await page.evaluate(() => (window as any).__vanguard.setSpeed(1));
  await page.keyboard.press('Home');
  const fps = await page.evaluate(() => new Promise<number>((done) => {
    let frames = 0; const t0 = performance.now();
    const f = () => { frames++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else done((frames * 1000) / (performance.now() - t0)); };
    requestAnimationFrame(f);
  }));
  const drawn = (await v(page, 'drawnUnits()')) as number;
  console.log(`battle 1080p: ${fps.toFixed(1)} fps, ${drawn} units drawn`);
  await page.screenshot({ path: 'test-results/battle-200.png' });
  expect(drawn).toBeGreaterThanOrEqual(150);
  expect(fps).toBeGreaterThanOrEqual(58);
});
