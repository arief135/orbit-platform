import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  {
    // The dashboard talks to the untyped UI5 global runtime.
    files: ['web/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    // Adapters depend on /contracts only (CLAUDE.md §6, R-11).
    files: ['src/adapters/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/engine/**', '**/registry/**', '**/sessions/**', '**/router/**', '**/handlers/**'],
              message: 'Adapters may only import from src/contracts.',
            },
          ],
        },
      ],
    },
  },
);
