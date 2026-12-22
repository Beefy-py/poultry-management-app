// Small shared pieces: screen header, buttons, text field, icon tile, data row.
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R, S } from '../theme';
import { Icon, type IconName } from './Icon';

export function ScreenHeader({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + S.md }]}>
      {onBack ? <IconButton icon="caret-left" label="Back" onPress={onBack} /> : null}
      <Text style={[styles.title, onBack && styles.titleSmall]} numberOfLines={1} accessibilityRole="header" maxFontSizeMultiplier={1.2}>
        {title}
      </Text>
      {right}
    </View>
  );
}

export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
    >
      <Icon name={icon} size={18} color={C.text} />
    </Pressable>
  );
}

type Kind = 'primary' | 'light' | 'soft' | 'danger' | 'onInk';

export function Button({ text, onPress, kind = 'soft', icon, busy, disabled, grow = true }: {
  text: string; onPress: () => void; kind?: Kind; icon?: IconName; busy?: boolean; disabled?: boolean; grow?: boolean;
}) {
  const color = { primary: C.onInk, light: C.text, soft: C.text, danger: C.error, onInk: C.onInk }[kind];
  const bg = { primary: C.ink, light: C.card, soft: C.inset, danger: C.errorBg, onInk: C.inkSoft }[kind];
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ busy: !!busy, disabled: !!(busy || disabled) }}
      style={({ pressed }) => [
        styles.btn, grow && { flex: 1 }, { backgroundColor: bg }, pressed && styles.pressed, (busy || disabled) && { opacity: 0.6 },
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : (
        <>
          {icon ? <Icon name={icon} size={18} color={color} /> : null}
          <Text style={[styles.btnText, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{text}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Text field. "tone" is the colour it sits on: grey on a white card, white on a grey panel. */
export function Input({ tone = 'panel', bad, style, onFocus, onBlur, ...rest }: TextInputProps & { tone?: 'card' | 'panel'; bad?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={C.faint}
      selectionColor={C.egg}
      {...rest}
      onFocus={(e) => { setFocused(true); onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); onBlur?.(e); }}
      style={[
        styles.input,
        { backgroundColor: tone === 'card' ? C.inset : C.card },
        style,
        focused && { borderColor: C.ink },
        bad && { borderColor: C.error, backgroundColor: C.errorBg },
      ]}
    />
  );
}

export function IconTile({ icon, color, bg, size = 40 }: { icon: IconName; color: string; bg: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

/** Label on the left, value on the right. */
export function InfoRow({ k, v, last }: { k: string; v: ReactNode; last?: boolean }) {
  return (
    <View style={[styles.info, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.k}>{k}</Text>
      {typeof v === 'string' ? <Text style={styles.v}>{v}</Text> : v}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: S.md, paddingHorizontal: S.lg + 4, paddingBottom: S.md },
  title: { flex: 1, fontSize: 34, lineHeight: 42, letterSpacing: -1.2, color: C.text, fontFamily: F.medium },
  titleSmall: { fontSize: 24, lineHeight: 32, letterSpacing: -0.6 },
  iconBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  btn: {
    minHeight: 54, borderRadius: R.pill, paddingHorizontal: S.xl - 4, flexDirection: 'row', gap: S.sm,
    alignItems: 'center', justifyContent: 'center',
  },
  btnText: { fontSize: 16, fontFamily: F.semibold, flexShrink: 1 },
  input: {
    minHeight: 50, borderRadius: R.field, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: S.lg,
    fontSize: 16, color: C.text, fontFamily: F.medium,
  },
  info: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: S.lg, paddingVertical: S.md,
    borderBottomWidth: 1, borderBottomColor: C.line,
  },
  k: { color: C.muted, fontSize: 15, fontFamily: F.regular },
  v: { color: C.text, fontSize: 15, fontFamily: F.medium, flexShrink: 1, textAlign: 'right' },
});
