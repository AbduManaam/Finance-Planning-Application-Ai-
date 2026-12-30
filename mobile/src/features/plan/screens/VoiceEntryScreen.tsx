import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLanguage, useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  MintBottomNav,
  MintCallout,
  MintHeader,
  MintIcon,
  Screen,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { VoiceListeningSheet } from '../components/VoiceListeningSheet';
import { useHome, type NewSpend } from '../hooks/useHome';
import type { Afford } from '../hooks/usePlan';
import {
  useVoiceSpend,
  type Speech,
  type SpokenSpend,
} from '../hooks/useVoiceSpend';

export interface VoiceEntryScreenProps {
  speech?: Speech;
  onParsed: (spend: NewSpend, preview: Afford | null) => void;
  onEditDraft?: (draft: SpokenSpend) => void;
  onManual: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #16 Daily money · Voice entry (01 · Mint). */
export function VoiceEntryScreen({
  speech,
  onParsed,
  onEditDraft,
  onManual,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: VoiceEntryScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.voiceScreen;
  const c = useColors();
  const language = useLanguage();
  const home = useHome();
  const voice = useVoiceSpend(speech);
  const [draft, setDraft] = useState<SpokenSpend | null>(null);

  const listen = async () => {
    const defaultSpeechLang =
      language === 'ml' ? 'auto-ml' : language === 'hi' ? 'auto-hi' : 'auto-en';
    const result = await voice.listen(defaultSpeechLang);
    if (result) {
      setDraft(result);
    }
  };

  const reviewDraft = async () => {
    // Do not invent missing amounts or payment methods; route ambiguous speech to manual review.
    if (
      draft === null ||
      draft.amountPaise === null ||
      draft.amountPaise <= 0
    ) {
      if (draft && onEditDraft) {
        onEditDraft(draft);
      } else {
        onManual();
      }
      return;
    }
    const spendBucket =
      home.buckets.find(b => b.kind === (draft.bucket ?? 'spend')) ??
      home.buckets[0];
    if (!spendBucket) {
      onManual();
      return;
    }
    const preview =
      spendBucket.kind === 'spend' ? await home.check(draft.amountPaise) : null;
    const category = draft.category ?? 'other';
    onParsed(
      {
        amount: draft.amountPaise,
        bucket: spendBucket,
        category,
        note: draft.note ?? s.home.categories[category],
        paymentMethod: draft.paymentMethod ?? null,
      },
      preview,
    );
  };

  return (
    <Screen
      testID="mint-voice"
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
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="home"
            onHome={onNavHome}
            onPlan={onNavPlan}
            onAsk={onNavAsk}
            onGoals={onNavGoals}
            labels={{
              home: s.home.dashboard,
              plan: s.home.planTab,
              ask: s.ask.open,
              goals: s.home.goalsTab,
            }}
          />
        ) : undefined
      }
    >
      <View style={styles.centerBox}>
        <View style={[styles.micTile, { backgroundColor: c.primary }]}>
          <MintIcon name="mic" color={c.onPrimary} size={32} />
        </View>
        <AppText variant="titleLarge" style={styles.center}>
          {draft?.note ? `“${draft.note}”` : t.example}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {voice.listening ? t.listening : t.hint}
        </AppText>
      </View>

      {voice.problem ? (
        <MintCallout tone="warning">
          {s.home.voiceErrors[voice.problem]}
        </MintCallout>
      ) : draft && draft.amountPaise === null ? (
        <MintCallout tone="warning">{s.home.voiceCheck}</MintCallout>
      ) : (
        <MintCallout>{t.callout}</MintCallout>
      )}

      <View style={styles.actions}>
        {voice.canListen ? (
          <Button
            testID="voice-speak"
            label={voice.listening ? t.listening : t.speakNow}
            onPress={listen}
          />
        ) : null}
        <Button
          testID="voice-review"
          variant={voice.canListen ? 'secondary' : 'primary'}
          label={t.reviewParsed}
          onPress={reviewDraft}
        />
        <Button
          testID="voice-manual"
          variant="text"
          label={t.enterManual}
          onPress={onManual}
        />
      </View>

      {voice.listening ? (
        <VoiceListeningSheet
          visible
          hint={s.home.listening}
          partial={voice.partial}
          voiceLanguage={voice.voiceLanguage}
          onVoiceLanguage={voice.switchVoiceLanguage}
          onStop={voice.stop}
          onCancel={voice.cancel}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  micTile: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  actions: { gap: spacing.sm },
});
