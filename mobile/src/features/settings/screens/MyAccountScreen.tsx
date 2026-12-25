import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  ChoiceRow,
  Dialog,
  Screen,
  TextField,
  spacing,
  useColors,
} from '../../../ui';
import {
  useAccount,
  type AuthLocale,
  type MappedAccountError,
  type SessionSummary,
  type UseAccountOptions,
} from '../hooks/useAccount';

export interface MyAccountScreenProps {
  onBack: () => void;
  onSignedOut?: () => void;
  onDeleteAccount?: () => void;
  accountOptions?: UseAccountOptions;
}

function formatAccountError(
  err: MappedAccountError,
  errors: ReturnType<typeof useStrings>['account']['errors'],
): string {
  if (err.key === 'rate_limited') {
    return errors.rate_limited(err.retryAfterSeconds);
  }
  return errors[err.key];
}

function formatDateShort(iso: string): string {
  return iso.slice(0, 10);
}

/** Settings -> My account: profile, locale, Google linking, active devices & logout (B11.4). */
export function MyAccountScreen({
  onBack,
  onSignedOut,
  onDeleteAccount,
  accountOptions,
}: MyAccountScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const account = useAccount({
    ...accountOptions,
    onSignedOut: onSignedOut ?? accountOptions?.onSignedOut,
  });

  const [linkConsent, setLinkConsent] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<SessionSummary | null>(null);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  const profile = account.profile;
  const canLinkGoogle = Boolean(
    profile?.auth_methods.password && !profile.auth_methods.google_linked,
  );

  const handleLinkGoogle = async () => {
    const ok = await account.linkGoogle(linkPassword, linkConsent);
    if (ok) {
      setLinkPassword('');
      setLinkConsent(false);
    }
  };

  return (
    <Screen testID="my-account" title={s.account.title} onBack={onBack}>
      {account.loading ? (
        <AppText testID="account-loading" variant="bodyMedium">
          {s.account.loading}
        </AppText>
      ) : null}

      {account.notice ? (
        <AppText
          testID="account-notice"
          variant="bodyMedium"
          color="primary"
          accessibilityLiveRegion="polite"
        >
          {s.account[account.notice]}
        </AppText>
      ) : null}

      {account.error ? (
        <View style={styles.gapSm}>
          <AppText
            testID="account-error"
            variant="bodyMedium"
            color="error"
            accessibilityLiveRegion="polite"
          >
            {formatAccountError(account.error, s.account.errors)}
          </AppText>
          {!profile ? (
            <Button
              testID="account-retry"
              variant="secondary"
              label={s.account.retry}
              onPress={account.load}
            />
          ) : null}
        </View>
      ) : null}

      {profile ? (
        <>
          <Card style={styles.card}>
            <AppText testID="account-email" variant="titleMedium">
              {profile.email}
            </AppText>
            <AppText
              testID="account-verified-badge"
              variant="labelLarge"
              color={profile.email_verified ? 'primary' : 'error'}
            >
              {profile.email_verified
                ? s.account.verifiedBadge
                : s.account.unverifiedBadge}
            </AppText>

            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={styles.sectionTop}
            >
              {s.account.signInMethods}
            </AppText>
            <AppText
              testID="account-methods"
              variant="bodyMedium"
              color="onSurfaceVariant"
            >
              {[
                profile.auth_methods.password ? s.account.methodPassword : null,
                profile.auth_methods.google_linked
                  ? s.account.methodGoogle
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>

            <AppText
              variant="titleMedium"
              accessibilityRole="header"
              style={styles.sectionTop}
            >
              {s.account.preferredLanguage}
            </AppText>
            {(
              [
                ['en', s.account.langEn],
                ['ml', s.account.langMl],
                ['hi', s.account.langHi],
              ] as Array<[AuthLocale, string]>
            ).map(([code, label]) => (
              <ChoiceRow
                key={code}
                testID={`account-locale-${code}`}
                label={label}
                selected={profile.preferred_locale === code}
                onPress={() => account.updateLocale(code)}
              />
            ))}
          </Card>

          {canLinkGoogle ? (
            <Card style={styles.card}>
              <AppText variant="titleMedium" accessibilityRole="header">
                {s.account.linkGoogleTitle}
              </AppText>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.account.linkGoogleBody}
              </AppText>
              <ChoiceRow
                testID="link-google-consent"
                label={s.account.linkGoogleConsent}
                selected={linkConsent}
                onPress={() => setLinkConsent(c => !c)}
              />
              <TextField
                testID="link-google-password"
                label={s.account.linkGooglePasswordLabel}
                value={linkPassword}
                onChangeText={setLinkPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button
                testID="link-google-submit"
                variant="secondary"
                label={s.account.linkGoogleButton}
                busy={account.busy}
                disabled={account.busy}
                onPress={handleLinkGoogle}
              />
            </Card>
          ) : null}

          <Card style={styles.card}>
            <AppText variant="titleMedium" accessibilityRole="header">
              {s.account.manageDevicesTitle}
            </AppText>
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.account.manageDevicesBody}
            </AppText>

            {account.sessions.length === 0 ? (
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.account.noSessions}
              </AppText>
            ) : (
              account.sessions.map(sess => (
                <View
                  key={sess.id}
                  testID={`session-row-${sess.id}`}
                  style={[
                    styles.sessionRow,
                    { borderColor: colors.surfaceVariant },
                  ]}
                >
                  <View style={styles.sessionInfo}>
                    <AppText variant="titleMedium">
                      {`${sess.platform.toUpperCase()}${
                        sess.app_version ? ` v${sess.app_version}` : ''
                      } · ${sess.auth_method}`}
                    </AppText>
                    <AppText variant="bodyMedium" color="onSurfaceVariant">
                      {`${formatDateShort(sess.created_at)} → ${formatDateShort(
                        sess.expires_at,
                      )}`}
                    </AppText>
                    {sess.is_current ? (
                      <AppText
                        testID={`session-current-badge-${sess.id}`}
                        variant="labelMedium"
                        color="primary"
                      >
                        {s.account.currentDeviceBadge}
                      </AppText>
                    ) : null}
                  </View>
                  <Button
                    testID={`session-revoke-${sess.id}`}
                    variant="text"
                    label={s.account.revokeDevice}
                    disabled={account.busy}
                    onPress={() => setRevokeTarget(sess)}
                  />
                </View>
              ))
            )}
          </Card>

          <View style={styles.actions}>
            <Button
              testID="account-logout"
              variant="secondary"
              label={s.account.logout}
              busy={account.busy}
              disabled={account.busy}
              onPress={account.logout}
            />
            <Button
              testID="account-logout-all"
              variant="text"
              label={s.account.logoutAll}
              disabled={account.busy}
              onPress={() => setConfirmLogoutAll(true)}
            />
            {onDeleteAccount ? (
              <Button
                testID="account-delete-account"
                variant="text"
                label={s.account.deleteAccount}
                disabled={account.busy}
                onPress={onDeleteAccount}
              />
            ) : null}
          </View>
        </>
      ) : null}

      <Dialog
        visible={revokeTarget !== null}
        title={s.account.revokeConfirmTitle}
        body={
          revokeTarget?.is_current
            ? s.account.revokeCurrentConfirmBody
            : s.account.revokeConfirmBody
        }
        confirmLabel={s.account.confirm}
        cancelLabel={s.account.cancel}
        busy={account.busy}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={async () => {
          const id = revokeTarget?.id;
          setRevokeTarget(null);
          if (id) {
            await account.revokeSession(id);
          }
        }}
      />

      <Dialog
        visible={confirmLogoutAll}
        title={s.account.logoutAllConfirmTitle}
        body={s.account.logoutAllConfirmBody}
        confirmLabel={s.account.confirm}
        cancelLabel={s.account.cancel}
        busy={account.busy}
        onCancel={() => setConfirmLogoutAll(false)}
        onConfirm={async () => {
          setConfirmLogoutAll(false);
          await account.logoutAll();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.lg },
  sectionTop: { marginTop: spacing.md },
  gapSm: { gap: spacing.sm },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
  sessionInfo: { flex: 1, gap: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
