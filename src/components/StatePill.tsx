// Status label for a queued round or money entry: Waiting / Sending… / Sent / Server error / Refused.
import { StyleSheet, Text, View } from 'react-native';
import type { RoundState } from '../db';
import { C, F, S } from '../theme';
import { Icon, type IconName } from './Icon';

export function Pill({ text, icon, bg, fg }: { text: string; icon?: IconName; bg: string; fg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text style={[styles.text, { color: fg }]} maxFontSizeMultiplier={1.2}>{text}</Text>
    </View>
  );
}

export function StatePill({ row, sending }: { row: { state: RoundState; stored: boolean }; sending?: boolean }) {
  if (sending) return <Pill text="Sending…" icon="paper-plane-tilt" bg={C.warnBg} fg={C.warn} />;
  if (row.state === 'sent') return <Pill text="Sent" icon="check-circle" bg={C.okBg} fg={C.ok} />;
  if (row.state === 'error') return <Pill text={row.stored ? 'Server error' : 'Refused'} icon="warning" bg={C.errorBg} fg={C.error} />;
  return <Pill text="Waiting" icon="clock" bg={C.warnBg} fg={C.warn} />;
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', gap: 5, alignItems: 'center', paddingLeft: 9, paddingRight: 11, height: 28, borderRadius: 14 },
  text: { fontSize: 13, fontFamily: F.semibold },
});
