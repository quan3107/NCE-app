/**
 * File: eslint.config.js
 * Purpose: Lint frontend TypeScript, TSX, and JavaScript files with a flat ESLint config.
 * Why: Adds the missing frontend quality gate required by PR-02.
 */
import js from '@eslint/js';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';

const tsRecommendedRules = tseslint.configs.recommended.rules ?? {};

export default defineConfig([
  globalIgnores([
    'build',
    '.cache/x07',
    'coverage',
    'node_modules',
    'playwright-report',
    'test-results',
  ]),
  {
    files: ['**/*.ts', '**/*.tsx'],
    ignores: ['build/**', 'node_modules/**'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      ...tsRecommendedRules,
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^ignored' },
      ],
      'no-console': 'off',
    },
  },
  {
    files: ['e2e/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.name="apiClient"]:not(:has(ObjectExpression.arguments:nth-child(2) > Property[key.name="auth"]))',
          message: 'Declare an explicit auth mode in the apiClient options.',
        },
        {
          selector: 'CallExpression[callee.property.name=/^(getItem|setItem)$/][arguments.0.value="currentUser"]:matches([callee.object.name="localStorage"], [callee.object.property.name="localStorage"])',
          message: 'Do not restore the legacy currentUser snapshot in browser tests.',
        },
      ],
    },
  },
  {
    files: ['**/*.js'],
    ignores: ['build/**', 'node_modules/**'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
]);
