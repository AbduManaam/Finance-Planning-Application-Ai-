import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppMark,
  AppText,
  Button,
  Card,
  TextField,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { formatPhone, useSignIn, type OtpRequest } from '../hooks/useSignIn';

export interface SignInScreenProps {
  onSignedIn: () => void;
  onCodeSent: (phone: string, request: OtpRequest) => void;
  onSkip: () => void;
}

/** First screen: Google, mobile number, or no account at all (FR-1). */
export function SignInScreen({
  onSignedIn,
  onCodeSent,
  onSkip,
}: SignInScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const signIn = useSignIn(onSignedIn, onCodeSent);

  return (
    <View
      testID="sign-in"
      style={[styles.fill, { backgroundColor: colors.background }]}
    >
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <AppMark size={64} />
        <AppText
          variant="headlineMedium"
          color="onPrimary"
          style={styles.center}
        >
          {s.appName}
        </AppText>
        <AppText variant="labelLarge" color="primaryContainer">
          {s.tagline}
        </AppText>
      </View>

      <View style={styles.body}>
        <Card style={styles.card}>
          <AppText variant="titleLarge" accessibilityRole="header">
            {s.auth.headline}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.auth.body}
          </AppText>

          <Button
            testID="google"
            variant="secondary"
            label={s.auth.google}
            busy={signIn.busy === 'google'}
            disabled={signIn.busy !== null}
            onPress={signIn.google}
            leading={<GoogleMark />}
          />

          <View style={styles.divider}>
            <View
              style={[styles.line, { backgroundColor: colors.surfaceVariant }]}
            />
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {s.auth.or}
            </AppText>
            <View
              style={[styles.line, { backgroundColor: colors.surfaceVariant }]}
            />
          </View>

          <TextField
            testID="phone"
            label={s.auth.phoneLabel}
            prefix="+91"
            value={formatPhone(signIn.phone)}
            onChangeText={signIn.setPhone}
            placeholder={s.auth.phonePlaceholder}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            maxLength={11}
            returnKeyType="done"
            onSubmitEditing={signIn.requestCode}
          />
          <Button
            testID="get-code"
            label={s.auth.getCode}
            busy={signIn.busy === 'phone'}
            disabled={!signIn.phoneValid || signIn.busy !== null}
            onPress={signIn.requestCode}
          />

          {signIn.error ? (
            <AppText
              variant="bodyMedium"
              color="error"
              accessibilityLiveRegion="polite"
            >
              {s.auth.errors[signIn.error]}
            </AppText>
          ) : null}
        </Card>

        <AppText
          variant="labelMedium"
          color="onSurfaceVariant"
          style={styles.center}
        >
          🔒 {s.auth.privacy}
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          testID="skip"
          variant="text"
          label={s.auth.noAccount}
          onPress={onSkip}
        />
        <AppText variant="labelMedium" color="outline" style={styles.center}>
          {s.auth.legal}
        </AppText>
      </View>
    </View>
  );
}

/** Placeholder "G" until the official Google button asset is added with the SDK. */
function GoogleMark(): React.JSX.Element {
  return (
    <View style={styles.gMark}>
      <AppText variant="titleMedium" style={styles.gLetter}>
        G
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hero: {
    alignItems: 'center',
    paddingTop: spacing.xxl * 2,
    paddingBottom: spacing.xxl * 1.5,
    gap: spacing.sm,
    borderBottomLeftRadius: radius.lg * 2,
    borderBottomRightRadius: radius.lg * 2,
  },
  body: {
    flex: 1,
    padding: spacing.xl,
    marginTop: -spacing.xxl,
    gap: spacing.lg,
  },
  card: { gap: spacing.md, padding: spacing.xl },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  line: { flex: 1, height: 1 },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.xs,
  },
  center: { textAlign: 'center' },
  gMark: { width: 20, alignItems: 'center' },
  gLetter: { color: '#4285F4' },
});
