// Icons as text glyphs from two small fonts in assets/fonts (a subset of Phosphor, MIT licence), so no native
// icon library is needed. Filled shapes for things, bold strokes for actions.
import { StyleSheet, Text } from 'react-native';

const fill = {
  'plus-circle': 0xe3d6,
  'clock-counter-clockwise': 0xe1a0,
  'gear-six': 0xe272,
  'egg': 0xe812,
  'drop': 0xe210,
  'grains': 0xec68,
  'clock': 0xe19a,
  'grid-nine': 0xec8c,
  'trash': 0xe4a6,
  'note-pencil': 0xe34c,
  'paper-plane-tilt': 0xe398,
  'warning': 0xe4e0,
  'wifi-slash': 0xe4f2,
  'check-circle': 0xe184,
  'x-circle': 0xe4f8,
  'pill': 0xe700,
  'plugs-connected': 0xeb5a,
  'device-mobile': 0xe1e0,
  'list-checks': 0xeadc,
  'wallet': 0xe68a,
  'coins': 0xe78e,
  'receipt': 0xe3ec,
  'hand-coins': 0xea8c,
} as const;
const bold = {
  'plus': 0xe3d4,
  'minus': 0xe32a,
  'check': 0xe182,
  'caret-down': 0xe136,
  'caret-left': 0xe138,
  'caret-right': 0xe13a,
  'arrow-clockwise': 0xe036,
  'eye': 0xe220,
  'eye-slash': 0xe224,
  'arrow-right': 0xe06c,
} as const;

export type IconName = keyof typeof fill | keyof typeof bold;

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  const isFill = name in fill;
  const code = isFill ? fill[name as keyof typeof fill] : bold[name as keyof typeof bold];
  return (
    <Text
      allowFontScaling={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[styles.icon, { fontFamily: isFill ? 'Icons-Fill' : 'Icons-Bold', fontSize: size, lineHeight: size, width: size, color }]}
    >
      {String.fromCharCode(code)}
    </Text>
  );
}

const styles = StyleSheet.create({
  icon: { textAlign: 'center', includeFontPadding: false },
});
