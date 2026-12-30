// New round: one scrollable form, autosaved as a draft; Save puts it in the send queue at once.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { showDialog } from '@/components/Dialog';
import { Icon } from '@/components/Icon';
import { RoundForm, RoundTotals } from '@/components/RoundForm';
import { StatusBanner, WaitingBadge } from '@/components/StatusBanner';
import { Button, IconTile, ScreenHeader } from '@/components/ui';
import { clearDraft, isStale, loadDraft, saveDraft } from '@/draft';
import { getLastScoops, saveNewRound } from '@/queue';
import { type Draft, newDraft, validate, withField } from '@/round';
import { getState, useAppState } from '@/store';
import { C, F, R, S, TAB_BAR_SPACE } from '@/theme';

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

  const set = useCallback((field: string, value: string | string[] | undefined) => {
    setDraft((d) => (d ? { ...d, touched: true, values: withField(d.values, field, value) } : d));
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
      showDialog('Not saved', String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  }, [cfg, draft]);

  const onSave = useCallback(() => {
    if (!cfg || !draft) return;
    const { errors, warnings } = validate(cfg, draft.values);
    if (errors.length) {
      setErrorFields(new Set(errors.map((e) => e.field)));
      showDialog('Check the round', errors.map((e) => e.text).join('\n'));
      return;
    }
    if (warnings.length) {
      showDialog('Check', warnings.map((w) => w.text).join('\n'), [
        { text: 'Fix', style: 'cancel' },
        { text: 'Save anyway', onPress: () => void doSave() },
      ]);
      return;
    }
    void doSave();
  }, [cfg, draft, doSave]);

  const onClear = () => {
    if (!cfg) return;
    showDialog('Clear the form?', 'Everything typed in this round is removed.', [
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
      <View style={{ flex: 1 }}>
        <ScreenHeader title="New round" right={<WaitingBadge />} />
        <StatusBanner />
        <View style={styles.empty}>
          <IconTile icon="list-checks" color={C.text} bg={C.inset} size={56} />
          <Text style={styles.emptyTitle}>No lists yet</Text>
          <Text style={styles.emptyText}>
            Enter the URL and token in Settings and run "Test connection" once while online. After that the form
            works offline.
          </Text>
          <View style={styles.emptyAction}>
            <Button text="Open Settings" kind="primary" onPress={() => router.navigate('/settings')} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <ScreenHeader title="New round" right={<WaitingBadge />} />
      <StatusBanner />
      <ScrollView ref={scroll} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {draft ? (
          <>
            <RoundForm key={draft.openedAt} cfg={cfg} values={draft.values} set={set} errorFields={errorFields} />
            <RoundTotals cfg={cfg} values={draft.values} saveText="Save round" busy={saving} onSave={onSave} otherText="Clear" onOther={onClear} />
          </>
        ) : null}
      </ScrollView>
      {saved ? (
        <View style={styles.toastPlace}>
          <View style={styles.toast} accessibilityLiveRegion="polite">
            <Icon name="check-circle" size={20} color={C.ok} />
            <Text style={styles.toastText}>{saved}</Text>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md, paddingBottom: TAB_BAR_SPACE + S.xl },
  toastPlace: { position: 'absolute', left: S.lg, right: S.lg, bottom: TAB_BAR_SPACE + S.lg, alignItems: 'center', pointerEvents: 'none' },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: S.sm, backgroundColor: C.card, borderRadius: R.pill,
    paddingVertical: S.md, paddingLeft: S.md, paddingRight: S.lg + 2, boxShadow: '0px 8px 24px rgba(20, 23, 28, 0.22)',
  },
  toastText: { color: C.text, fontSize: 15, fontFamily: F.semibold, flexShrink: 1 },
  empty: { margin: S.md, padding: S.xl, backgroundColor: C.card, borderRadius: R.card, gap: S.md },
  emptyTitle: { fontSize: 24, letterSpacing: -0.6, color: C.text, fontFamily: F.semibold },
  emptyText: { fontSize: 16, color: C.muted, lineHeight: 23, fontFamily: F.regular },
  emptyAction: { flexDirection: 'row', marginTop: S.sm },
});
