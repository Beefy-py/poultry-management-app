// Number stepper: − / + buttons (step 1 or ½) around a numeric field for typing (e.g. ml).
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { toNumber } from '../round';
import { C, F, S } from '../theme';
import { Icon } from './Icon';

type Props = {
  value: string;
  onChange: (v: string) => void;
  step?: number;
  label?: string;
  name?: string; // spoken name when there is no visible label
  width?: number;
  bad?: boolean;
};

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function Stepper({ value, onChange, step = 1, label, name, width = 64, bad }: Props) {
  const n = toNumber(value) ?? 0;
  const dec = () => onChange(n - step <= 0 ? '' : fmt(n - step));
  const inc = () => onChange(fmt(n + step));
  const spoken = label ?? name ?? '';
  return (
    <View style={styles.row}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.track, bad && { backgroundColor: C.errorBg }]}>
        <Pressable
          accessibilityRole="button" accessibilityLabel={`${spoken} minus`} onPress={dec} hitSlop={4}
          style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
        >
          <Icon name="minus" size={18} color={n > 0 ? C.text : C.faint} />
        </Pressable>
        <TextInput
          style={[styles.input, { width }]}
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9.,]/g, ''))}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={C.faint}
          selectionColor={C.egg}
          accessibilityLabel={spoken}
          maxFontSizeMultiplier={1.2}
          selectTextOnFocus
        />
        <Pressable
          accessibilityRole="button" accessibilityLabel={`${spoken} plus`} onPress={inc} hitSlop={4}
          style={({ pressed }) => [styles.btn, styles.plus, pressed && styles.pressed]}
        >
          <Icon name="plus" size={18} color={C.onInk} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  label: { flex: 1, fontSize: 16, color: C.text, fontFamily: F.medium },
  track: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 28, padding: 4 },
  btn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.inset, alignItems: 'center', justifyContent: 'center' },
  plus: { backgroundColor: C.ink },
  pressed: { opacity: 0.7, transform: [{ scale: 0.94 }] },
  input: { height: 48, padding: 0, textAlign: 'center', fontSize: 22, letterSpacing: -0.5, color: C.text, fontFamily: F.semibold },
});
