// The last seven days as pills; today is on the right. Other dates can be typed in the field below it.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { todayStr } from '../round';
import { C, F, S } from '../theme';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function DayStrip({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  'use no memo'; // "today" has to be read again on every render
  const now = new Date();
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i, 12));
  return (
    <View style={styles.row}>
      {days.map((d, i) => {
        const iso = todayStr(d);
        const on = iso === value;
        return (
          <Pressable
            key={iso}
            onPress={() => onChange(iso)}
            style={({ pressed }) => [styles.day, on && styles.on, pressed && { opacity: 0.7 }]}
            accessibilityRole="radio"
            accessibilityLabel={i === 6 ? `Today, ${iso}` : iso}
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.name, on && { color: C.onInkMuted }]} maxFontSizeMultiplier={1.1}>{DAYS[d.getDay()]}</Text>
            <Text style={[styles.num, on && { color: C.onInk }]} maxFontSizeMultiplier={1.1}>{d.getDate()}</Text>
            <View style={[styles.today, i === 6 && { backgroundColor: C.egg }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: S.xs },
  day: { flex: 1, height: 72, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', gap: 3 },
  on: { backgroundColor: C.ink },
  name: { fontSize: 12, color: C.muted, fontFamily: F.regular },
  num: { fontSize: 18, letterSpacing: -0.4, color: C.text, fontFamily: F.semibold },
  today: { width: 5, height: 5, borderRadius: 3 },
});
