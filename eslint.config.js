import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

const banned = (name) => ({ object: 'Math', property: name, message: `Math.${name} is banned in the sim (determinism).` });

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/dist-electron/**', '**/release/**', 'coverage/**', 'playwright-report/**', 'test-results/**', '.superpowers/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // e2e tests poke at the window.__vanguard debug hook, which is untyped from the test side.
    files: ['e2e/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    // DOMAIN LAYER: pure, deterministic, no platform APIs.
    files: ['packages/sim/src/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['three', 'three/*'], message: 'The sim may not import three.js.' },
          { group: ['react', 'react*', 'react/*'], message: 'The sim may not import React.' },
          { group: ['zod'], message: 'Validation lives in @vanguard/content.' },
          { group: ['node:*'], message: 'The sim may not use Node built-ins.' },
          { group: ['@vanguard/game', '@vanguard/game/*', '@vanguard/content', '@vanguard/content/*'], message: 'The sim depends on nothing above it.' },
        ],
      }],
      'no-restricted-globals': ['error',
        ...['window', 'document', 'performance', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'process']
          .map((name) => ({ name, message: `${name} is banned in the sim (purity/determinism).` })),
      ],
      'no-restricted-properties': ['error',
        banned('random'), banned('sin'), banned('cos'), banned('tan'), banned('atan2'), banned('pow'), banned('exp'), banned('log'),
      ],
    },
  },
);
