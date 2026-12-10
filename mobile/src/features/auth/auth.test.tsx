import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SignInScreen } from './screens/SignInScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

type Renderer = ReactTestRenderer.ReactTestRenderer;

// The first render of a screen loads React Native's modules, which is slow on a cold machine.
jest.setTimeout(30000);

async function press(tree: Renderer, id: string) {
  await act(async () => {
    tree.root
      .findAll(
        n => n.props.testID === id && typeof n.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
}

test('sign-in: Get code stays off until a valid number, then sends the code', async () => {
  const onCodeSent = jest.fn();
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SignInScreen
        onSignedIn={jest.fn()}
        onCodeSent={onCodeSent}
        onSkip={jest.fn()}
      />,
    );
  });
  const getCode = () =>
    tree!.root.findAll(
      n => n.props.testID === 'get-code' && n.props.accessibilityState,
    )[0];
  expect(getCode().props.accessibilityState.disabled).toBe(true);

  await act(async () => {
    tree!.root
      .findAll(
        n =>
          n.props.testID === 'phone' &&
          typeof n.props.onChangeText === 'function',
      )[0]
      .props.onChangeText('98765 43210');
  });
  expect(getCode().props.accessibilityState.disabled).toBe(false);
  await press(tree!, 'get-code');
  expect(onCodeSent).toHaveBeenCalledWith(
    '9876543210',
    expect.objectContaining({ resendAfterSeconds: 30 }),
  );
});

test('sign-in: continuing without an account is always possible (FR-1)', async () => {
  const onSkip = jest.fn();
  let tree: Renderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SignInScreen
        onSignedIn={jest.fn()}
        onCodeSent={jest.fn()}
        onSkip={onSkip}
      />,
    );
  });
  await press(tree!, 'skip');
  expect(onSkip).toHaveBeenCalled();
});
