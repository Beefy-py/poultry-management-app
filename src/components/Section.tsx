// Collapsible card section for the round form, plus the grey panels and labelled fields inside it.
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F, R, S } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconTile } from './ui';

export const SECTION_COLORS = {
  egg: { color: C.eggIcon, bg: C.eggBg },
  water: { color: C.water, bg: C.waterBg },
  feed: { color: C.feed, bg: C.feedBg },
  plain: { color: C.text, bg: C.inset },
};

type Props = {
  title: string; hint?: string; icon: IconName; tone?: keyof typeof SECTION_COLORS; defaultOpen?: boolean; children: ReactNode;
  hintClosedOnly?: boolean; // for a hint that repeats what the open section shows
};

export function Section({ title, hint, icon, tone = 'plain', defaultOpen = true, hintClosedOnly, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <IconTile icon={icon} {...SECTION_COLORS[tone]} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.hint} numberOfLines={1}>{hintClosedOnly && open ? '' : hint}</Text>
        <View style={open ? { transform: [{ rotate: '180deg' }] } : null}>
          <Icon name="caret-down" size={16} color={C.faint} />
        </View>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return <View style={styles.panel}>{children}</View>;
}

export function Field({ label, children, note }: { label?: string; children: ReactNode; note?: string | null }) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      {children}
      {note ? (
        <View style={styles.warn}>
          <Icon name="warning" size={16} color={C.warn} />
          <Text style={styles.warnText}>{note}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.card },
  head: { flexDirection: 'row', alignItems: 'center', padding: S.lg, gap: S.md },
  title: { fontSize: 19, letterSpacing: -0.4, color: C.text, fontFamily: F.semibold },
  hint: { flex: 1, textAlign: 'right', color: C.muted, fontSize: 14, fontFamily: F.medium },
  body: { paddingHorizontal: S.sm, paddingBottom: S.sm, gap: S.sm },
  panel: { backgroundColor: C.inset, borderRadius: R.panel, padding: S.lg, gap: S.lg },
  field: { gap: S.sm },
  fieldLabel: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  warn: { flexDirection: 'row', gap: S.sm, alignItems: 'center', backgroundColor: C.warnBg, padding: S.md, borderRadius: R.field },
  warnText: { flex: 1, color: C.warn, fontSize: 14, fontFamily: F.medium },
});
