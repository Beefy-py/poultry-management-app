// New round: one scrollable form, autosaved as a draft; Save puts it in the send queue at once.
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, AppState, KeyboardAvoidingView, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View,
} from 'react-native';
import { RoundForm } from '../../src/components/RoundForm';
import { StatusBanner } from '../../src/components/StatusBanner';
import { clearDraft, isStale, loadDraft, saveDraft } from '../../src/draft';
import { getLastScoops, saveNewRound } from '../../src/queue';
import { type Draft, newDraft, validate } from '../../src/round';
import { getState, useAppState } from '../../src/store';
import { C, S } from '../../src/theme';

export default function NewRound() {
  const cfg = useAppState((s) => s.config);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errorFields, setErrorFields] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const draftRef = useRef<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  draftRef.current = draft;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (draftRef.current) void saveDraft(draftRef.current);
  }, []);

  // load the draft once the config is there
  useEffect(() => {
    if (!cfg || draftRef.current) return;
    void loadDraft(cfg).then(setDraft);
  }, [cfg]);

  // refresh prefills of an untouched draft when coming back to it later
  const refreshIfStale = useCallback(async () => {
    const d = draftRef.current;
    const c = getState().config;
    if (d && c && isStale(d)) setDraft(newDraft(c, await getLastScoops()));
  }, []);
  useFocusEffect(useCallback(() => { void refreshIfStale(); }, [refreshIfStale]));

  // write the draft right away when the app goes to the background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' || s === 'inactive') flush();
      if (s === 'active') void refreshIfStale();
    });
    return () => { sub.remove(); flush(); };
  }, [flush, refreshIfStale]);

  const set = useCallback((field: string, value: string | string[]) => {
    setDraft((d) => (d ? { ...d, touched: true, values: { ...d.values, [field]: value } } : d));
    setErrorFields((e) => (e.has(field) ? new Set([...e].filter((x) => x !== field)) : e));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 300);
  }, [flush]);

  const doSave = useCallback(async () => {
    if (!cfg || !draft) return;
    if (timer.current) clearTimeout(timer.current); // no late autosave of the round being saved
    timer.current = null;
    setSaving(true);
    try {
      await saveNewRound(cfg, draft.id, draft.values);
      await clearDraft();
      const fresh = newDraft(cfg, await getLastScoops());
      setDraft(fresh);
      await saveDraft(fresh);
      const n = getState().pending;
      setSaved(n ? `Saved, ${n} waiting to send` : 'Saved');
      scroll.current?.scrollTo({ y: 0, animated: true });
      setTimeout(() => setSaved(null), 5000);
    } catch (e: any) {
      Alert.alert('Not saved', String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  }, [cfg, draft]);

  const onSave = useCallback(() => {
    if (!cfg || !draft) return;
    const { errors, warnings } = validate(cfg, draft.values);
    if (errors.length) {
      setErrorFields(new Set(errors.map((e) => e.field)));
      Alert.alert('Check the round', errors.map((e) => e.text).join('\n'));
      return;
    }
    if (warnings.length) {
      Alert.alert('Check', warnings.map((w) => w.text).join('\n'), [
        { text: 'Fix', style: 'cancel' },
        { text: 'Save anyway', onPress: () => void doSave() },
      ]);
      return;
    }
    void doSave();
  }, [cfg, draft, doSave]);

  const onClear = () => {
    if (!cfg) return;
    Alert.alert('Clear the form?', 'Everything typed in this round is removed.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive',
        onPress: async () => {
          const fresh = newDraft(cfg, await getLastScoops());
          setDraft(fresh);
          await saveDraft(fresh);
        },
      },
    ]);
  };

  if (!cfg) {
    return (
      <View style={styles.empty}>
        <StatusBanner />
        <View style={styles.emptyBody}>
          <Text style={styles.emptyTitle}>No lists yet</Text>
          <Text style={styles.emptyText}>
            Enter the URL and token in Settings and run "Test connection" once while online. After that the form
            works offline.
          </Text>
          <Link href="/settings" style={styles.link}>Open Settings</Link>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <StatusBanner />
      {saved ? <Text style={styles.saved}>{saved}</Text> : null}
      <ScrollView ref={scroll} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {draft ? (
          <RoundForm key={draft.openedAt} cfg={cfg} values={draft.values} set={set} errorFields={errorFields} />
        ) : null}
        <View style={styles.actions}>
          <Pressable style={styles.clear} onPress={onClear}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
          <Pressable style={[styles.save, saving && { opacity: 0.6 }]} onPress={onSave} disabled={saving}>
            <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save round'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: S.md, gap: S.md, paddingBottom: 48 },
  actions: { flexDirection: 'row', gap: S.md, marginTop: S.sm },
  save: { flex: 1, backgroundColor: C.primary, borderRadius: 10, paddingVertical: 16, alignItems: 'center' },
  saveText: { color: C.primaryText, fontSize: 17, fontWeight: '700' },
  clear: { paddingHorizontal: S.xl, borderRadius: 10, borderWidth: 1, borderColor: C.border, justifyContent: 'center', backgroundColor: C.card },
  clearText: { color: C.muted, fontWeight: '600' },
  saved: { backgroundColor: C.okBg, color: C.primary, fontWeight: '700', padding: S.md, textAlign: 'center' },
  empty: { flex: 1 },
  emptyBody: { padding: S.xl, gap: S.md },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: C.text },
  emptyText: { fontSize: 15, color: C.muted, lineHeight: 21 },
  link: { color: C.primary, fontSize: 16, fontWeight: '700' },
});
