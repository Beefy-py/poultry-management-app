// One round: status and answers. A round the server does not have yet can be edited or deleted;
// once sent it is read-only.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showDialog } from '@/components/Dialog';
import { MetricColumns } from '@/components/Metrics';
import { RoundAnswers } from '@/components/RoundAnswers';
import { RoundForm, RoundTotals } from '@/components/RoundForm';
import { StatePill } from '@/components/StatePill';
import { Button, ScreenHeader } from '@/components/ui';
import { getRound, type RoundRow } from '@/db';
import { removeRound, retryRound, saveEditedRound } from '@/queue';
import { type FormValues, fromAnswers, validate, withField } from '@/round';
import { useAppState } from '@/store';
import { C, F, R, S } from '@/theme';
import { dayName } from '@/day';
import { totals } from '@/totals';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/history'));

export default function RoundDetail() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cfg = useAppState((s) => s.config);
  const sendingId = useAppState((s) => s.sendingId);
  const version = useAppState((s) => s.queueVersion);
  const [row, setRow] = useState<RoundRow | null | undefined>(undefined);
  const [edit, setEdit] = useState<FormValues | null>(null);
  const [errorFields, setErrorFields] = useState<Set<string>>(new Set());

  useEffect(() => { void getRound(String(id)).then(setRow); }, [id, version]);

  const set = useCallback((f: string, v: string | string[] | undefined) => {
    setEdit((e) => (e ? withField(e, f, v) : e));
  }, []);

  // while editing, the back button goes back to the round instead of leaving it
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
        <ScreenHeader title="Round" onBack={goBack} />
        <Text style={styles.gone}>This round is no longer on the phone.</Text>
      </View>
    );
  }

  const sending = sendingId === row.id;
  const editable = !row.stored && !sending;
  const a = row.payload.answers;

  const startEdit = () => cfg && setEdit(fromAnswers(cfg, a));

  const saveEdit = async () => {
    if (!cfg || !edit) return;
    const { errors, warnings } = validate(cfg, edit);
    if (errors.length) {
      setErrorFields(new Set(errors.map((e) => e.field)));
      showDialog('Check the round', errors.map((e) => e.text).join('\n'));
      return;
    }
    const go = async () => {
      const ok = await saveEditedRound(cfg, row.payload, edit);
      if (!ok) showDialog('Not changed', 'The round was sent in the meantime, so it can no longer be changed.');
      setEdit(null);
    };
    if (warnings.length) {
      showDialog('Check', warnings.map((w) => w.text).join('\n'), [
        { text: 'Fix', style: 'cancel' },
        { text: 'Save anyway', onPress: () => void go() },
      ]);
    } else {
      await go();
    }
  };

  const onDelete = () =>
    showDialog('Delete this round?', 'It has not been sent. This cannot be undone.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          const ok = await removeRound(row.id);
          if (!ok) showDialog('Not deleted', 'The round was sent in the meantime.');
          else router.back();
        },
      },
    ]);

  const scroll = [styles.scroll, { paddingBottom: insets.bottom + S.xl }];

  if (edit && cfg) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScreenHeader title="Edit round" onBack={() => setEdit(null)} />
        <ScrollView contentContainerStyle={scroll} keyboardShouldPersistTaps="handled">
          <RoundForm cfg={cfg} values={edit} set={set} errorFields={errorFields} />
          <RoundTotals cfg={cfg} values={edit} saveText="Save changes" onSave={() => void saveEdit()} otherText="Cancel" onOther={() => setEdit(null)} />
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const problem = row.lastError && row.state !== 'sent' && row.lastError !== row.serverStatus ? row.lastError : null;

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={dayName(String(a['Date'] ?? ''))} onBack={goBack} right={<StatePill row={row} sending={sending} />} />
      <ScrollView contentContainerStyle={scroll}>
        <View style={styles.hero}>
          <Text style={styles.time}>
            {String(a['Start'] ?? 'No start time')}{a['End'] ? ` to ${String(a['End'])}` : ''}
          </Text>
          <MetricColumns totals={totals(cfg, a)} dark />
        </View>

        {row.state === 'error' ? (
          <View style={styles.problem}>
            {row.serverStatus ? <Text style={styles.err}>Server: {row.serverStatus}</Text> : null}
            {problem ? <Text style={styles.err}>{problem}</Text> : null}
            {row.stored ? (
              <Text style={styles.help}>
                The sheet has this round but could not process it. Fix the problem in the sheet (clear the Processed cell on
                the Rounds sheet), then check the status again.
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button text={row.stored ? 'Check status again' : 'Send again'} icon="arrow-clockwise" kind="light"
                onPress={() => void retryRound(row.id)} />
            </View>
          </View>
        ) : null}

        <RoundAnswers cfg={cfg} answers={a} />

        {editable ? (
          <View style={styles.actions}>
            <Button text="Delete" icon="trash" kind="danger" onPress={onDelete} />
            {cfg ? <Button text="Edit" icon="note-pencil" kind="primary" onPress={startEdit} /> : null}
          </View>
        ) : null}

        <View style={styles.foot}>
          {row.state !== 'error' && row.serverStatus ? <Text style={styles.meta}>Server: {row.serverStatus}</Text> : null}
          {row.state === 'pending' && problem ? <Text style={styles.meta}>Last try: {problem}</Text> : null}
          <Text style={styles.meta}>
            Saved {fmt(row.createdAt)}{row.sentAt ? ` · sent ${fmt(row.sentAt)}` : ''} · tries {row.attempts}
          </Text>
          <Text style={styles.meta} selectable>ID {row.id}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function fmt(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md },
  hero: { backgroundColor: C.ink, borderRadius: R.card, padding: S.lg + 4, gap: S.lg },
  time: { fontSize: 17, color: C.onInkMuted, fontFamily: F.medium },
  problem: { backgroundColor: C.errorBg, borderRadius: R.card, padding: S.lg, gap: S.md },
  err: { fontSize: 15, lineHeight: 21, color: C.error, fontFamily: F.semibold },
  help: { fontSize: 14, lineHeight: 20, color: C.text, fontFamily: F.regular },
  actions: { flexDirection: 'row', gap: S.sm },
  foot: { paddingHorizontal: S.sm, gap: S.xs },
  meta: { fontSize: 13, lineHeight: 18, color: C.muted, fontFamily: F.regular },
  gone: { padding: S.xl, color: C.muted, textAlign: 'center', fontSize: 16, fontFamily: F.regular },
});
