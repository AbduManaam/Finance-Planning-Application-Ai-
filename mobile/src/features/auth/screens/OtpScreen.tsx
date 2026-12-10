import React, { useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Screen,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { OTP_LENGTH, useOtp } from '../hooks/useOtp';
import { formatPhone, type OtpRequest } from '../hooks/useSignIn';

export interface OtpScreenProps {
  phone: string;
  request: OtpRequest;
  onVerified: () => void;
  onChangeNumber: () => void;
}

const BOXES = Array.from({ length: OTP_LENGTH }, (_, i) => i);

/** Six code boxes over one hidden input, so paste and SMS autofill work. */
export function OtpScreen({
  phone,
  request,
  onVerified,
  onChangeNumber,
}: OtpScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const input = useRef<TextInputInstance>(null);
  const otp = useOtp(phone, request, onVerified);

  return (
    <Screen
      testID="otp"
      title={s.auth.otpTitle}
      subtitle={s.auth.otpSentTo(formatPhone(phone))}
      onBack={onChangeNumber}
    >
      <Pressable
        accessibilityLabel={s.auth.otpLabel}
        onPress={() => input.current?.focus()}
        style={styles.boxes}
      >
        {BOXES.map(i => {
          const active = i === otp.code.length && !otp.verified;
          return (
            <View
              key={i}
              style={[
                styles.box,
                {
                  backgroundColor: colors.surface,
                  borderColor: otp.error
                    ? colors.error
                    : active
                    ? colors.primary
                    : colors.surfaceVariant,
                },
              ]}
            >
              <AppText variant="titleLarge">{otp.code[i] ?? ''}</AppText>
            </View>
          );
        })}
      </Pressable>
      <TextInput
        testID="otp-input"
        ref={input}
        value={otp.code}
        onChangeText={otp.setCode}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={OTP_LENGTH}
        autoFocus
        editable={!otp.busy && !otp.verified}
        style={styles.hidden}
      />

      {otp.verified ? (
        <View style={styles.verified}>
          <View
            style={[styles.tick, { backgroundColor: colors.primaryContainer }]}
          >
            <AppText variant="titleLarge" color="primary">
              ✓
            </AppText>
          </View>
          <AppText variant="titleMedium" color="primary">
            {s.auth.verified}
          </AppText>
        </View>
      ) : null}

      {otp.error ? (
        <AppText
          variant="bodyMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {s.auth.errors[otp.error]}
        </AppText>
      ) : null}

      {otp.secondsLeft > 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.auth.resendIn(otp.secondsLeft)}
        </AppText>
      ) : (
        <Button
          testID="resend"
          variant="text"
          label={s.auth.resend}
          disabled={otp.busy}
          onPress={otp.resend}
          style={styles.left}
        />
      )}
      <Button
        variant="text"
        label={s.auth.changeNumber}
        onPress={onChangeNumber}
        style={styles.left}
      />

      {__DEV__ ? (
        <AppText variant="labelMedium" color="outline">
          {s.auth.devHint}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', gap: spacing.sm },
  box: {
    flex: 1,
    aspectRatio: 0.85,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1 },
  verified: {
    alignItems: 'center',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
  tick: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  left: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
