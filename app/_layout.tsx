// Root: opens the database, loads the cached config, starts the sync triggers.
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { loadCachedConfig } from '../src/config';
import { getDb } from '../src/db';
import { startSync } from '../src/sync';
import { C } from '../src/theme';

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (!ready) {
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.err}>Storage could not be opened: {error}</Text> : <ActivityIndicator color={C.primary} />}
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.card },
          headerTintColor: C.primary,
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="round/[id]" options={{ title: 'Round' }} />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: C.bg },
  err: { color: C.error, textAlign: 'center' },
});
