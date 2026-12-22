// Cage-shaped grid of cells: rows T1 (top) … T3, left side L1–L4 | right side R1–R4.
// Cells that don't fit the T#-L#/R# pattern (e.g. "Separate cage") are listed below. Tap toggles.
// Without onChange it only shows the cells.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, R, S } from '../theme';

type Props = {
  cells: string[];
  value: string[];
  onChange?: (v: string[]) => void;
};

const PATTERN = /^T(\d+)-([LR])(\d+)$/;
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export function CellGrid({ cells, value, onChange }: Props) {
  const on = new Set(value);
  const toggle = onChange && ((c: string) => {
    const next = new Set(on);
    if (next.has(c)) next.delete(c);
    else next.add(c);
    onChange(cells.filter((x) => next.has(x))); // keep config order
  });

  const tiers = new Map<number, { L: Map<number, string>; R: Map<number, string> }>();
  const extra: string[] = [];
  let maxL = 0, maxR = 0;
  for (const c of cells) {
    const m = c.match(PATTERN);
    if (!m) { extra.push(c); continue; }
    const t = Number(m[1]), side = m[2] as 'L' | 'R', n = Number(m[3]);
    if (!tiers.has(t)) tiers.set(t, { L: new Map(), R: new Map() });
    tiers.get(t)![side].set(n, c);
    if (side === 'L') maxL = Math.max(maxL, n); else maxR = Math.max(maxR, n);
  }
  const tierNums = [...tiers.keys()].sort((a, b) => a - b);

  return (
    <View style={styles.block}>
      {tierNums.map((t) => {
        const tier = tiers.get(t)!;
        return (
          <View key={t} style={styles.row}>
            <Text style={styles.tier} maxFontSizeMultiplier={1.1}>T{t}</Text>
            <View style={styles.side}>
              {range(maxL).map((n) => <Cell key={n} code={tier.L.get(n)} text={`L${n}`} on={on} toggle={toggle} />)}
            </View>
            <View style={styles.side}>
              {range(maxR).map((n) => <Cell key={n} code={tier.R.get(n)} text={`R${n}`} on={on} toggle={toggle} />)}
            </View>
          </View>
        );
      })}
      {extra.length ? (
        <View style={styles.extra}>
          {extra.map((c) => <Cell key={c} code={c} text={c} on={on} toggle={toggle} wide />)}
        </View>
      ) : null}
    </View>
  );
}

function Cell({ code, text, on, toggle, wide }: {
  code?: string; text: string; on: Set<string>; toggle?: (c: string) => void; wide?: boolean;
}) {
  if (!code) return <View style={[styles.cell, styles.slot]} />;
  const sel = on.has(code);
  return (
    <Pressable
      onPress={() => toggle?.(code)}
      disabled={!toggle}
      style={({ pressed }) => [styles.cell, wide ? styles.wide : styles.slot, styles.real, sel && styles.on, pressed && { opacity: 0.7 }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: sel }}
      accessibilityLabel={code}
    >
      <Text style={[styles.text, sel && styles.onText]} maxFontSizeMultiplier={1.1}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  tier: { width: 20, fontSize: 13, color: C.muted, fontFamily: F.medium },
  side: { flex: 1, flexDirection: 'row', gap: S.xs },
  cell: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  slot: { flex: 1 },
  real: { backgroundColor: C.card },
  wide: { paddingHorizontal: S.lg, borderRadius: R.pill },
  on: { backgroundColor: C.egg },
  text: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  onText: { color: C.text, fontFamily: F.semibold },
  extra: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginTop: S.xs, marginLeft: 20 + S.md },
});
