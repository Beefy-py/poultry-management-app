// Single choice as wrapping chips. Tapping the chosen chip again clears it (when allowClear).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, R, S } from '../theme';

type Props = {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  allowClear?: boolean;
};

export function ChipSelect({ options, value, onChange, allowClear = true }: Props) {
  return (
    <View style={styles.wrap}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            accessibilityRole="radio"
            accessibilityLabel={o}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(on && allowClear ? '' : o)}
            style={({ pressed }) => [styles.chip, on && styles.on, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.text, on && styles.onText]}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm },
  chip: { paddingHorizontal: S.lg - 2, minHeight: 44, paddingVertical: S.sm, borderRadius: R.pill, backgroundColor: C.card, justifyContent: 'center' },
  on: { backgroundColor: C.ink },
  text: { color: C.text, fontSize: 15, fontFamily: F.medium },
  onText: { color: C.onInk },
});
