import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { Button, spacing } from '../../../ui';

/** Next, and for optional steps a "Skip for now" under it (FR-79). */
export function StepFooter({
  canNext,
  onNext,
  onSkip,
  canSkip = true,
}: {
  canNext: boolean;
  onNext: () => void;
  onSkip?: () => void;
  canSkip?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  return (
    <View style={styles.footer}>
      <Button
        testID="next"
        label={s.common.next}
        disabled={!canNext}
        onPress={onNext}
      />
      {onSkip ? (
        <Button
          testID="skip"
          variant="text"
          label={s.common.skip}
          disabled={!canSkip}
          onPress={onSkip}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ footer: { gap: spacing.xs } });
