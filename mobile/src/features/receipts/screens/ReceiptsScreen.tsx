import {
  DetailsEditor,
  editDetails,
  SavedDetails,
  validateDetails,
} from './ReceiptDetails';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Screen,
  Sheet,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import {
  useReceipts,
  type Receipt,
  type ReceiptsDeps,
} from '../hooks/useReceipts';

const CATEGORIES = [
  'food',
  'travel',
  'shopping',
  'bills',
  'health',
  'other',
] as const;

function paiseToInput(paise: number): string {
  const digits = String(paise);
  const rupees = digits.slice(0, -2) || '0';
  const rest = digits.slice(-2).padStart(2, '0');
  return rest === '00' ? rupees : `${rupees}.${rest}`;
}

function fileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

/**
 * Bill & receipt photo vault (FR-106, FR-110, M13): capture or pick compressed
 * warranty/bill photos, attach optional spend/merchant/warranty metadata, search
 * locally, share, or remove from the phone.
 */
export function ReceiptsScreen({
  onBack,
  spendId,
  prefillTitle,
  prefillAmountPaise,
  prefillCategory,
  deps,
}: {
  onBack: () => void;
  spendId?: number;
  prefillTitle?: string;
  prefillAmountPaise?: number;
  prefillCategory?: string | null;
  deps?: ReceiptsDeps;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const receipts = useReceipts(deps, spendId);

  const [title, setTitle] = useState(prefillTitle ?? '');
  const [merchant, setMerchant] = useState('');
  const [amountInput, setAmountInput] = useState(
    prefillAmountPaise ? paiseToInput(prefillAmountPaise) : '',
  );
  const [category, setCategory] = useState<string | null>(
    prefillCategory ?? null,
  );
  const [warranty, setWarranty] = useState('');
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [form, setForm] = useState(() => editDetails());
  const file = receipts.pendingFile;
  const draft = file?.draft;
  useEffect(() => {
    if (!file) return;
    setForm(editDetails(draft));
    setTitle(prefillTitle || draft?.title || '');
    setMerchant(draft?.merchant ?? '');
    const amount = prefillAmountPaise ?? draft?.totalPaise;
    setAmountInput(amount == null ? '' : paiseToInput(amount));
    setCategory(prefillCategory ?? draft?.category ?? null);
    setNote('');
    setWarranty('');
  }, [file, draft, prefillTitle, prefillAmountPaise, prefillCategory]);

  if (receipts.tier === 'loading') {
    return <Screen testID="receipts" onBack={onBack} />;
  }

  if (receipts.tier === 'free') {
    return (
      <Screen
        testID="receipts"
        title={s.receipts.upgradeTitle}
        onBack={onBack}
        footer={<Button label={s.common.back} onPress={onBack} />}
      >
        <AppText testID="receipts-upgrade" variant="bodyLarge">
          {s.receipts.upgradeBody}
        </AppText>
      </Screen>
    );
  }

  const handleSave = async () => {
    let amountPaise: number | null = null;
    if (amountInput.trim()) {
      const parsed = parseRupees(amountInput);
      if (parsed === null || parsed <= 0) {
        receipts.setProblem('invalidAmount');
        return;
      }
      amountPaise = parsed;
    }
    const details = validateDetails(form);
    if (details === false) {
      receipts.setProblem('invalidDetails');
      return;
    }
    const ok = await receipts.saveDraft({
      details,
      spendId,
      title,
      merchant,
      amountPaise,
      category,
      warrantyUntil: warranty,
      note,
    });
    if (ok) {
      setTitle('');
      setMerchant('');
      setAmountInput('');
      setCategory(null);
      setWarranty('');
      setNote('');
    }
  };

  return (
    <Screen testID="receipts" title={s.receipts.title} onBack={onBack}>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.receipts.intro}
      </AppText>
      {spendId !== undefined ? (
        <AppText
          testID="receipt-linked-banner"
          variant="labelLarge"
          color="primary"
        >
          {s.receipts.linkedToSpend}
        </AppText>
      ) : null}
      <Button
        testID="receipt-scan"
        label={s.receipts.scan}
        disabled={receipts.busy}
        onPress={receipts.scanDocument}
      />
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.receipts.scanInfo}
      </AppText>
      <View style={styles.actions}>
        <Button
          testID="receipt-camera"
          label={s.receipts.captureCamera}
          disabled={receipts.busy}
          onPress={receipts.captureFromCamera}
        />
        <Button
          testID="receipt-gallery"
          variant="secondary"
          label={s.receipts.pickGallery}
          disabled={receipts.busy}
          onPress={receipts.pickFromGallery}
        />
      </View>
      {receipts.problem && !receipts.pendingFile ? (
        <AppText testID="receipt-problem" variant="bodyMedium" color="error">
          {s.receipts.problems[receipts.problem]}
        </AppText>
      ) : null}
      <TextField
        testID="receipt-search"
        leftIcon="search"
        placeholder={s.receipts.searchPlaceholder}
        value={receipts.query}
        onChangeText={receipts.setQuery}
      />
      {receipts.items.length === 0 ? (
        <AppText
          testID="receipts-empty"
          variant="bodyMedium"
          color="onSurfaceVariant"
        >
          {receipts.query.trim() ? s.receipts.noMatches : s.receipts.empty}
        </AppText>
      ) : (
        <View style={styles.list}>
          {receipts.items.map(item => (
            <Pressable
              key={item.id}
              testID={`receipt-card-${item.id}`}
              onPress={() => {
                setConfirmDelete(false);
                setSelected(item);
              }}
            >
              <Card style={styles.rowCard}>
                <View style={styles.row}>
                  <Image
                    source={{ uri: fileUri(item.filePath) }}
                    style={[
                      styles.thumb,
                      { backgroundColor: colors.surfaceVariant },
                    ]}
                    accessibilityIgnoresInvertColors
                  />
                  <View style={styles.rowText}>
                    <AppText variant="titleMedium">{item.title}</AppText>
                    <AppText variant="bodyMedium" color="onSurfaceVariant">
                      {[
                        item.merchant,
                        item.amountPaise != null
                          ? formatRupees(item.amountPaise)
                          : null,
                        item.capturedOn,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </AppText>
                    {item.warrantyUntil ? (
                      <AppText variant="labelMedium" color="primary">
                        {s.receipts.warrantyLabel(item.warrantyUntil)}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}

      <Sheet
        visible={receipts.pendingFile !== null}
        title={s.receipts.formTitle}
        onClose={() => {
          if (!receipts.busy) receipts.discardPending();
        }}
        footer={
          <Button
            testID="receipt-save"
            label={s.receipts.save}
            disabled={receipts.busy}
            onPress={handleSave}
          />
        }
      >
        {receipts.pendingFile ? (
          <Image
            testID="receipt-draft-preview"
            source={{ uri: fileUri(receipts.pendingFile.filePath) }}
            style={styles.preview}
            resizeMode="contain"
          />
        ) : null}
        <AppText variant="bodyMedium" testID="receipt-recognition">
          {draft?.status
            ? s.receipts.recognition[draft.status]
            : !draft || draft.kind === 'unknown'
            ? s.receipts.manual
            : s.receipts.review}
        </AppText>
        {draft?.mismatch ||
        (prefillAmountPaise != null &&
          draft?.totalPaise != null &&
          draft.totalPaise !== prefillAmountPaise) ? (
          <AppText testID="receipt-mismatch" color="error" variant="bodyMedium">
            {s.receipts.mismatch}
          </AppText>
        ) : null}
        {draft?.upiDetected ? (
          <AppText variant="bodyMedium">{s.receipts.upiFound}</AppText>
        ) : null}
        <TextField
          testID="receipt-title-input"
          label={s.receipts.itemTitle}
          value={title}
          onChangeText={setTitle}
          maxLength={80}
        />
        <TextField
          testID="receipt-merchant-input"
          label={s.receipts.merchant}
          value={merchant}
          onChangeText={setMerchant}
          maxLength={40}
        />
        <TextField
          testID="receipt-amount-input"
          label={s.receipts.amount}
          prefix={s.common.rupee}
          value={amountInput}
          onChangeText={setAmountInput}
          keyboardType="decimal-pad"
        />
        <View style={styles.chips}>
          {CATEGORIES.map(c => (
            <Chip
              key={c}
              testID={`receipt-cat-${c}`}
              label={s.home.categories[c]}
              selected={category === c}
              onPress={() => setCategory(category === c ? null : c)}
            />
          ))}
        </View>
        <TextField
          testID="receipt-warranty-input"
          label={s.receipts.warranty}
          value={warranty}
          onChangeText={setWarranty}
          maxLength={10}
        />
        <TextField
          testID="receipt-note-input"
          label={s.receipts.note}
          value={note}
          onChangeText={setNote}
          maxLength={140}
        />
        <DetailsEditor form={form} onChange={setForm} />
        {receipts.problem ? (
          <AppText
            testID="receipt-form-problem"
            variant="bodyMedium"
            color="error"
          >
            {s.receipts.problems[receipts.problem]}
          </AppText>
        ) : null}
      </Sheet>

      <Sheet
        visible={selected !== null}
        title={selected?.title ?? ''}
        onClose={() => {
          setConfirmDelete(false);
          setSelected(null);
        }}
      >
        {selected ? (
          <View style={styles.detail}>
            <Image
              source={{ uri: fileUri(selected.filePath) }}
              style={styles.fullPreview}
              resizeMode="contain"
            />
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {[
                selected.merchant,
                selected.amountPaise != null
                  ? formatRupees(selected.amountPaise)
                  : null,
                selected.capturedOn,
                s.receipts.sizeKb(
                  Math.max(1, Math.round(selected.fileSizeBytes / 1024)),
                ),
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {selected.details ? (
              <SavedDetails details={selected.details} />
            ) : null}
            {selected.warrantyUntil ? (
              <AppText variant="bodyLarge" color="primary">
                {s.receipts.warrantyLabel(selected.warrantyUntil)}
              </AppText>
            ) : null}
            {selected.note ? (
              <AppText variant="bodyMedium">{selected.note}</AppText>
            ) : null}
            <Button
              testID="receipt-share"
              disabled={receipts.busy}
              variant="secondary"
              label={s.receipts.share}
              onPress={() => receipts.shareItem(selected, selected.title)}
            />
            {receipts.problem === 'shareFailed' ? (
              <AppText color="error" variant="bodyMedium">
                {s.receipts.problems.shareFailed}
              </AppText>
            ) : null}
            {!confirmDelete ? (
              <Button
                testID="receipt-delete"
                variant="text"
                label={s.receipts.deleteReceipt}
                onPress={() => setConfirmDelete(true)}
              />
            ) : (
              <View style={styles.deleteBox}>
                <AppText variant="bodyMedium" color="error">
                  {s.receipts.deleteConfirm}
                </AppText>
                <View style={styles.actions}>
                  <Button
                    testID="receipt-delete-confirm"
                    disabled={receipts.busy}
                    label={s.receipts.deleteYes}
                    onPress={async () => {
                      const targetId = selected.id;
                      await receipts.deleteItem(targetId);
                      setConfirmDelete(false);
                      setSelected(null);
                    }}
                  />
                  <Button
                    testID="receipt-delete-cancel"
                    variant="secondary"
                    label={s.receipts.deleteCancel}
                    onPress={() => setConfirmDelete(false)}
                  />
                </View>
              </View>
            )}
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  list: { gap: spacing.sm },
  rowCard: { padding: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
  rowText: { flex: 1, gap: spacing.xs },
  preview: { width: '100%', height: 180, borderRadius: radius.md },
  fullPreview: { width: '100%', height: 240, borderRadius: radius.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  detail: { gap: spacing.md },
  deleteBox: { gap: spacing.sm },
});
