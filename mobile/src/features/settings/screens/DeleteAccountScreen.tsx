import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  ChoiceRow,
  MintCallout,
  MintHeader,
  MintStatusBanner,
  Screen,
  TextField,
  spacing,
} from '../../../ui';
import {
  useDeleteAccount,
  type DeleteProofMethod,
  type MappedDeleteAccountError,
  type UseDeleteAccountOptions,
} from '../hooks/useDeleteAccount';
import { useLocalData } from '../hooks/useLocalData';

export interface DeleteAccountScreenProps {
  onErased: () => void;
  onBack: () => void;
  onDone?: () => void;
  onAccountDeleted?: () => void;
  deleteAccountOptions?: UseDeleteAccountOptions;
  onNotifications?: () => void;
  onMore?: () => void;
}

function formatDeleteError(
  err: MappedDeleteAccountError,
  errors: ReturnType<typeof useStrings>['mint']['deleteScreen']['errors'],
): string {
  if (err.key === 'rate_limited') {
    return errors.rate_limited(err.retryAfterSeconds);
  }
  return errors[err.key];
}

/** #74 Account & safety · Erase local phone data & DELETE /v1/account (B11.5). */
export function DeleteAccountScreen({
  onErased,
  onBack,
  onDone,
  onAccountDeleted,
  deleteAccountOptions,
  onNotifications,
  onMore,
}: DeleteAccountScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.deleteScreen;
  const data = useLocalData(onErased);
  const account = useDeleteAccount({
    eraseLocalData: data.eraseNow,
    onAccountDeleted,
    ...deleteAccountOptions,
  });

  const [typed, setTyped] = useState('');
  const confirmedText = typed.trim().toUpperCase() === 'DELETE';

  const bothMethods =
    account.authMethods.password && account.authMethods.google_linked;
  const [proofMethod, setProofMethod] = useState<DeleteProofMethod>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmServer, setConfirmServer] = useState(false);
  const [wipeLocal, setWipeLocal] = useState(false);

  useEffect(() => {
    if (!account.authMethods.password && account.authMethods.google_linked) {
      setProofMethod('google');
    } else if (
      account.authMethods.password &&
      !account.authMethods.google_linked
    ) {
      setProofMethod('password');
    }
  }, [account.authMethods.google_linked, account.authMethods.password]);

  const effectiveProof: DeleteProofMethod = bothMethods
    ? proofMethod
    : account.authMethods.google_linked && !account.authMethods.password
    ? 'google'
    : 'password';

  if (account.deletedResult) {
    return (
      <Screen
        testID="mint-delete-account"
        header={
          <MintHeader
            title={s.appName}
            onBack={onBack}
            onNotifications={onNotifications}
            onMore={onMore}
          />
        }
        title={t.successTitle}
        subtitle={t.successBody}
      >
        <Card testID="server-delete-success" style={styles.card}>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {t.ticketLabel}
          </AppText>
          <AppText testID="server-delete-ticket-id" variant="bodyMedium">
            {account.deletedResult.deletion_request_id}
          </AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {t.dueAtLabel}
          </AppText>
          <AppText testID="server-delete-due-at" variant="bodyMedium">
            {account.deletedResult.due_at}
          </AppText>
          <MintCallout tone={account.localDataWiped ? 'warning' : 'accent'}>
            {account.localDataWiped
              ? t.localWipedNotice
              : t.localPreservedNotice}
          </MintCallout>
          <AppText testID="server-delete-local-status" variant="bodyMedium">
            {account.localDataWiped
              ? t.localWipedNotice
              : t.localPreservedNotice}
          </AppText>
        </Card>
        <View style={styles.actions}>
          <Button
            testID="server-delete-done"
            label={t.doneBtn}
            onPress={() => {
              (onDone ?? onBack)();
            }}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      testID="mint-delete-account"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={t.subtitle}
    >
      <MintStatusBanner status="implemented" />

      {account.signedIn ? (
        <Card testID="server-delete-section" style={styles.card}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {t.serverTitle}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {t.serverSubtitle}
          </AppText>
          <MintCallout tone="warning">{t.serverWarning}</MintCallout>

          {bothMethods ? (
            <View style={styles.card}>
              <AppText variant="labelMedium" color="onSurfaceVariant">
                {t.proofMethodLabel}
              </AppText>
              <ChoiceRow
                testID="delete-proof-password"
                label={t.proofPassword}
                selected={effectiveProof === 'password'}
                onPress={() => setProofMethod('password')}
              />
              <ChoiceRow
                testID="delete-proof-google"
                label={t.proofGoogle}
                selected={effectiveProof === 'google'}
                onPress={() => setProofMethod('google')}
              />
            </View>
          ) : null}

          {effectiveProof === 'password' ? (
            <TextField
              testID="server-delete-password"
              label={t.proofPassword}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry
            />
          ) : (
            <AppText
              testID="server-delete-google-hint"
              variant="bodyMedium"
              color="onSurfaceVariant"
            >
              {t.googleProofHint}
            </AppText>
          )}

          <ChoiceRow
            testID="server-delete-confirm-check"
            label={t.confirmServerCheck}
            selected={confirmServer}
            onPress={() => setConfirmServer(v => !v)}
          />
          <ChoiceRow
            testID="server-delete-wipe-local-check"
            label={t.wipeLocalCheck}
            selected={wipeLocal}
            onPress={() => setWipeLocal(v => !v)}
          />

          {account.error ? (
            <AppText
              testID="server-delete-error"
              variant="bodyMedium"
              color="error"
            >
              {formatDeleteError(account.error, t.errors)}
            </AppText>
          ) : null}

          <Button
            testID="server-delete-submit"
            label={t.serverConfirmBtn}
            busy={account.busy}
            disabled={account.busy || data.busy}
            onPress={async () => {
              const res = await account.deleteAccount({
                proofMethod: effectiveProof,
                currentPassword,
                confirm: confirmServer,
                wipeLocalData: wipeLocal,
              });
              if (res) {
                setCurrentPassword('');
              }
            }}
          />
        </Card>
      ) : null}

      <MintCallout tone="warning">{t.warning}</MintCallout>

      <Card style={styles.card}>
        <AppText variant="titleMedium" accessibilityRole="header">
          {t.localTitle}
        </AppText>
        <TextField
          testID="delete-confirm-input"
          label={t.typeHint}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
        />
        {data.failure === 'erase' ? (
          <AppText variant="bodyMedium" color="error">
            {s.common.somethingWrong}
          </AppText>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          testID="delete-confirm-btn"
          label={t.confirmBtn}
          disabled={!confirmedText || data.busy || account.busy}
          busy={data.busy}
          onPress={() => {
            data.eraseNow();
          }}
        />
        <Button
          testID="delete-cancel-btn"
          variant="secondary"
          label={t.cancelBtn}
          onPress={onBack}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
