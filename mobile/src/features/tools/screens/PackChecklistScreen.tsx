import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintHeader,
  MintRow,
  MintStatusBanner,
  Screen,
} from '../../../ui';
import { WEDDING_PACK_PREVIEW } from '../hooks/useToolsData';
import type { PackSubScreenProps } from './PackBudgetScreen';

/** #57 Tools & Plus · Wedding Pack milestones checklist (M11 preview). */
export function PackChecklistScreen({
  onBack,
  onNotifications,
  onMore,
}: PackSubScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const items = WEDDING_PACK_PREVIEW.checklist;

  return (
    <Screen
      testID="mint-pack-checklist"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.checklistTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />
      <Card style={styles.card}>
        {items.map((item, i) => (
          <MintRow
            key={item.id}
            label={item.title}
            pill={item.month}
            pillTone={item.done ? 'default' : 'warn'}
            icon="check"
            divider={i < items.length - 1}
          />
        ))}
      </Card>
      <Button variant="secondary" label={t.backToPack} onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
