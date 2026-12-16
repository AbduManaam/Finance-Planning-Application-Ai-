import React from 'react';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintToggle,
  Screen,
} from '../../../ui';

export interface PermissionsScreenProps {
  smsEnabled: boolean;
  onToggleSms: (next: boolean) => void;
  billsEnabled: boolean;
  onToggleBills: (next: boolean) => void;
  lockEnabled: boolean;
  lockAvailable: boolean;
  onToggleLock: (next: boolean) => void;
  onContinue: () => void;
  onBack?: () => void;
}

/** #10 Getting started · Permissions & app lock (01 · Mint, Step 6 of 7). */
export function PermissionsScreen({
  smsEnabled,
  onToggleSms,
  billsEnabled,
  onToggleBills,
  lockEnabled,
  lockAvailable,
  onToggleLock,
  onContinue,
  onBack,
}: PermissionsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.permissions;
  return (
    <Screen
      testID="mint-permissions"
      header={onBack ? <MintHeader onBack={onBack} /> : undefined}
      step={{ current: 6, total: 7 }}
      title={t.title}
      subtitle={t.subtitle}
      footer={
        <Button
          testID="permissions-continue"
          label={t.next}
          onPress={onContinue}
        />
      }
    >
      <Card>
        <MintToggle
          testID="perm-sms"
          label={t.smsTitle}
          detail={t.smsDetail}
          value={smsEnabled}
          onValueChange={onToggleSms}
        />
        <MintToggle
          testID="perm-bills"
          label={t.billsTitle}
          detail={t.billsDetail}
          value={billsEnabled}
          onValueChange={onToggleBills}
        />
        <MintToggle
          testID="perm-lock"
          label={t.lockTitle}
          detail={t.lockDetail}
          value={lockEnabled}
          disabled={!lockAvailable && !lockEnabled}
          onValueChange={onToggleLock}
          divider={false}
        />
      </Card>
      <MintCallout>{t.callout}</MintCallout>
    </Screen>
  );
}
