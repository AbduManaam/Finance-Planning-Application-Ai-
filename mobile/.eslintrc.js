/**
 * Lint rules, including the folder boundaries of ADR-0008:
 *
 *   app/       → may use everything below
 *   features/x → its own folder, domain/, core/, ui/, i18n/ (never another feature)
 *     screens/ → only its own feature's hooks and components, ui/, i18n/
 *   domain/    → core/ only (shared plan logic; calls the engine, never does money math)
 *   core/      → core/ only (adapters to native modules and the backend)
 *     specs/   → used only by core/ (no screen or hook touches a native module)
 *   ui/        → ui/ and i18n/ only
 *   i18n/      → nothing
 */
module.exports = {
  root: true,
  extends: ['@react-native'],
  plugins: ['boundaries'],
  settings: {
    'import/resolver': { typescript: { project: './tsconfig.json' } },
    // Order matters: the first matching pattern names a file's element.
    'boundaries/elements': [
      { type: 'app', pattern: 'src/app' },
      {
        type: 'screens',
        pattern: 'src/features/*/screens',
        capture: ['feature'],
      },
      { type: 'feature', pattern: 'src/features/*', capture: ['feature'] },
      { type: 'domain', pattern: 'src/domain' },
      { type: 'specs', pattern: 'src/core/specs' },
      { type: 'core', pattern: 'src/core' },
      { type: 'ui', pattern: 'src/ui' },
      { type: 'i18n', pattern: 'src/i18n' },
    ],
    'boundaries/include': ['src/**/*'],
  },
  rules: {
    'boundaries/dependencies': [
      2,
      {
        default: 'disallow',
        message:
          'A {{ from.element.types.[0] }} file must not import {{ to.element.types.[0] }} (folder rules: docs/adr/0008-repository-structure.md)',
        policies: [
          {
            from: { element: { type: 'app' } },
            allow: [
              { to: { element: { type: 'app' } } },
              { to: { element: { type: 'screens' } } },
              { to: { element: { type: 'feature' } } },
              { to: { element: { type: 'domain' } } },
              { to: { element: { type: 'core' } } },
              { to: { element: { type: 'ui' } } },
              { to: { element: { type: 'i18n' } } },
            ],
          },
          {
            from: { element: { type: 'screens' } },
            allow: [
              {
                to: {
                  element: {
                    type: 'screens',
                    captured: {
                      feature: '{{ from.element.captured.feature }}',
                    },
                  },
                },
              },
              {
                to: {
                  element: {
                    type: 'feature',
                    captured: {
                      feature: '{{ from.element.captured.feature }}',
                    },
                  },
                },
              },
              { to: { element: { type: 'ui' } } },
              { to: { element: { type: 'i18n' } } },
            ],
          },
          {
            from: { element: { type: 'feature' } },
            allow: [
              {
                to: {
                  element: {
                    type: 'feature',
                    captured: {
                      feature: '{{ from.element.captured.feature }}',
                    },
                  },
                },
              },
              { to: { element: { type: 'domain' } } },
              { to: { element: { type: 'core' } } },
              { to: { element: { type: 'ui' } } },
              { to: { element: { type: 'i18n' } } },
            ],
          },
          {
            from: { element: { type: 'domain' } },
            allow: [
              { to: { element: { type: 'domain' } } },
              { to: { element: { type: 'core' } } },
            ],
          },
          {
            from: { element: { type: 'core' } },
            allow: [
              { to: { element: { type: 'core' } } },
              { to: { element: { type: 'specs' } } },
            ],
          },
          {
            from: { element: { type: 'ui' } },
            allow: [
              { to: { element: { type: 'ui' } } },
              { to: { element: { type: 'i18n' } } },
            ],
          },
        ],
      },
    ],
  },
  overrides: [
    {
      // Tests may reach into what they test.
      files: ['**/*.test.ts', '**/*.test.tsx', '__tests__/**'],
      rules: { 'boundaries/dependencies': 0 },
    },
  ],
};
