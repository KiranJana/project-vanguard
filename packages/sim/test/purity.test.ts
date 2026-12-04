import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const eslint = new ESLint();
const lint = async (code: string) =>
  (await eslint.lintText(code, { filePath: 'packages/sim/src/__fixture.ts' }))[0]!.messages.map((m) => m.ruleId);

test('sim may not import three', async () => {
  expect(await lint(`import * as T from 'three'; export const t = T;`)).toContain('no-restricted-imports');
});
test('sim may not use Math.random', async () => {
  expect(await lint(`export const r = Math.random();`)).toContain('no-restricted-properties');
});
test('sim may not use trig', async () => {
  expect(await lint(`export const r = Math.sin(1);`)).toContain('no-restricted-properties');
});
test('sim may not touch document', async () => {
  expect(await lint(`export const d = document.title;`)).toContain('no-restricted-globals');
});
test('sim may not read the clock', async () => {
  expect(await lint(`export const d = Date.now();`)).toContain('no-restricted-globals');
});
test('clean sim code passes', async () => {
  expect(await lint(`export const add = (a: number, b: number) => a + b;`)).toEqual([]);
});
