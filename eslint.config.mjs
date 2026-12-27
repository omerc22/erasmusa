import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.expo/**',
      '**/next-env.d.ts',
      'deployment-files/**',
      'tests/**/*.cjs',
      'scripts/**/*.cjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Zero tolerance for escape hatches (Security & Strict TypeScript constraints)
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-expect-error': true,
          'ts-nocheck': true,
          'ts-check': false,
        },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-extraneous-class': [
        'error',
        { allowWithDecorator: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      // Log hygiene: zero PII/tokens in console output in production
      'no-console': 'error',

      // Client storage & runtime validation safety rails
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@react-native-async-storage/async-storage',
              message:
                'AsyncStorage is forbidden for tokens, sessions, or PII. Use expo-secure-store exclusively for sensitive client storage.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'TSAsExpression > AwaitExpression > CallExpression[callee.property.name="json"]',
          message:
            'Raw `response.json() as Type` is forbidden. Validate all API responses at runtime with a Zod schema.',
        },
        {
          selector:
            'TSAsExpression > CallExpression[callee.property.name="json"]',
          message:
            'Raw `response.json() as Type` is forbidden. Validate all API responses at runtime with a Zod schema.',
        },
      ],
    },
  },
);
