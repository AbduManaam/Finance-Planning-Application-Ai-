import { resumeStack } from './routes';

test('a fresh install starts at sign-in', () => {
  expect(resumeStack(null)).toEqual([{ name: 'signIn' }]);
});

test('a returning user resumes at the saved step with a back stack', () => {
  const names = (step: Parameters<typeof resumeStack>[0]) =>
    resumeStack(step).map(r => r.name);
  expect(names('about_you')).toEqual(['language', 'age']);
  expect(names('fixed_costs')).toEqual([
    'language',
    'age',
    'occupation',
    'income',
    'fixed',
  ]);
  expect(names('done')).toEqual(['rules']);
});

test('a user with a saved plan opens on Home', () => {
  expect(resumeStack('done', true)).toEqual([{ name: 'home' }]);
});
