// New sale, purchase or owner money. Autosaved as a draft; Save puts it in the send queue at once.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showDialog } from '@/components/Dialog';
import { MoneyForm } from '@/components/MoneyForm';
import { Button, ScreenHeader } from '@/components/ui';
import {
  checkValues, clearMoneyDraft, FORM_TITLE, type FormKind, loadMoneyDraft, type MoneyDraft, saveMoneyDraft,
} from '@/money';
import { saveNewEntry } from '@/moneyQueue';
import { useAppState } from '@/store';
import { S } from '@/theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/money'));

export default function NewEntry() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ kind: string }>();
  const kind: FormKind = params.kind === 'purchase' || params.kind === 'owner' ? params.kind : 'sale';
  const lists = useAppState((s) => s.config?.money);
  const [draft, setDraft] = useState<MoneyDraft | null>(null);
  const [errorFields, setErrorFields] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const draftRef = useRef<MoneyDraft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  draftRef.current = draft;

  useEffect(() => {
    if (lists && !draftRef.current) void loadMoneyDraft(kind, lists).then(setDraft);
  }, [lists, kind]);

  // only a waiting autosave is written, so leaving after Save can't bring the draft back
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    if (draftRef.current) void saveMoneyDraft(kind, draftRef.current);
  }, [kind]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') flush(); });
    return () => { sub.remove(); flush(); };
  }, [flush]);

  const set = useCallback((field: string, value: string) => {
    setDraft((d) => (d ? { ...d, touched: true, values: { ...d.values, [field]: value } } : d));
    setErrorFields((e) => (e.has(field) ? new Set([...e].filter((x) => x !== field)) : e));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 300);
  }, [flush]);

  if (!lists || !draft) return <ScreenHeader title={FORM_TITLE[kind]} onBack={goBack} />;

  const onSave = async () => {
    const errors = checkValues(kind, draft.values, lists);
    if (errors.length) {
      setErrorFields(new Set(errors.map((e) => e.field)));
      showDialog('Check the form', errors.map((e) => e.text).join('\n'));
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSaving(true);
    try {
      await saveNewEntry(kind, draft.id, draft.values);
      await clearMoneyDraft(kind);
      goBack();
    } catch (e: any) {
      setSaving(false);
      showDialog('Not saved', String(e?.message ?? e));
    }
  };

  const onClear = () =>
    showDialog('Clear the form?', 'Everything typed here is removed.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive',
        onPress: async () => {
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          await clearMoneyDraft(kind);
          setErrorFields(new Set());
          setDraft(await loadMoneyDraft(kind, lists));
        },
      },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <ScreenHeader title={FORM_TITLE[kind]} onBack={goBack} />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + S.xl }]} keyboardShouldPersistTaps="handled">
        <MoneyForm kind={kind} lists={lists} values={draft.values} set={set} errorFields={errorFields} />
        <View style={styles.actions}>
          <Button text="Clear" kind="light" grow={false} onPress={onClear} />
          <Button text={`Save ${FORM_TITLE[kind].toLowerCase()}`} kind="primary" icon="check" busy={saving} onPress={() => void onSave()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md },
  actions: { flexDirection: 'row', gap: S.sm },
});
