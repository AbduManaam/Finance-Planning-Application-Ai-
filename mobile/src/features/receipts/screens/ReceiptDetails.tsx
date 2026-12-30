import React from 'react';
import { View } from 'react-native';
import type { ReceiptDetails, ReceiptLine } from '../hooks/useReceipts';
import {
  AppText,
  Button,
  TextField,
  parseRupees,
  formatRupees,
  spacing,
} from '../../../ui';
import { paiseToInput } from '../../../ui/format/money';
import { useStrings } from '../../../i18n';
import { isValidIsoDate } from '../hooks/useReceipts';

const input = (value: number | null) =>
  value == null ? '' : paiseToInput(value);
const edit = (row: ReceiptLine) => ({
  name: row.name,
  quantity: row.quantity ?? '',
  unit: input(row.unitPricePaise),
  total: input(row.totalPricePaise),
});
export function editDetails(details?: ReceiptDetails) {
  return {
    date: details?.date ?? '',
    barcode: details?.barcode ?? '',
    items: details?.items.map(edit) ?? [],
    taxes: details?.taxes.map(edit) ?? [],
  };
}
type Form = ReturnType<typeof editDetails>;
type Row = ReturnType<typeof edit>;

export function validateDetails(form: Form): ReceiptDetails | null | false {
  const { date, barcode, items, taxes } = form;
  if (!date && !barcode && !items.length && !taxes.length) return null;
  if (
    (date && !isValidIsoDate(date)) ||
    (barcode && !/^(?:\d{8}|\d{12,13})$/.test(barcode))
  )
    return false;
  for (const row of [...items, ...taxes]) {
    if (
      !row.name.trim() ||
      (row.quantity &&
        (!/^\d{1,5}(?:\.\d{1,3})?$/.test(row.quantity) ||
          Number(row.quantity) <= 0)) ||
      (row.unit && parseRupees(row.unit) === null) ||
      (row.total && parseRupees(row.total) === null)
    )
      return false;
  }
  const convert = (row: Row) => ({
    name: row.name.trim(),
    quantity: row.quantity || null,
    unitPricePaise: parseRupees(row.unit),
    totalPricePaise: parseRupees(row.total),
  });
  return {
    version: 1,
    date: date || null,
    barcode: barcode || null,
    items: items.map(convert),
    taxes: taxes.map(convert),
  };
}

export function DetailsEditor({
  form,
  onChange,
}: {
  form: Form;
  onChange: (next: Form) => void;
}) {
  const s = useStrings().receipts;
  return (
    <>
      <TextField
        testID="receipt-date"
        label={s.billDate}
        value={form.date}
        maxLength={10}
        onChangeText={date => onChange({ ...form, date })}
      />
      <TextField
        testID="receipt-barcode"
        label={s.barcode}
        value={form.barcode}
        keyboardType="number-pad"
        maxLength={13}
        onChangeText={barcode => onChange({ ...form, barcode })}
      />
      {(['items', 'taxes'] as const).map(group => {
        const rows = form[group];
        const update = (next: Row[]) => onChange({ ...form, [group]: next });
        return (
          <React.Fragment key={group}>
            {rows.map((row, i) => {
              const field = (key: keyof Row, label: string) => (
                <TextField
                  testID={'receipt-' + group + '-' + i + '-' + key}
                  label={label}
                  maxLength={key === 'name' ? 80 : 16}
                  value={row[key]}
                  keyboardType={key === 'name' ? 'default' : 'decimal-pad'}
                  onChangeText={value =>
                    update(
                      rows.map((entry, j) =>
                        j === i ? { ...entry, [key]: value } : entry,
                      ),
                    )
                  }
                />
              );
              return (
                <View key={i} style={{ gap: spacing.sm }}>
                  {field('name', group === 'items' ? s.itemTitle : s.tax)}
                  {group === 'items' ? (
                    <>
                      {field('quantity', s.quantity)}
                      {field('unit', s.unit)}
                    </>
                  ) : null}
                  {field('total', s.lineTotal)}
                  <Button
                    variant="secondary"
                    label={s.removeLine}
                    onPress={() => update(rows.filter((_, j) => j !== i))}
                  />
                </View>
              );
            })}
            {rows.length < (group === 'items' ? 100 : 12) ? (
              <Button
                variant="secondary"
                label={group === 'items' ? s.addItem : s.addTax}
                onPress={() =>
                  update([
                    ...rows,
                    { name: '', quantity: '', unit: '', total: '' },
                  ])
                }
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

export function SavedDetails({ details }: { details: ReceiptDetails }) {
  const s = useStrings().receipts;
  return (
    <>
      {details.date ? (
        <AppText variant="bodyMedium">
          {s.billDate} · {details.date}
        </AppText>
      ) : null}
      {details.barcode ? (
        <AppText variant="bodyMedium">
          {s.barcode} · {details.barcode}
        </AppText>
      ) : null}
      {[...details.items, ...details.taxes].map((line, i) => (
        <AppText variant="bodyMedium" key={i}>
          {[
            line.name,
            line.quantity ? s.quantity + ' ' + line.quantity : null,
            line.unitPricePaise != null
              ? s.unit + ' ' + formatRupees(line.unitPricePaise)
              : null,
            line.totalPricePaise != null
              ? formatRupees(line.totalPricePaise)
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      ))}
    </>
  );
}
