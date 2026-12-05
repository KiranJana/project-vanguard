import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const banned = (name) => ({ object: 'Math', property: name, message: `Math.${name} is banned in the sim (determinism).` });
const SIM = 'packages/sim/src/**/*.ts';
const NODE_FILES = ['packages/tools/**/*.ts', 'packages/content/**/*.ts', 'scripts/**/*.ts', 'packages/game/electron/**/*.ts', '*.{js,ts}', 'packages/*/*.{js,ts}', 'packages/sim/test/**/*.ts'];

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/dist-electron/**', '**/release/**', 'coverage/**', 'playwright-report/**', 'test-results/**', '.superpowers/**', '.playwright-mcp/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  // Globals per runtime. Flat config merges globals, so the sim gets none by never matching these blocks.
  { files: ['packages/game/src/**/*.{ts,tsx}', 'packages/game/spike/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser } },
  { files: NODE_FILES, ignores: [SIM], languageOptions: { globals: globals.node } },
  { files: ['e2e/**/*.ts', 'packages/game/test/**/*.ts'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    // e2e tests poke at the window.__vanguard debug hook, which is untyped from the test side.
    files: ['e2e/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  // Package boundaries: content → sim ← game / tools. Nothing imports game or tools except themselves.
  {
    files: ['packages/content/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['@vanguard/game', '@vanguard/game/*', '@vanguard/tools', '@vanguard/tools/*'], message: 'Content sits below game and tools.' }] }] },
  },
  {
    files: ['packages/game/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['@vanguard/tools', '@vanguard/tools/*'], message: 'The game may not import the balance tools.' }] }] },
  },
  {
    files: ['packages/tools/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['@vanguard/game', '@vanguard/game/*'], message: 'Tools run headless: no game/view imports.' }] }] },
  },
  {
    // DOMAIN LAYER: pure, deterministic, no platform APIs.
    files: [SIM],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['three', 'three/*'], message: 'The sim may not import three.js.' },
          { group: ['react', 'react*', 'react/*'], message: 'The sim may not import React.' },
          { group: ['zod'], message: 'Validation lives in @vanguard/content.' },
          { group: ['node:*'], message: 'The sim may not use Node built-ins.' },
          { group: ['@vanguard/game', '@vanguard/game/*', '@vanguard/content', '@vanguard/content/*', '@vanguard/tools', '@vanguard/tools/*'], message: 'The sim depends on nothing above it.' },
        ],
      }],
      'no-restricted-globals': ['error',
        ...['window', 'document', 'performance', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'process',
          'crypto', 'globalThis', 'navigator', 'fetch', 'Intl', 'structuredClone']
          .map((name) => ({ name, message: `${name} is banned in the sim (purity/determinism).` })),
      ],
      'no-restricted-properties': ['error',
        ...['random', 'sin', 'cos', 'tan', 'atan2', 'pow', 'exp', 'log',
          'hypot', 'asin', 'acos', 'atan', 'cbrt', 'log2', 'log10', 'log1p', 'expm1', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh']
          .map(banned),
      ],
      'no-restricted-syntax': ['error',
        { selector: "BinaryExpression[operator='**']", message: '** is banned in the sim (determinism): multiply explicitly.' },
        { selector: "AssignmentExpression[operator='**=']", message: '**= is banned in the sim (determinism): multiply explicitly.' },
      ],
    },
  },
);
