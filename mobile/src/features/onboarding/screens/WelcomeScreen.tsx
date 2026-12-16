import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppMark,
  AppText,
  Button,
  Card,
  MintHeader,
  MintPill,
  MintRow,
  Screen,
  spacing,
} from '../../../ui';

export interface WelcomeScreenProps {
  onGetStarted: () => void;
  onHaveAccount: () => void;
}

/** #01 Getting started · Welcome (01 · Mint). */
export function WelcomeScreen({
  onGetStarted,
  onHaveAccount,
}: WelcomeScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.welcome;
  return (
    <Screen
      testID="mint-welcome"
      header={<MintHeader brand title={s.appName} />}
    >
      <View style={styles.hero}>
        <AppMark size={64} />
        <MintPill label={t.badge} />
        <AppText
          variant="headlineMedium"
          accessibilityRole="header"
          style={styles.headline}
        >
          {t.headline}
        </AppText>
        <AppText
          variant="bodyMedium"
          color="onSurfaceVariant"
          style={styles.subhead}
        >
          {t.subhead}
        </AppText>
      </View>

      <Card style={styles.card}>
        <MintRow label={t.point1Title} detail={t.point1Sub} icon="plan" />
        <MintRow label={t.point2Title} detail={t.point2Sub} icon="shield" />
        <MintRow
          label={t.point3Title}
          detail={t.point3Sub}
          icon="goal"
          divider={false}
        />
      </Card>

      <View style={styles.actions}>
        <Button
          testID="welcome-start"
          label={t.getStarted}
          onPress={onGetStarted}
        />
        <Button
          testID="welcome-signin"
          variant="secondary"
          label={t.haveAccount}
          onPress={onHaveAccount}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  headline: { textAlign: 'center', fontWeight: '800' },
  subhead: { textAlign: 'center' },
  card: { paddingVertical: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});
