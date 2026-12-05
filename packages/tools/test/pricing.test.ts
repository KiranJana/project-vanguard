import { expect, test } from 'vitest';
import { nextCost, snapCost } from '../src/pricing';

test('costs snap to 1 g under 100 g and 5 g from 100 g, never under 10 g', () => {
  expect(snapCost(57.4)).toBe(57);
  expect(snapCost(99.4)).toBe(99);
  expect(snapCost(102.4)).toBe(100);
  expect(snapCost(163)).toBe(165);
  expect(snapCost(3)).toBe(10);
});

test('an out-of-band unit always moves at least one step the right way', () => {
  expect(nextCost(55, 55.3, 0.7)).toBe(56); // too strong, rounding would freeze it → +1 g
  expect(nextCost(55, 54.6, 0.7)).toBe(56); // rescale even pulled it down → still +1 g
  expect(nextCost(165, 166, 0.8)).toBe(170);
  expect(nextCost(100, 100.4, 0.2)).toBe(99); // too weak → cheaper, crossing onto the 1 g grid
  expect(nextCost(105, 104, 0.2)).toBe(100);
  expect(nextCost(60, 70, 0.9)).toBe(70); // big moves are kept
});

test('an in-band unit only follows the rescale', () => {
  expect(nextCost(55, 54.6, 0.5)).toBe(55);
  expect(nextCost(55, 53.6, 0.45)).toBe(54);
});
