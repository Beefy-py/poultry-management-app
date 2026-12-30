// The form for a sale, a purchase (expense or CapEx) or owner money, built from the lists in the server config.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MoneyLists } from '../config';
import { amountText, type FormKind, type MoneyValues } from '../money';
import { toNumber } from '../round';
import { C, F, R, S } from '../theme';
import { ChipSelect } from './ChipSelect';
import { DayStrip } from './DayStrip';
import { Stepper } from './Stepper';
import { Input } from './ui';

type Props = {
  kind: FormKind; lists: MoneyLists; values: MoneyValues; set: (field: string, value: string) => void; errorFields?: Set<string>;
};

export function MoneyForm({ kind, lists: m, values: v, set, errorFields }: Props) {
  const bad = (f: string) => errorFields?.has(f);
  const capex = kind === 'purchase' && v.type === 'capex';
  const chips = (field: string, label: string, options: string[], allowClear = false) => (
    <Box label={label} bad={bad(field)}>
      <ChipSelect options={options} value={v[field] ?? ''} onChange={(x) => set(field, x)} allowClear={allowClear} />
    </Box>
  );
  // a list value as a chip, or another name typed below it
  const chipsOrName = (field: string, label: string, options: string[], placeholder: string) => (
    <Box label={label} bad={bad(field)}>
      {options.length ? <ChipSelect options={options} value={v[field] ?? ''} onChange={(x) => set(field, x)} /> : null}
      <Input value={options.includes(v[field] ?? '') ? '' : v[field] ?? ''} onChangeText={(x) => set(field, x)}
        placeholder={placeholder} accessibilityLabel={`${label}, other name`} />
    </Box>
  );
  const q = toNumber(v.quantity), a = toNumber(v.amount);
  const each = kind !== 'owner' && !capex && q && a && q !== 1 ? `${amountText({ [v.currency === 'USD' ? 'usd' : 'srd']: a / q })} each` : '';

  return (
    <View style={styles.form}>
      <Box label="Date" bad={bad('date')}>
        <DayStrip value={v.date ?? ''} onChange={(x) => set('date', x)} />
        <Input value={v.date ?? ''} onChangeText={(x) => set('date', x)} keyboardType="numbers-and-punctuation" placeholder="yyyy-mm-dd"
          accessibilityLabel="Date" />
      </Box>

      {kind === 'sale' ? (
        <>
          {chips('item', 'Item', m.revItems)}
          <Box bad={bad('quantity')}>
            <Stepper label="Quantity" value={v.quantity ?? ''} onChange={(x) => set('quantity', x)} />
          </Box>
          {chipsOrName('customer', 'Customer', m.customers, 'Another customer')}
        </>
      ) : null}

      {kind === 'purchase' ? (
        <>
          <Box label="Kind of purchase">
            <ChipSelect allowClear={false} options={['Running cost', 'One-time (CapEx)']} value={capex ? 'One-time (CapEx)' : 'Running cost'}
              onChange={(x) => { set('type', x === 'Running cost' ? 'expense' : 'capex'); set('category', ''); }} />
            <Text style={styles.note}>{capex ? 'Cages, building materials, tools, birds' : 'Feed, medicine, supplies, transport'}</Text>
          </Box>
          {chips('category', 'Category', capex ? m.capexCats : m.expCats)}
          <Box label="Item" bad={bad('item')}>
            <Input value={v.item ?? ''} onChangeText={(x) => set('item', x)} placeholder={capex ? 'e.g. water barrel' : 'e.g. 40 kg red label feed'}
              accessibilityLabel="Item" />
          </Box>
          {capex ? (
            <Box bad={bad('life')}>
              <Stepper label="Useful life (years)" value={v.life ?? ''} onChange={(x) => set('life', x)} />
            </Box>
          ) : (
            <Box bad={bad('quantity')}>
              <Stepper label="Quantity" value={v.quantity ?? ''} onChange={(x) => set('quantity', x)} />
              <ChipSelect options={m.units} value={v.unit ?? ''} onChange={(x) => set('unit', x)} />
            </Box>
          )}
          {chipsOrName('supplier', 'Supplier', m.suppliers, 'Another supplier')}
        </>
      ) : null}

      {kind === 'owner' ? chips('movement', 'Movement', m.movements) : null}
      {kind === 'owner' ? (
        <Text style={styles.outside}>
          A purchase marked "Own pocket" already counts as money put in. It is not entered again here.
        </Text>
      ) : null}

      <Box label={kind === 'sale' ? 'Total amount' : 'Amount'} bad={bad('amount')}>
        <View style={styles.amountRow}>
          <Input style={styles.amount} value={v.amount ?? ''} onChangeText={(x) => set('amount', x.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad" placeholder="0" accessibilityLabel="Amount" maxFontSizeMultiplier={1.2} />
          <View style={styles.currency}>
            <ChipSelect allowClear={false} options={['SRD', 'USD']} value={v.currency ?? 'SRD'} onChange={(x) => set('currency', x)} />
          </View>
        </View>
        {each ? <Text style={styles.note}>{each}</Text> : null}
      </Box>

      {kind === 'sale' ? chips('paid', 'Paid?', m.yesNo) : null}
      {kind === 'purchase' ? chips('paidFrom', 'Paid from', m.paidFrom) : null}
      {kind !== 'owner' ? chips('batch', 'Batch', m.batches) : null}

      <Box label="Notes">
        <Input style={styles.multi} value={v.notes ?? ''} onChangeText={(x) => set('notes', x)} multiline textAlignVertical="top"
          placeholder="Anything else" accessibilityLabel="Notes" />
      </Box>
    </View>
  );
}

function Box({ label, bad, children }: { label?: string; bad?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.box, bad && { borderColor: C.error }]}>
      {label ? <Text style={[styles.label, bad && { color: C.error }]}>{label}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { backgroundColor: C.card, borderRadius: R.card, padding: S.sm, gap: S.sm },
  box: { backgroundColor: C.inset, borderRadius: R.panel, padding: S.lg, gap: S.md, borderWidth: 1.5, borderColor: 'transparent' },
  label: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  note: { fontSize: 14, color: C.muted, fontFamily: F.regular },
  outside: { fontSize: 14, lineHeight: 20, color: C.muted, paddingHorizontal: S.lg, fontFamily: F.regular },
  amountRow: { flexDirection: 'row', gap: S.sm, alignItems: 'center' },
  currency: { flexShrink: 0 },
  amount: { flex: 1, minWidth: 0, fontSize: 26, letterSpacing: -0.6, minHeight: 58, fontFamily: F.semibold },
  multi: { minHeight: 90, paddingTop: S.lg },
});
