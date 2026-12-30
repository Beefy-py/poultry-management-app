// Settings: backend URL and token (SecureStore), test connection, refresh lists, send now, versions.
import * as Application from 'expo-application';
import { type ReactNode, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchConfig, RejectedError } from '@/api';
import { showDialog } from '@/components/Dialog';
import { Icon, type IconName } from '@/components/Icon';
import { Field } from '@/components/Section';
import { Pill } from '@/components/StatePill';
import { StatusBanner, WaitingBadge } from '@/components/StatusBanner';
import { Button, IconTile, InfoRow, Input, ScreenHeader } from '@/components/ui';
import { refreshConfig, saveConfig } from '@/config';
import { getCredentials, saveCredentials, validateUrl } from '@/settings';
import { setState, useAppState } from '@/store';
import { syncNow } from '@/sync';
import { C, F, R, S, TAB_BAR_SPACE } from '@/theme';

export default function Settings() {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; from: 'backend' | 'data' } | null>(null);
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
    const from = label === 'test' ? 'backend' : 'data'; // shown in the card whose button was pressed
    setBusy(label);
    setResult(null);
    try {
      setResult({ ok: true, text: await fn(), from });
    } catch (e: any) {
      const msg = e instanceof RejectedError ? `Server: ${e.serverError}` : String(e?.message ?? e);
      setResult({ ok: false, text: msg, from });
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
    if (bad) return showDialog('URL', bad);
    if (!token.trim()) return showDialog('Token', 'Token is empty');
    void saveCredentials({ url, token }).then(() => {
      setState({ syncIssue: null });
      setResult({ ok: true, text: 'Saved (not tested).', from: 'backend' });
    });
  };

  const onRefresh = () => run('refresh', async () => describe(await refreshConfig()));

  const onSend = () =>
    run('send', async () => {
      await syncNow(true);
      return 'Send finished. See Money and History for each entry.';
    });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <ScreenHeader title="Settings" right={<WaitingBadge />} />
      <StatusBanner />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Card icon="plugs-connected" title="Backend">
          <Field label="Web app URL">
            <Input tone="card" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url"
              placeholder="https://script.google.com/macros/s/…/exec" accessibilityLabel="Web app URL" />
          </Field>
          <Field label="Token">
            <View>
              <Input tone="card" style={styles.token} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false}
                secureTextEntry={!showToken} placeholder="APP_TOKEN from setupApp" accessibilityLabel="Token" />
              <Pressable style={styles.eye} onPress={() => setShowToken(!showToken)} accessibilityRole="button"
                accessibilityLabel={showToken ? 'Hide token' : 'Show token'}>
                <Icon name={showToken ? 'eye-slash' : 'eye'} size={20} color={C.muted} />
              </Pressable>
            </View>
          </Field>
          <View style={styles.row}>
            <Button text="Save" grow={false} onPress={onSaveOnly} />
            <Button text="Test connection" kind="primary" busy={busy === 'test'} onPress={() => void onTest()} />
          </View>
          {result && result.from === 'backend' ? <Result {...result} /> : null}
        </Card>

        <Card icon="list-checks" title="Data">
          <View>
            <InfoRow k="Network" v={online === null ? 'unknown' : (
              <Pill text={online ? 'Online' : 'Offline'} bg={online ? C.okBg : C.inset} fg={online ? C.ok : C.muted} />
            )} />
            <InfoRow k="Waiting" v={String(pending)} />
            <InfoRow k="Errors" v={String(errors)} />
            <InfoRow k="Last send run" v={lastSyncAt ? new Date(lastSyncAt).toLocaleString() : '–'} />
            <InfoRow k="Lists version" v={cfg?.version ?? 'none yet'} />
            <InfoRow k="Time zone (sheet)" v={cfg?.timeZone ?? '–'} last />
          </View>
          <View style={styles.row}>
            <Button text="Refresh lists" busy={busy === 'refresh'} onPress={() => void onRefresh()} />
            <Button text={`Send now${pending ? ` (${pending})` : ''}`} kind="primary" busy={busy === 'send'} onPress={() => void onSend()} />
          </View>
          {result && result.from === 'data' ? <Result {...result} /> : null}
        </Card>

        <Card icon="device-mobile" title="App">
          <View>
            <InfoRow k="Version" v={`${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`} />
            <InfoRow k="Package" v={Application.applicationId ?? '?'} last />
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Card({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <IconTile icon={icon} color={C.text} bg={C.inset} />
        <Text style={styles.h}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Result({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View style={[styles.result, { backgroundColor: ok ? C.okBg : C.errorBg }]} accessibilityLiveRegion="polite">
      <Icon name={ok ? 'check-circle' : 'warning'} size={18} color={ok ? C.ok : C.error} />
      <Text style={[styles.resultText, { color: ok ? C.ok : C.error }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md, paddingBottom: TAB_BAR_SPACE + S.xl },
  card: { backgroundColor: C.card, borderRadius: R.card, padding: S.lg, gap: S.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  h: { fontSize: 19, letterSpacing: -0.4, color: C.text, fontFamily: F.semibold },
  row: { flexDirection: 'row', gap: S.sm },
  token: { paddingRight: 56 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 52, alignItems: 'center', justifyContent: 'center' },
  result: { flexDirection: 'row', gap: S.sm, padding: S.md, borderRadius: R.field },
  resultText: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: F.medium },
});
