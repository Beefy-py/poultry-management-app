// One money entry: status and values. It can be changed or deleted as long as the server certainly does not have it.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showDialog } from '@/components/Dialog';
import { MoneyForm } from '@/components/MoneyForm';
import { StatePill } from '@/components/StatePill';
import { Button, InfoRow, ScreenHeader } from '@/components/ui';
import { dayName } from '@/day';
import { type EntryRow, getEntry } from '@/db';
import { amountText, checkValues, describeEntry, formOf, fromEntry, type MoneyValues, TYPE_NAME } from '@/money';
import { removeEntry, retryEntry, saveEditedEntry } from '@/moneyQueue';
import { useAppState } from '@/store';
import { C, F, R, S } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/money'));
const LABELS: [string, string][] = [
  ['category', 'Category'], ['item', 'Item'], ['customer', 'Customer'], ['supplier', 'Supplier'], ['quantity', 'Quantity'], ['unit', 'Unit'],
  ['life', 'Useful life (years)'], ['paid', 'Paid?'], ['paidFrom', 'Paid from'], ['batch', 'Batch'], ['notes', 'Notes'],
];

export default function EntryDetail() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lists = useAppState((s) => s.config?.money);
  const sending = useAppState((s) => s.sendingId === id);
  const version = useAppState((s) => s.queueVersion);
  const [row, setRow] = useState<EntryRow | null | undefined>(undefined);
  const [edit, setEdit] = useState<MoneyValues | null>(null);
  const [errorFields, setErrorFields] = useState<Set<string>>(new Set());

  useEffect(() => { void getEntry(String(id)).then(setRow); }, [id, version]);
  const set = useCallback((f: string, x: string) => setEdit((e) => (e ? { ...e, [f]: x } : e)), []);

  const editing = !!edit;
  useEffect(() => {
    if (!editing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setEdit(null); return true; });
    return () => sub.remove();
  }, [editing]);

  if (row === undefined) return null;
  if (row === null) {
    return (
      <View>
        <ScreenHeader title="Entry" onBack={goBack} />
        <Text style={styles.gone}>This entry is no longer on the phone.</Text>
      </View>
    );
  }

  const { type, data } = row.payload;
  const kind = formOf(type);
  const open = !row.stored && !row.maybeStored && !sending;
  const scroll = [styles.scroll, { paddingBottom: insets.bottom + S.xl }];

  if (edit && kind && lists) {
    const save = async () => {
      const errors = checkValues(kind, edit, lists);
      if (errors.length) {
        setErrorFields(new Set(errors.map((e) => e.field)));
        showDialog('Check the form', errors.map((e) => e.text).join('\n'));
        return;
      }
      const ok = await saveEditedEntry(kind, row.payload, edit);
      if (!ok) showDialog('Not changed', 'The entry was sent in the meantime. It can be corrected in the sheet.');
      setEdit(null);
    };
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScreenHeader title={`Edit ${TYPE_NAME[type].toLowerCase()}`} onBack={() => setEdit(null)} />
        <ScrollView contentContainerStyle={scroll} keyboardShouldPersistTaps="handled">
          <MoneyForm kind={kind} lists={lists} values={edit} set={set} errorFields={errorFields} />
          <View style={styles.actions}>
            <Button text="Cancel" kind="light" grow={false} onPress={() => setEdit(null)} />
            <Button text="Save changes" kind="primary" icon="check" onPress={() => void save()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const onDelete = () =>
    showDialog('Delete this entry?', 'It has not been sent. This cannot be undone.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          if (await removeEntry(row.id)) goBack();
          else showDialog('Not deleted', 'The entry was sent in the meantime.');
        },
      },
    ]);

  const facts = LABELS.filter(([k]) => data[k] !== undefined && data[k] !== '').map(([k, label]) => ({ label, v: String(data[k]) }));
  const { title } = describeEntry(type, data);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={TYPE_NAME[type]} onBack={goBack} right={<StatePill row={row} sending={sending} />} />
      <ScrollView contentContainerStyle={scroll}>
        <View style={styles.hero}>
          <Text style={styles.sub}>{dayName(String(data.date ?? ''))}</Text>
          <Text style={styles.amount} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>{amountText(data)}</Text>
          <Text style={styles.sub}>{title}</Text>
        </View>

        {row.state === 'error' ? (
          <View style={styles.problem}>
            <Text style={styles.err}>{row.lastError ?? row.serverStatus}</Text>
            <View style={styles.actions}>
              <Button text={row.stored ? 'Try again' : 'Send again'} icon="arrow-clockwise" kind="light" onPress={() => void retryEntry(row.id)} />
            </View>
          </View>
        ) : null}

        {facts.length ? (
          <View style={styles.card}>
            {facts.map((f, i) => <InfoRow key={f.label} k={f.label} v={f.v} last={i === facts.length - 1} />)}
          </View>
        ) : null}

        {open ? (
          <View style={styles.actions}>
            <Button text="Delete" icon="trash" kind="danger" onPress={onDelete} />
            {kind && lists ? <Button text="Edit" icon="note-pencil" kind="primary" onPress={() => { setErrorFields(new Set()); setEdit(fromEntry(type, data)); }} /> : null}
          </View>
        ) : null}

        <View style={styles.foot}>
          {row.state === 'pending' && row.maybeStored && !sending ? (
            <Text style={styles.meta}>The last try got no answer, so the sheet may already have this entry. It is sent again by itself and booked only once.</Text>
          ) : null}
          {row.state === 'pending' && row.lastError ? <Text style={styles.meta}>Last try: {row.lastError}</Text> : null}
          {row.state === 'sent' && row.serverStatus ? <Text style={styles.meta}>Server: {row.serverStatus}</Text> : null}
          {row.state === 'sent' ? <Text style={styles.meta}>Changes are made in the sheet from here on.</Text> : null}
          <Text style={styles.meta} selectable>ID {row.id}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md },
  hero: { backgroundColor: C.ink, borderRadius: R.card, padding: S.lg + 4, gap: S.xs },
  sub: { fontSize: 16, color: C.onInkMuted, fontFamily: F.medium },
  amount: { fontSize: 38, lineHeight: 46, letterSpacing: -1.4, color: C.onInk, fontFamily: F.medium },
  card: { backgroundColor: C.card, borderRadius: R.card, paddingHorizontal: S.lg, paddingVertical: S.xs },
  problem: { backgroundColor: C.errorBg, borderRadius: R.card, padding: S.lg, gap: S.md },
  err: { fontSize: 15, lineHeight: 21, color: C.error, fontFamily: F.semibold },
  actions: { flexDirection: 'row', gap: S.sm },
  foot: { paddingHorizontal: S.sm, gap: S.xs },
  meta: { fontSize: 13, lineHeight: 18, color: C.muted, fontFamily: F.regular },
  gone: { padding: S.xl, color: C.muted, textAlign: 'center', fontSize: 16, fontFamily: F.regular },
});
