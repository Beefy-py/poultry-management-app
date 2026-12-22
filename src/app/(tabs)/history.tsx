// History: eggs of the last week, then all rounds on the phone by day, newest first, with their send status.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { EggWeek } from '@/components/EggWeek';
import { Icon } from '@/components/Icon';
import { MetricRow } from '@/components/Metrics';
import { StatePill } from '@/components/StatePill';
import { StatusBanner, WaitingBadge } from '@/components/StatusBanner';
import { IconTile, ScreenHeader } from '@/components/ui';
import { dayName } from '@/day';
import { listRounds, type RoundRow } from '@/db';
import { useAppState } from '@/store';
import { syncNow } from '@/sync';
import { C, F, R, S, TAB_BAR_SPACE } from '@/theme';
import { short, totals } from '@/totals';

const dateOf = (r: RoundRow) => String(r.payload.answers['Date'] ?? r.createdAt.slice(0, 10));
const startOf = (r: RoundRow) => String(r.payload.answers['Start'] ?? '');

function byDay(rows: RoundRow[]): { date: string; eggs: number; data: RoundRow[] }[] {
  const days = new Map<string, RoundRow[]>();
  for (const r of rows) days.set(dateOf(r), [...(days.get(dateOf(r)) ?? []), r]);
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, data]) => ({
      date,
      eggs: data.reduce((s, r) => s + totals(null, r.payload.answers).eggs, 0),
      data: data.sort((a, b) => startOf(b).localeCompare(startOf(a))),
    }));
}

export default function History() {
  const [rows, setRows] = useState<RoundRow[] | null>(null);
  const version = useAppState((s) => s.queueVersion);
  const syncing = useAppState((s) => s.syncing);

  const load = useCallback(() => { void listRounds().then(setRows); }, []);
  useEffect(load, [version, load]);
  useFocusEffect(load);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="History" right={<WaitingBadge />} />
      <StatusBanner />
      <SectionList
        sections={byDay(rows ?? [])}
        keyExtractor={(r) => r.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow(true)} colors={[C.ink]} />}
        ListHeaderComponent={<EggWeek rows={rows ?? []} />}
        ListEmptyComponent={rows ? (
          <View style={styles.empty}>
            <IconTile icon="clock-counter-clockwise" color={C.text} bg={C.inset} size={56} />
            <Text style={styles.emptyTitle}>No rounds yet</Text>
            <Text style={styles.emptyText}>Saved rounds show up here with their send status.</Text>
          </View>
        ) : undefined}
        renderSectionHeader={({ section }) => (
          <View style={styles.dayHead}>
            <Text style={styles.day} accessibilityRole="header">{dayName(section.date)}</Text>
            {section.eggs ? <Text style={styles.dayEggs}>{short(section.eggs)} eggs</Text> : null}
          </View>
        )}
        renderItem={({ item }) => <RoundCard item={item} />}
      />
    </View>
  );
}

function RoundCard({ item }: { item: RoundRow }) {
  const cfg = useAppState((s) => s.config);
  const sending = useAppState((s) => s.sendingId === item.id);
  const a = item.payload.answers;
  const problem =
    item.state === 'error'
      ? item.lastError ?? item.serverStatus
      : item.state === 'pending' && item.lastError
        ? `Last try: ${item.lastError}`
        : null;
  return (
    <Pressable
      style={({ pressed }) => [styles.item, pressed && { opacity: 0.75, transform: [{ scale: 0.985 }] }]}
      onPress={() => router.push({ pathname: '/round/[id]', params: { id: item.id } })}
      accessibilityRole="button"
    >
      <View style={styles.top}>
        <Text style={styles.when}>
          {String(a['Start'] ?? 'No time')}
          {a['End'] ? <Text style={styles.end}> to {String(a['End'])}</Text> : null}
        </Text>
        <StatePill row={item} sending={sending} />
        <Icon name="caret-right" size={14} color={C.faint} />
      </View>
      <MetricRow totals={totals(cfg, a)} />
      {a['Medicine'] ? (
        <View style={styles.med}>
          <Icon name="pill" size={15} color={C.muted} />
          <Text style={styles.note}>{String(a['Medicine'])}</Text>
        </View>
      ) : null}
      {problem ? <Text style={item.state === 'error' ? styles.err : styles.note} numberOfLines={2}>{problem}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: S.md, paddingBottom: TAB_BAR_SPACE + S.xl },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: S.sm, paddingTop: S.xl, paddingBottom: S.md },
  day: { fontSize: 20, letterSpacing: -0.5, color: C.text, fontFamily: F.semibold },
  dayEggs: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  item: { backgroundColor: C.card, borderRadius: 24, padding: S.lg, gap: S.md, marginBottom: S.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
  when: { flex: 1, fontSize: 20, letterSpacing: -0.5, color: C.text, fontFamily: F.semibold },
  end: { fontSize: 15, letterSpacing: 0, color: C.muted, fontFamily: F.regular },
  med: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  err: { fontSize: 14, lineHeight: 19, color: C.error, fontFamily: F.medium },
  note: { flexShrink: 1, fontSize: 14, lineHeight: 19, color: C.muted, fontFamily: F.regular },
  empty: { padding: S.xl, backgroundColor: C.card, borderRadius: R.card, gap: S.md },
  emptyTitle: { fontSize: 24, letterSpacing: -0.6, color: C.text, fontFamily: F.semibold },
  emptyText: { fontSize: 16, lineHeight: 23, color: C.muted, fontFamily: F.regular },
});
