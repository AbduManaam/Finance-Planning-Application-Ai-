import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, Dialog } from '../../../ui';
import { useLocalData } from '../hooks/useLocalData';

export function LocalDataActions({ onErased }: { onErased: () => void }) {
  const s = useStrings();
  const t = s.localData;
  const { action, choose, busy, failure, confirm, cancel } =
    useLocalData(onErased);
  return (
    <>
      <AppText variant="titleMedium" accessibilityRole="header">
        {t.title}
      </AppText>
      <Button
        testID="export-excel"
        label={t.excel}
        disabled={busy}
        onPress={() => choose('excel')}
      />
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {t.excelHint}
      </AppText>
      <Button
        testID="export-data"
        variant="secondary"
        label={t.export}
        disabled={busy}
        onPress={() => choose('export')}
      />
      <Button
        testID="erase-data"
        variant="text"
        label={t.erase}
        disabled={busy}
        onPress={() => choose('erase')}
      />
      {failure ? (
        <AppText testID="data-failed" variant="bodyMedium" color="error">
          {failure === 'erase'
            ? t.eraseFailed
            : failure === 'incomplete'
            ? t.exportIncomplete
            : t.exportFailed}
        </AppText>
      ) : null}
      {action ? (
        <Dialog
          visible
          busy={busy}
          title={t[action]}
          body={action === 'erase' ? t.warning : t.privacy}
          confirmLabel={action === 'erase' ? t.confirmErase : t.share}
          cancelLabel={s.common.cancel}
          onConfirm={confirm}
          onCancel={cancel}
        />
      ) : null}
    </>
  );
}
