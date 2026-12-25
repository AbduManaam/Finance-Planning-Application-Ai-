import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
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
import {
  useSignIn,
  type MappedAuthError,
  type UseSignInOptions,
} from '../hooks/useSignIn';

export interface SignInScreenProps {
  onSignedIn: () => void;
  onSkip: () => void;
  authOptions?: UseSignInOptions;
}

function formatErrorMessage(
  err: MappedAuthError,
  errors: ReturnType<typeof useStrings>['auth']['errors'],
): string {
  if (err.key === 'rate_limited') {
    return errors.rate_limited(err.retryAfterSeconds);
  }
  return errors[err.key];
}

/** Email/password sign-in, registration, verification, recovery, Google, or offline skip (FR-1). */
export function SignInScreen({
  onSignedIn,
  onSkip,
  authOptions,
}: SignInScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const auth = useSignIn(onSignedIn, authOptions);

  const busyAny = auth.busy !== null;

  return (
    <ScrollView
      testID="sign-in"
      style={[styles.fill, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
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
            {auth.mode === 'forgotPassword' || auth.mode === 'resetPassword'
              ? s.auth.forgotTitle
              : auth.mode === 'verifyEmail'
              ? s.auth.verifyEmailTitle
              : s.auth.headline}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.auth.body}
          </AppText>

          {auth.mode === 'signIn' ? (
            <>
              <Button
                testID="google"
                variant="secondary"
                label={s.auth.google}
                busy={auth.busy === 'google'}
                disabled={busyAny}
                onPress={auth.google}
                leading={<GoogleMark />}
              />
              <View style={styles.divider}>
                <View
                  style={[
                    styles.line,
                    { backgroundColor: colors.surfaceVariant },
                  ]}
                />
                <AppText variant="labelMedium" color="onSurfaceVariant">
                  {s.auth.or}
                </AppText>
                <View
                  style={[
                    styles.line,
                    { backgroundColor: colors.surfaceVariant },
                  ]}
                />
              </View>
            </>
          ) : null}

          {auth.mode === 'signIn' ||
          auth.mode === 'register' ||
          auth.mode === 'forgotPassword' ||
          auth.mode === 'verifyEmail' ? (
            <TextField
              testID="email"
              label={s.auth.emailLabel}
              value={auth.email}
              onChangeText={auth.setEmail}
              placeholder={s.auth.emailPlaceholder}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              autoComplete="email"
            />
          ) : null}

          {auth.mode === 'verifyEmail' || auth.mode === 'resetPassword' ? (
            <TextField
              testID="token-input"
              label={s.auth.tokenLabel}
              value={auth.tokenInput}
              onChangeText={auth.setTokenInput}
              placeholder={s.auth.tokenPlaceholder}
              autoCapitalize="none"
              autoCorrect={false}
            />
          ) : null}

          {auth.mode === 'signIn' ||
          auth.mode === 'register' ||
          auth.mode === 'verifyEmail' ||
          auth.mode === 'resetPassword' ? (
            <TextField
              testID="password"
              label={
                auth.mode === 'register' || auth.mode === 'resetPassword'
                  ? s.auth.newPasswordLabel
                  : auth.mode === 'verifyEmail'
                  ? s.auth.currentPasswordLabel
                  : s.auth.passwordLabel
              }
              value={auth.password}
              onChangeText={auth.setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              textContentType={
                auth.mode === 'register' || auth.mode === 'resetPassword'
                  ? 'newPassword'
                  : 'password'
              }
            />
          ) : null}

          {auth.mode === 'signIn' ? (
            <>
              <Button
                testID="sign-in-submit"
                label={s.auth.signIn}
                busy={auth.busy === 'submit'}
                disabled={busyAny}
                onPress={auth.submitSignIn}
              />
              <View style={styles.linksRow}>
                <Button
                  testID="mode-forgot"
                  variant="text"
                  label={s.auth.forgotPassword}
                  disabled={busyAny}
                  onPress={() => auth.switchMode('forgotPassword')}
                />
                <Button
                  testID="mode-register"
                  variant="text"
                  label={s.auth.createAccount}
                  disabled={busyAny}
                  onPress={() => auth.switchMode('register')}
                />
              </View>
            </>
          ) : null}

          {auth.mode === 'register' ? (
            <>
              <Button
                testID="register-submit"
                label={s.auth.createAccount}
                busy={auth.busy === 'submit'}
                disabled={busyAny}
                onPress={auth.submitRegister}
              />
              <Button
                testID="mode-verify"
                variant="secondary"
                label={s.auth.haveVerifyToken}
                disabled={busyAny}
                onPress={() => auth.switchMode('verifyEmail')}
              />
              <Button
                testID="back-to-sign-in"
                variant="text"
                label={s.auth.haveAccount}
                disabled={busyAny}
                onPress={() => auth.switchMode('signIn')}
              />
            </>
          ) : null}

          {auth.mode === 'verifyEmail' ? (
            <>
              <Button
                testID="verify-submit"
                label={s.auth.verifyEmail}
                busy={auth.busy === 'submit'}
                disabled={busyAny}
                onPress={auth.submitVerifyEmail}
              />
              <Button
                testID="verify-google-submit"
                variant="secondary"
                label={s.auth.verifyWithGoogle}
                busy={auth.busy === 'submit'}
                disabled={busyAny}
                onPress={auth.submitVerifyWithGoogle}
              />
              <Button
                testID="resend-verify"
                variant="secondary"
                label={
                  auth.cooldownSeconds > 0
                    ? s.auth.resendIn(auth.cooldownSeconds)
                    : s.auth.resendVerification
                }
                busy={auth.busy === 'resend'}
                disabled={busyAny || auth.cooldownSeconds > 0}
                onPress={auth.resendVerification}
              />
              <Button
                testID="back-to-sign-in"
                variant="text"
                label={s.auth.backToSignIn}
                disabled={busyAny}
                onPress={() => auth.switchMode('signIn')}
              />
            </>
          ) : null}

          {auth.mode === 'forgotPassword' ? (
            <>
              <Button
                testID="forgot-submit"
                label={s.auth.sendResetLink}
                busy={auth.busy === 'submit'}
                disabled={busyAny || auth.cooldownSeconds > 0}
                onPress={auth.submitForgotPassword}
              />
              <Button
                testID="mode-reset"
                variant="secondary"
                label={s.auth.haveResetToken}
                disabled={busyAny}
                onPress={() => auth.switchMode('resetPassword')}
              />
              <Button
                testID="back-to-sign-in"
                variant="text"
                label={s.auth.backToSignIn}
                disabled={busyAny}
                onPress={() => auth.switchMode('signIn')}
              />
            </>
          ) : null}

          {auth.mode === 'resetPassword' ? (
            <>
              <Button
                testID="reset-submit"
                label={s.auth.resetPassword}
                busy={auth.busy === 'submit'}
                disabled={busyAny}
                onPress={auth.submitResetPassword}
              />
              <Button
                testID="back-to-sign-in"
                variant="text"
                label={s.auth.backToSignIn}
                disabled={busyAny}
                onPress={() => auth.switchMode('signIn')}
              />
            </>
          ) : null}

          {auth.notice ? (
            <AppText
              testID="auth-notice"
              variant="bodyMedium"
              color="primary"
              accessibilityLiveRegion="polite"
            >
              {s.auth[auth.notice]}
            </AppText>
          ) : null}

          {auth.error ? (
            <>
              <AppText
                testID="auth-error"
                variant="bodyMedium"
                color="error"
                accessibilityLiveRegion="polite"
              >
                {formatErrorMessage(auth.error, s.auth.errors)}
              </AppText>
              {auth.error.key === 'email_not_verified' ? (
                <Button
                  testID="go-verify-email"
                  variant="secondary"
                  label={s.auth.verifyEmail}
                  disabled={busyAny}
                  onPress={() => auth.switchMode('verifyEmail')}
                />
              ) : null}
            </>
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
    </ScrollView>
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
  scrollContent: { flexGrow: 1 },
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
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.xs,
  },
  center: { textAlign: 'center' },
  gMark: { width: 20, alignItems: 'center' },
  gLetter: { color: '#4285F4' },
});
