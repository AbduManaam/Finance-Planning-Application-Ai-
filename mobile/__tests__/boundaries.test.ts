/// <reference types="node" />
import * as fs from 'fs';
import * as path from 'path';
import { ESLint } from 'eslint';

/**
 * Proves the folder rules of ADR-0008 are enforced: each case lints one
 * import as if written in a file at `file`, against the real src/ tree.
 */
const eslint = new ESLint({ cwd: path.join(__dirname, '..') });

async function boundaryErrors(file: string, importPath: string) {
  const [result] = await eslint.lintText(
    `import x from '${importPath}';\nexport default x;\n`,
    { filePath: path.join(__dirname, '..', file) },
  );
  return result.messages.filter(m => m.ruleId === 'boundaries/dependencies');
}

// Two throwaway features, so cross-feature imports resolve to real files.
const FIXTURES = ['zz-fixture-a', 'zz-fixture-b'].map(f =>
  path.join(__dirname, '..', 'src/features', f),
);

beforeAll(() => {
  for (const dir of FIXTURES) {
    fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'hooks/useThing.ts'),
      'export default 1;\n',
    );
  }
});

afterAll(() => {
  for (const dir of FIXTURES) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const blocked: [string, string, string][] = [
  [
    'a screen reaching the store',
    'src/features/plan/screens/Rules.tsx',
    '../../../core/store',
  ],
  [
    'a screen reaching the engine',
    'src/features/plan/screens/Rules.tsx',
    '../../../core/engine',
  ],
  [
    'a hook calling a native module',
    'src/features/plan/hooks/useRules.ts',
    '../../../core/specs/NativePayPlanStore',
  ],
  [
    'domain calling a native module',
    'src/domain/plan.ts',
    '../core/specs/NativePayPlanEngine',
  ],
  ['core depending on translations', 'src/core/store/x.ts', '../../i18n/en'],
  ['translations depending on core', 'src/i18n/x.ts', '../core/store'],
  [
    'shared UI depending on the store',
    'src/ui/components/Card.tsx',
    '../../core/store',
  ],
];

const allowed: [string, string, string][] = [
  [
    'a hook using the store',
    'src/features/plan/hooks/useRules.ts',
    '../../../core/store',
  ],
  [
    'a hook using translations',
    'src/features/plan/hooks/useRules.ts',
    '../../../i18n/en',
  ],
  ['domain using the engine', 'src/domain/plan.ts', '../core/engine'],
  ['the app shell using the engine', 'src/app/Startup.tsx', '../core/engine'],
  [
    'core using its native spec',
    'src/core/engine/x.ts',
    '../specs/NativePayPlanEngine',
  ],
];

test.each(blocked)('blocks %s', async (_name, file, importPath) => {
  expect(await boundaryErrors(file, importPath)).toHaveLength(1);
});

test.each(allowed)('allows %s', async (_name, file, importPath) => {
  expect(await boundaryErrors(file, importPath)).toEqual([]);
});
