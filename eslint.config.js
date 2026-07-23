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
