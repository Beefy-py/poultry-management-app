// One water tank: a drawing of the tank next to two horizontal pickers ("empty", "¼ to 1st", … "4th").
// Tap the chosen level again to clear it.
import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import type { TankLevel } from '../config';
import { C, F, R, S } from '../theme';

const ITEM_W = 78;

type TankProps = {
  name: string;
  levels: TankLevel[];
  before: string;
  after: string;
  onBefore: (v: string) => void;
  onAfter: (v: string) => void;
};

export function TankCard({ name, levels, before, after, onBefore, onAfter }: TankProps) {
  const lit = (label: string) => levels.find((l) => l.label === label)?.litres ?? 0;
  const added = after ? Math.max(0, Math.round((lit(after) - lit(before)) * 100) / 100) : 0;
  return (
    <View style={styles.tank}>
      <View style={styles.head}>
        <Text style={styles.name}>{name}</Text>
        <Text style={[styles.added, !added && { color: C.faint }]}>{added ? `+${added} L` : 'not filled'}</Text>
      </View>
      <View style={styles.cols}>
        <TankGauge levels={levels} before={lit(before)} after={lit(after)} />
        <View style={styles.pickers}>
          <LevelPicker name={`${name} before`} label="Before" levels={levels} value={before} onChange={onBefore} />
          <LevelPicker name={`${name} after`} label="After" levels={levels} value={after} onChange={onAfter} />
        </View>
      </View>
    </View>
  );
}

/** Pale blue = water that was there, solid blue = water added. The ticks are the whole marks (1st, 2nd, …). */
export function TankGauge({ levels, before, after }: { levels: TankLevel[]; before: number; after: number }) {
  const max = Math.max(...levels.map((l) => l.litres), 0.1);
  const pct = (l: number) => `${Math.min(100, (l / max) * 100)}%` as const;
  const marks = levels.filter((l) => /^\d+(st|nd|rd|th)$/.test(l.label) && l.litres < max);
  return (
    <View style={styles.gauge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { height: pct(after), backgroundColor: C.water }]} />
      <View style={[styles.fill, { height: pct(before), backgroundColor: C.waterSoft }]} />
      {marks.map((m) => <View key={m.label} style={[styles.mark, { bottom: pct(m.litres) }]} />)}
    </View>
  );
}

function LevelPicker({ name, label, levels, value, onChange }: {
  name: string; label: string; levels: TankLevel[]; value: string; onChange: (v: string) => void;
}) {
  const ref = useRef<ScrollViewInstance>(null);
  const shown = useRef(false);
  const idx = levels.findIndex((l) => l.label === value);

  // keep the chosen level in view (e.g. when opening a saved round)
  useEffect(() => {
    if (idx > 1) ref.current?.scrollTo({ x: (idx - 1) * (ITEM_W + S.xs), animated: shown.current });
    shown.current = true;
  }, [idx]);

  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.bleed}>
        {levels.map((l) => {
          const on = l.label === value;
          return (
            <Pressable
              key={l.label}
              onPress={() => onChange(on ? '' : l.label)}
              style={({ pressed }) => [styles.item, on && styles.on, pressed && { opacity: 0.7 }]}
              accessibilityRole="radio"
              accessibilityLabel={`${name}: ${l.label}, ${l.litres} litres`}
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.text, on && { color: C.onInk }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{l.label}</Text>
              <Text style={[styles.sub, on && { color: C.onInkMuted }]} maxFontSizeMultiplier={1.15}>{l.litres} L</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tank: { backgroundColor: C.inset, borderRadius: R.panel, padding: S.lg, gap: S.md, overflow: 'hidden' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontSize: 17, letterSpacing: -0.3, color: C.text, fontFamily: F.semibold },
  added: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  cols: { flexDirection: 'row', gap: S.lg },
  gauge: { width: 48, borderRadius: 14, backgroundColor: C.card, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  mark: { position: 'absolute', right: 0, width: 12, height: 2, backgroundColor: 'rgba(20, 23, 28, 0.22)' },
  pickers: { flex: 1, gap: S.md },
  block: { gap: 6 },
  label: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  bleed: { marginRight: -S.lg }, // scrolls out under the panel edge
  row: { gap: S.xs, paddingRight: S.lg },
  item: { width: ITEM_W, height: 54, borderRadius: R.field, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', gap: 1 },
  on: { backgroundColor: C.ink },
  text: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  sub: { fontSize: 12, color: C.muted, fontFamily: F.regular },
});
