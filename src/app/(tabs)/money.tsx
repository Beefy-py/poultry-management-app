// Money: start a sale, purchase or owner money entry, see who still has to pay, and the entries made on this phone.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { showDialog } from '@/components/Dialog';
import { Icon, type IconName } from '@/components/Icon';
import { StatePill } from '@/components/StatePill';
import { StatusBanner, WaitingBadge } from '@/components/StatusBanner';
import { Button, IconTile, ScreenHeader } from '@/components/ui';
import { refreshConfig, type UnpaidSale } from '@/config';
import { dayName } from '@/day';
import { type EntryRow, listEntries } from '@/db';
import { amountText, describeEntry, type EntryType, FORM_TITLE, type FormKind, saleKey } from '@/money';
import { markSalePaid } from '@/moneyQueue';
import { useAppState } from '@/store';
import { syncNow } from '@/sync';
import { C, F, R, S, TAB_BAR_SPACE } from '@/theme';

const FORMS: { kind: FormKind; icon: IconName; color: string; bg: string }[] = [
  { kind: 'sale', icon: 'coins', color: C.feed, bg: C.feedBg },
  { kind: 'purchase', icon: 'receipt', color: C.eggIcon, bg: C.eggBg },
  { kind: 'owner', icon: 'hand-coins', color: C.water, bg: C.waterBg },
];
const ICONS: Record<EntryType, IconName> = { sale: 'coins', paid: 'check-circle', expense: 'receipt', capex: 'receipt', owner: 'hand-coins' };
const SHOWN = 30;

export default function Money() {
  const lists = useAppState((s) => s.config?.money);
  const version = useAppState((s) => s.queueVersion);
  const [rows, setRows] = useState<EntryRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const load = useCallback(() => { void listEntries().then(setRows); }, []);
  useEffect(load, [version, load]);
  useFocusEffect(load);

  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await syncNow(true);
      await refreshConfig();
    } catch (e: any) {
      setRefreshError(`Lists not refreshed: ${String(e?.message ?? e)}`);
    } finally {
      setRefreshing(false);
    }
  };

  // a sale marked as paid here is off the list at once, also offline
  const marked = new Set(rows.filter((r) => r.payload.type === 'paid' && r.state === 'pending').map((r) => saleKey(r.payload.data)));
  const unpaid = (lists?.unpaid ?? []).filter((s) => !marked.has(saleKey(s)));
  const owed = { srd: unpaid.reduce((t, s) => t + s.srd, 0), usd: unpaid.reduce((t, s) => t + s.usd, 0) };

  const onPaid = (s: UnpaidSale) =>
    showDialog('Mark as paid?', `${s.quantity} × ${s.item}, ${amountText(s)}${s.customer ? `\n${s.customer}` : ''}, ${dayName(s.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Paid', onPress: () => void markSalePaid(s) },
    ]);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Money" right={<WaitingBadge />} />
      <StatusBanner />
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[C.ink]} />}>
        {lists ? (
          <View style={styles.forms}>
            {FORMS.map((f) => (
              <Pressable key={f.kind} style={({ pressed }) => [styles.form, pressed && styles.pressed]} accessibilityRole="button"
                accessibilityLabel={`New ${FORM_TITLE[f.kind].toLowerCase()}`} onPress={() => router.push({ pathname: '/money/new', params: { kind: f.kind } })}>
                <IconTile icon={f.icon} color={f.color} bg={f.bg} size={48} />
                <Text style={styles.formText} maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit>{FORM_TITLE[f.kind]}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.h}>No money lists yet</Text>
            <Text style={styles.text}>
              Sales and purchases need the new version of the Apps Script. Once it is deployed, refresh the lists while online.
            </Text>
            <View style={styles.row}><Button text="Refresh lists" kind="primary" busy={refreshing} onPress={() => void refresh()} /></View>
          </View>
        )}
        {refreshError ? <Text style={styles.err}>{refreshError}</Text> : null}

        {unpaid.length ? (
          <View style={styles.card}>
            <View style={styles.head}>
              <Text style={styles.h}>Not paid yet</Text>
              <Text style={styles.sum}>{amountText(owed)}</Text>
            </View>
            {unpaid.map((s, i) => (
              <View key={s.row} style={[styles.item, i === unpaid.length - 1 && styles.last]}>
                <View style={styles.grow}>
                  <Text style={styles.name}>{s.customer || 'No customer'}</Text>
                  <Text style={styles.sub}>{s.quantity} × {s.item} · {dayName(s.date)}</Text>
                  <Text style={styles.name}>{amountText(s)}</Text>
                </View>
                <Button text="Paid" icon="check" grow={false} onPress={() => onPaid(s)} />
              </View>
            ))}
          </View>
        ) : null}

        {rows.length ? (
          <View style={styles.card}>
            <Text style={styles.h}>Entered on this phone</Text>
            {rows.slice(0, SHOWN).map((r, i, all) => <Entry key={r.id} row={r} last={i === all.length - 1} />)}
          </View>
        ) : lists ? (
          <Text style={styles.none}>Entries saved here show up with their send status.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Entry({ row, last }: { row: EntryRow; last: boolean }) {
  const sending = useAppState((s) => s.sendingId === row.id);
  const { type, data } = row.payload;
  const { title, sub } = describeEntry(type, data);
  return (
    <Pressable style={({ pressed }) => [styles.item, last && styles.last, pressed && styles.pressed]} accessibilityRole="button"
      onPress={() => router.push({ pathname: '/money/[id]', params: { id: row.id } })}>
      <Icon name={ICONS[type]} size={20} color={C.muted} />
      <View style={styles.grow}>
        <Text style={styles.name} numberOfLines={1}>{title}</Text>
        <Text style={styles.sub} numberOfLines={1}>{[dayName(String(data.date)), sub].filter(Boolean).join(' · ')}</Text>
        {row.state === 'error' ? <Text style={styles.err} numberOfLines={2}>{row.lastError}</Text> : null}
      </View>
      <View style={styles.right}>
        <Text style={styles.name}>{amountText(data)}</Text>
        <StatePill row={row} sending={sending} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: S.md, gap: S.md, paddingBottom: TAB_BAR_SPACE + S.xl },
  forms: { flexDirection: 'row', gap: S.sm },
  form: { flex: 1, backgroundColor: C.card, borderRadius: 24, paddingVertical: S.lg, paddingHorizontal: S.sm, alignItems: 'center', gap: S.md },
  formText: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  pressed: { opacity: 0.7 },
  card: { backgroundColor: C.card, borderRadius: R.card, paddingHorizontal: S.lg, paddingTop: S.lg, paddingBottom: S.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: S.md },
  h: { fontSize: 19, letterSpacing: -0.4, color: C.text, fontFamily: F.semibold },
  sum: { fontSize: 17, color: C.warn, fontFamily: F.semibold },
  text: { fontSize: 15, lineHeight: 21, color: C.muted, marginTop: S.sm, fontFamily: F.regular },
  row: { flexDirection: 'row', marginVertical: S.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.md, borderBottomWidth: 1, borderBottomColor: C.line },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: S.xs },
  name: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  sub: { fontSize: 14, color: C.muted, fontFamily: F.regular },
  err: { fontSize: 14, lineHeight: 19, color: C.error, fontFamily: F.medium },
  none: { fontSize: 14, color: C.muted, textAlign: 'center', padding: S.md, fontFamily: F.regular },
});
