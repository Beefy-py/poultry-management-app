// Eggs per day over the last seven days, from the rounds saved on this phone. Tap a day to read its number.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoundRow } from '../db';
import { todayStr } from '../round';
import { C, F, R, S } from '../theme';
import { short, totals } from '../totals';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BAR_H = 96;

export function EggWeek({ rows }: { rows: RoundRow[] }) {
  'use no memo'; // "today" has to be read again on every render
  const [picked, setPicked] = useState<string | null>(null);
  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i, 12);
    const iso = todayStr(d);
    const eggs = rows.reduce((s, r) => (r.payload.answers['Date'] === iso ? s + totals(null, r.payload.answers).eggs : s), 0);
    return { iso, name: DAYS[d.getDay()], eggs };
  });
  const sum = days.reduce((s, d) => s + d.eggs, 0);
  if (!sum) return null;
  const max = Math.max(...days.map((d) => d.eggs));
  const chosen = days.some((d) => d.iso === picked) ? picked : days[6].iso;

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Eggs, last 7 days</Text>
      <Text style={styles.total} maxFontSizeMultiplier={1.2}>{short(sum)}</Text>
      <View style={styles.plot}>
        {days.map((d) => {
          const on = d.iso === chosen;
          return (
            <Pressable
              key={d.iso}
              style={styles.slot}
              onPress={() => setPicked(d.iso)}
              accessibilityRole="button"
              accessibilityLabel={`${d.name}: ${short(d.eggs)} eggs`}
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.tip, on && styles.tipOn]}>
                <Text style={[styles.tipText, on && { color: C.onInk }]} maxFontSizeMultiplier={1.1}>{on ? short(d.eggs) : ''}</Text>
              </View>
              <View
                style={[
                  styles.bar,
                  { height: d.eggs ? Math.max(8, (d.eggs / max) * BAR_H) : 4, backgroundColor: d.eggs ? (on ? C.egg : '#FAD48F') : C.line },
                  !d.eggs && { borderRadius: 2 },
                ]}
              />
              <Text style={[styles.day, on && { color: C.text, fontFamily: F.semibold }]} maxFontSizeMultiplier={1.1}>{d.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.note}>Rounds on this phone, without damaged eggs</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.card, padding: S.lg + 4 },
  label: { fontSize: 15, color: C.muted, fontFamily: F.medium },
  total: { fontSize: 44, lineHeight: 52, letterSpacing: -1.8, color: C.text, fontFamily: F.medium },
  plot: { flexDirection: 'row', height: BAR_H + 60, marginTop: S.sm },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  tip: { minWidth: 34, height: 24, borderRadius: 12, paddingHorizontal: 9, justifyContent: 'center', alignItems: 'center', marginBottom: 5 },
  tipOn: { backgroundColor: C.ink },
  tipText: { fontSize: 13, color: C.text, fontFamily: F.semibold },
  bar: { width: 30, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  day: { fontSize: 13, color: C.muted, marginTop: S.sm, fontFamily: F.regular },
  note: { fontSize: 13, color: C.muted, marginTop: S.md, fontFamily: F.regular },
});
