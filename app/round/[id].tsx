// One round: status and answers. A round the server does not have yet can be edited or deleted;
// once sent it is read-only.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RoundForm } from '../../src/components/RoundForm';
import { StatePill } from '../../src/components/StatePill';
import { getRound, type RoundRow } from '../../src/db';
import { removeRound, retryRound, saveEditedRound } from '../../src/queue';
import { type FormValues, fromAnswers, validate } from '../../src/round';
import { useAppState } from '../../src/store';
import { C, S } from '../../src/theme';

export default function RoundDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cfg = useAppState((s) => s.config);
  const sendingId = useAppState((s) => s.sendingId);
  const version = useAppState((s) => s.queueVersion);
  const [row, setRow] = useState<RoundRow | null | undefined>(undefined);
  const [edit, setEdit] = useState<FormValues | null>(null);
  const [errorFields, setErrorFields] = useState<Set<string>>(new Set());

  useEffect(() => { void getRound(String(id)).then(setRow); }, [id, version]);

  const set = useCallback((f: string, v: string | string[]) => {
    setEdit((e) => (e ? { ...e, [f]: v } : e));
  }, []);

  if (row === undefined) return null;
  if (row === null) {
    return <Text style={styles.gone}>This round is no longer on the phone.</Text>;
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
      Alert.alert('Check the round', errors.map((e) => e.text).join('\n'));
      return;
    }
    const go = async () => {
      const ok = await saveEditedRound(cfg, row.payload, edit);
      if (!ok) Alert.alert('Not changed', 'The round was sent in the meantime, so it can no longer be changed.');
      setEdit(null);
    };
    if (warnings.length) {
      Alert.alert('Check', warnings.map((w) => w.text).join('\n'), [
        { text: 'Fix', style: 'cancel' },
        { text: 'Save anyway', onPress: () => void go() },
      ]);
    } else {
      await go();
    }
  };

  const onDelete = () =>
    Alert.alert('Delete this round?', 'It has not been sent. This cannot be undone.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          const ok = await removeRound(row.id);
          if (!ok) Alert.alert('Not deleted', 'The round was sent in the meantime.');
          else router.back();
        },
      },
    ]);

  if (edit && cfg) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <Stack.Screen options={{ title: 'Edit round' }} />
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <RoundForm cfg={cfg} values={edit} set={set} errorFields={errorFields} />
          <View style={styles.actions}>
            <Btn text="Cancel" onPress={() => setEdit(null)} />
            <Btn text="Save changes" primary onPress={() => void saveEdit()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  const fieldOrder = cfg?.fields ?? Object.keys(a);
  const keys = [...fieldOrder.filter((k) => k in a), ...Object.keys(a).filter((k) => !fieldOrder.includes(k))];

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.card}>
        <View style={styles.top}>
          <Text style={styles.title}>{String(a['Date'] ?? '')} {String(a['Start'] ?? '')}</Text>
          <StatePill row={row} sending={sending} />
        </View>
        <Text style={styles.summary}>{row.summary}</Text>
        {row.serverStatus ? <Text style={row.state === 'error' ? styles.err : styles.meta}>Server: {row.serverStatus}</Text> : null}
        {row.lastError && row.state !== 'sent' && row.lastError !== row.serverStatus ? (
          <Text style={row.state === 'error' ? styles.err : styles.meta}>
            {row.state === 'pending' ? 'Last try: ' : ''}{row.lastError}
          </Text>
        ) : null}
        <Text style={styles.meta}>Saved {fmt(row.createdAt)}{row.sentAt ? ` · sent ${fmt(row.sentAt)}` : ''} · tries {row.attempts}</Text>
        <Text style={styles.meta} selectable>ID {row.id}</Text>
      </View>

      <View style={styles.card}>
        {keys.map((k) => (
          <View key={k} style={styles.kv}>
            <Text style={styles.k}>{k}</Text>
            <Text style={styles.v}>{Array.isArray(a[k]) ? (a[k] as string[]).join(', ') : String(a[k])}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        {editable ? (
          <>
            <Btn text="Delete" danger onPress={onDelete} />
            {cfg ? <Btn text="Edit" primary onPress={startEdit} /> : null}
          </>
        ) : null}
      </View>
      {row.state === 'error' ? (
        <View style={styles.actions}>
          <Btn
            text={row.stored ? 'Check status again' : 'Send again'}
            onPress={() => void retryRound(row.id)}
          />
        </View>
      ) : null}
      {row.state === 'error' && row.stored ? (
        <Text style={styles.meta}>
          The sheet has this round but could not process it. Fix the problem in the sheet (clear the Processed cell on
          the Rounds sheet), then check the status again.
        </Text>
      ) : null}
    </ScrollView>
  );
}

function fmt(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function Btn({ text, onPress, primary, danger }: { text: string; onPress: () => void; primary?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.btn, primary && styles.btnPrimary, danger && styles.btnDanger]}>
      <Text style={[styles.btnText, primary && { color: C.primaryText }, danger && { color: C.error }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: S.md, gap: S.md, paddingBottom: 48 },
  card: { backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: S.lg, gap: S.sm },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: C.text },
  summary: { fontSize: 15, color: C.text },
  meta: { fontSize: 12, color: C.muted },
  err: { fontSize: 14, color: C.error, backgroundColor: C.errorBg, padding: S.sm, borderRadius: 6 },
  kv: { flexDirection: 'row', gap: S.md, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  k: { width: 130, fontSize: 13, color: C.muted },
  v: { flex: 1, fontSize: 14, color: C.text },
  actions: { flexDirection: 'row', gap: S.md },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, alignItems: 'center' },
  btnPrimary: { backgroundColor: C.primary, borderColor: C.primary },
  btnDanger: { borderColor: C.error },
  btnText: { fontSize: 16, fontWeight: '700', color: C.primary },
  gone: { padding: S.xl, color: C.muted, textAlign: 'center' },
});
