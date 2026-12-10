import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../src/core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: {
    call: jest.fn(),
    contractVersion: () => 1,
  },
}));
jest.mock('../src/core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async (method: string) =>
      JSON.stringify({ result: method.endsWith('.get') ? null : [] }),
    ),
    onChanged: jest.fn(),
  },
}));

test('a fresh install opens on sign-in', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  const json = JSON.stringify(tree!.toJSON());
  expect(json).toContain('Continue with Google');
  expect(json).toContain('Continue without an account');
});
