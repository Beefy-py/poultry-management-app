// Eggs, feed and water of one round as icon + number, used in History and on the dark total card.
import { StyleSheet, Text, View } from 'react-native';
import { C, F, S } from '../theme';
import { short, type Totals } from '../totals';
import { Icon, type IconName } from './Icon';

export type Metric = { key: string; icon: IconName; color: string; name: string; value: string; unit: string; sub?: string };

export function metricsOf(t: Totals): Metric[] {
  return [
    { key: 'eggs', icon: 'egg', color: C.egg, name: 'Eggs', value: short(t.eggs), unit: '', sub: t.damaged ? `+${short(t.damaged)} damaged` : undefined },
    { key: 'feed', icon: 'grains', color: C.feed, name: 'Feed', value: t.feedUnknown && !t.feedL ? '?' : short(t.feedL), unit: 'L' },
    { key: 'water', icon: 'drop', color: C.water, name: 'Water', value: short(t.waterL), unit: 'L', sub: t.measured ? 'measured' : undefined },
  ];
}

export function MetricRow({ totals }: { totals: Totals }) {
  const shown = metricsOf(totals).filter((m) => m.value !== '0' || (m.key === 'eggs' && m.sub));
  if (!shown.length) return <Text style={styles.none}>No eggs, feed or water</Text>;
  return (
    <View style={styles.row}>
      {shown.map((m) => (
        <View key={m.key} style={styles.item} accessible accessibilityLabel={`${m.name} ${m.value} ${m.unit} ${m.sub ?? ''}`}>
          <Icon name={m.icon} size={16} color={m.color} />
          <Text style={styles.value}>{m.value}{m.unit ? ` ${m.unit}` : ''}</Text>
          {m.key === 'eggs' && m.sub ? <Text style={styles.sub}>{m.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function MetricColumns({ totals, dark }: { totals: Totals; dark?: boolean }) {
  return (
    <View style={styles.cols}>
      {metricsOf(totals).map((m) => (
        <View key={m.key} style={styles.col} accessible accessibilityLabel={`${m.name} ${m.value} ${m.unit} ${m.sub ?? ''}`}>
          <View style={styles.item}>
            <Icon name={m.icon} size={15} color={m.color} />
            <Text style={[styles.name, dark && { color: C.onInkMuted }]}>{m.name}</Text>
          </View>
          <Text style={[styles.big, dark && { color: C.onInk }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
            {m.value}
            {m.unit ? <Text style={[styles.unit, dark && { color: C.onInkMuted }]}> {m.unit}</Text> : null}
          </Text>
          {m.sub ? <Text style={[styles.sub, dark && { color: C.onInkMuted }]}>{m.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: S.lg, rowGap: S.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  value: { fontSize: 16, color: C.text, fontFamily: F.semibold },
  sub: { fontSize: 13, color: C.muted, fontFamily: F.regular },
  none: { fontSize: 14, color: C.muted, fontFamily: F.regular },
  cols: { flexDirection: 'row', gap: S.md },
  col: { flex: 1, gap: 2 },
  name: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  big: { fontSize: 34, lineHeight: 42, letterSpacing: -1.2, color: C.text, fontFamily: F.medium },
  unit: { fontSize: 18, letterSpacing: 0, color: C.muted, fontFamily: F.regular },
});
