// Root: loads the fonts, opens the database, loads the cached config, starts the sync triggers.
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { DialogHost } from '@/components/Dialog';
import { loadCachedConfig } from '@/config';
import { getDb } from '@/db';
import { startSync } from '@/sync';
import { C, F } from '@/theme';

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fonts, fontError] = useFonts({
    [F.regular]: require('@/assets/fonts/Geist_400Regular.ttf'),
    [F.medium]: require('@/assets/fonts/Geist_500Medium.ttf'),
    [F.semibold]: require('@/assets/fonts/Geist_600SemiBold.ttf'),
    'Icons-Fill': require('@/assets/fonts/Icons-Fill.ttf'),
    'Icons-Bold': require('@/assets/fonts/Icons-Bold.ttf'),
  });

  useEffect(() => {
    let stop: (() => void) | undefined;
    (async () => {
      try {
        await getDb();
        await loadCachedConfig();
        setReady(true);
        stop = startSync();
      } catch (e: any) {
        setError(String(e?.message ?? e));
      }
    })();
    return () => stop?.();
  }, []);

  if (!ready || (!fonts && !fontError)) { // a font that won't load must not lock the app
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.err}>Storage could not be opened: {error}</Text> : <ActivityIndicator color={C.ink} />}
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="round/[id]" />
        <Stack.Screen name="money/new" />
        <Stack.Screen name="money/[id]" />
      </Stack>
      <DialogHost />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: C.bg },
  err: { color: C.error, textAlign: 'center' },
});
