// History: all rounds on the phone, newest first, with their send status.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { StatePill } from '../../src/components/StatePill';
import { StatusBanner } from '../../src/components/StatusBanner';
import { listRounds, type RoundRow } from '../../src/db';
import { useAppState } from '../../src/store';
import { syncNow } from '../../src/sync';
import { C, S } from '../../src/theme';

export default function History() {
  const [rows, setRows] = useState<RoundRow[]>([]);
  const version = useAppState((s) => s.queueVersion);
  const sendingId = useAppState((s) => s.sendingId);
  const syncing = useAppState((s) => s.syncing);

  const load = useCallback(() => { void listRounds().then(setRows); }, []);
  useEffect(load, [version, load]);
  useFocusEffect(load);

  return (
    <View style={{ flex: 1 }}>
      <StatusBanner />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow(true)} colors={[C.primary]} />}
        ListEmptyComponent={<Text style={styles.empty}>No rounds yet.</Text>}
        renderItem={({ item }) => {
          const a = item.payload.answers;
          const when = `${a['Date'] ?? item.createdAt.slice(0, 10)}  ${a['Start'] ?? ''}${a['End'] ? `–${a['End']}` : ''}`;
          const problem =
            item.state === 'error'
              ? item.lastError ?? item.serverStatus
              : item.state === 'pending' && item.lastError
                ? `Last try: ${item.lastError}`
                : null;
          return (
            <Pressable style={styles.item} onPress={() => router.push({ pathname: '/round/[id]', params: { id: item.id } })}>
              <View style={styles.top}>
                <Text style={styles.when}>{when}</Text>
                <StatePill row={item} sending={sendingId === item.id} />
              </View>
              <Text style={styles.summary}>{item.summary}</Text>
              {problem ? <Text style={item.state === 'error' ? styles.err : styles.note} numberOfLines={2}>{problem}</Text> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: S.md, gap: S.sm },
  item: { backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border, padding: S.md, gap: S.xs },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  when: { fontSize: 15, fontWeight: '700', color: C.text },
  summary: { fontSize: 14, color: C.text },
  err: { fontSize: 13, color: C.error },
  note: { fontSize: 12, color: C.muted },
  empty: { textAlign: 'center', color: C.muted, marginTop: 48 },
});
