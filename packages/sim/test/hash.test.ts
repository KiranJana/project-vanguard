import { expect, test } from 'vitest';
import { canonicalStringify, fnv1a } from '../src/hash';

test('canonicalStringify ignores key order', () => {
  expect(canonicalStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonicalStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
});
test('canonicalStringify keeps array order', () => {
  expect(canonicalStringify([1, 2])).not.toBe(canonicalStringify([2, 1]));
});
test('fnv1a is an 8-char hex digest that changes with input', () => {
  expect(fnv1a('vanguard')).toMatch(/^[0-9a-f]{8}$/);
  expect(fnv1a('vanguard')).toBe(fnv1a('vanguard'));
  expect(fnv1a('vanguard')).not.toBe(fnv1a('vanguarD'));
});
