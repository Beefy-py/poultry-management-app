// Settings: backend URL and token (SecureStore), test connection, refresh lists, send now, versions.
import * as Application from 'expo-application';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { fetchConfig, RejectedError } from '../../src/api';
import { StatusBanner } from '../../src/components/StatusBanner';
import { refreshConfig, saveConfig } from '../../src/config';
import { getCredentials, saveCredentials, validateUrl } from '../../src/settings';
import { setState, useAppState } from '../../src/store';
import { syncNow } from '../../src/sync';
import { C, S } from '../../src/theme';

export default function Settings() {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const cfg = useAppState((s) => s.config);
  const pending = useAppState((s) => s.pending);
  const errors = useAppState((s) => s.errors);
  const lastSyncAt = useAppState((s) => s.lastSyncAt);
  const online = useAppState((s) => s.online);

  useEffect(() => {
    void getCredentials().then((c) => {
      if (c) { setUrl(c.url); setToken(c.token); }
    });
  }, []);

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setResult(null);
    try {
      setResult({ ok: true, text: await fn() });
    } catch (e: any) {
      const msg = e instanceof RejectedError ? `Server: ${e.serverError}` : String(e?.message ?? e);
      setResult({ ok: false, text: msg });
    } finally {
      setBusy(null);
    }
  };

  const describe = (c: { version: string; feedLines: unknown[]; tanks: unknown[]; cells: unknown[] }) =>
    `Lists from ${c.version}: ${c.feedLines.length} feed lines, ${c.tanks.length} tanks, ${c.cells.length} cells.`;

  const onTest = () =>
    run('test', async () => {
      const bad = validateUrl(url);
      if (bad) throw new Error(bad);
      if (!token.trim()) throw new Error('Token is empty');
      const creds = { url: url.trim(), token: token.trim() };
      const c = await fetchConfig(creds); // only saved when it works
      await saveCredentials(creds);
      await saveConfig(c);
      setState({ syncIssue: null });
      void syncNow(true);
      return `Connected and saved. ${describe(c)}`;
    });

  const onSaveOnly = () => {
    const bad = validateUrl(url);
    if (bad) return Alert.alert('URL', bad);
    if (!token.trim()) return Alert.alert('Token', 'Token is empty');
    void saveCredentials({ url, token }).then(() => {
      setState({ syncIssue: null });
      setResult({ ok: true, text: 'Saved (not tested).' });
    });
  };

  const onRefresh = () => run('refresh', async () => describe(await refreshConfig()));

  const onSend = () =>
    run('send', async () => {
      await syncNow(true);
      return 'Send finished. See History for each round.';
    });

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <StatusBanner />
      <View style={styles.wrap}>
        <View style={styles.card}>
          <Text style={styles.h}>Backend</Text>
          <Text style={styles.label}>Web app URL</Text>
          <TextInput
            style={styles.input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false}
            keyboardType="url" placeholder="https://script.google.com/macros/s/…/exec" placeholderTextColor={C.muted}
          />
          <Text style={styles.label}>Token</Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]} value={token} onChangeText={setToken} autoCapitalize="none"
              autoCorrect={false} secureTextEntry={!showToken} placeholder="APP_TOKEN from setupApp" placeholderTextColor={C.muted}
            />
            <Pressable style={styles.small} onPress={() => setShowToken(!showToken)}>
              <Text style={styles.smallText}>{showToken ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Btn text="Save" onPress={onSaveOnly} />
            <Btn text="Test connection" primary busy={busy === 'test'} onPress={() => void onTest()} />
          </View>
          {result ? <Text style={result.ok ? styles.ok : styles.err}>{result.text}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.h}>Data</Text>
          <Btn text="Refresh lists" busy={busy === 'refresh'} onPress={() => void onRefresh()} />
          <Btn text={`Send now${pending ? ` (${pending} waiting)` : ''}`} busy={busy === 'send'} onPress={() => void onSend()} />
          <Info k="Network" v={online === null ? 'unknown' : online ? 'online' : 'offline'} />
          <Info k="Waiting" v={String(pending)} />
          <Info k="Errors" v={String(errors)} />
          <Info k="Last send run" v={lastSyncAt ? new Date(lastSyncAt).toLocaleString() : '–'} />
          <Info k="Lists version" v={cfg?.version ?? 'none yet'} />
          <Info k="Time zone (sheet)" v={cfg?.timeZone ?? '–'} />
        </View>

        <View style={styles.card}>
          <Text style={styles.h}>App</Text>
          <Info k="Version" v={`${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`} />
          <Info k="Package" v={Application.applicationId ?? '?'} />
        </View>
      </View>
    </ScrollView>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.info}>
      <Text style={styles.k}>{k}</Text>
      <Text style={styles.v}>{v}</Text>
    </View>
  );
}

function Btn({ text, onPress, primary, busy }: { text: string; onPress: () => void; primary?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={[styles.btn, primary && styles.btnPrimary, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color={primary ? C.primaryText : C.primary} /> : (
        <Text style={[styles.btnText, primary && { color: C.primaryText }]}>{text}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: S.md, gap: S.md },
  card: { backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: S.lg, gap: S.sm },
  h: { fontSize: 17, fontWeight: '700', color: C.text },
  label: { fontSize: 13, color: C.muted, fontWeight: '600', marginTop: S.xs },
  input: {
    minHeight: 44, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: S.md, fontSize: 15,
    color: C.text, backgroundColor: C.card,
  },
  row: { flexDirection: 'row', gap: S.sm, alignItems: 'center' },
  small: { paddingHorizontal: S.md, height: 44, justifyContent: 'center' },
  smallText: { color: C.primary, fontWeight: '700' },
  btn: { flex: 1, minHeight: 46, paddingHorizontal: S.md, borderRadius: 10, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: C.primary, borderColor: C.primary },
  btnText: { fontSize: 15, fontWeight: '700', color: C.primary },
  ok: { color: C.primary, backgroundColor: C.okBg, padding: S.sm, borderRadius: 6 },
  err: { color: C.error, backgroundColor: C.errorBg, padding: S.sm, borderRadius: 6 },
  info: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  k: { color: C.muted, fontSize: 13 },
  v: { color: C.text, fontSize: 13, flexShrink: 1, textAlign: 'right' },
});
