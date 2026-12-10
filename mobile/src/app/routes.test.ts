import { navigationState, resumeStack } from './routes';

test('a fresh install starts at sign-in', () => {
  expect(resumeStack(null)).toEqual([{ name: 'signIn' }]);
});

test('a returning user resumes at the saved step with a back stack', () => {
  const names = (step: Parameters<typeof resumeStack>[0]) =>
    resumeStack(step).map(r => r.name);
  expect(names('about_you')).toEqual(['language', 'font', 'age']);
  expect(names('fixed_costs')).toEqual([
    'language',
    'font',
    'age',
    'occupation',
    'income',
    'fixed',
  ]);
  expect(names('done')).toEqual(['rules']);
});

test('the saved stack becomes the navigator state, plan screens nested', () => {
  expect(navigationState(resumeStack('about_you'))).toEqual({
    index: 2,
    routes: [{ name: 'language' }, { name: 'font' }, { name: 'age' }],
  });
  expect(navigationState(resumeStack('done'))).toEqual({
    index: 0,
    routes: [
      { name: 'plan', state: { index: 0, routes: [{ name: 'rules' }] } },
    ],
  });
  expect(
    navigationState([
      { name: 'goal' },
      { name: 'rules' },
      { name: 'ruleDetail', key: 'r50' },
    ]),
  ).toEqual({
    index: 1,
    routes: [
      { name: 'goal' },
      {
        name: 'plan',
        state: {
          index: 1,
          routes: [
            { name: 'rules' },
            { name: 'ruleDetail', params: { key: 'r50' } },
          ],
        },
      },
    ],
  });
});

test('a user with a saved plan opens on Home', () => {
  expect(resumeStack('done', true)).toEqual([{ name: 'home' }]);
});
