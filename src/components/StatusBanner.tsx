// Offline / sync-problem banner under the screen title, and the send status next to it.
import { StyleSheet, Text, View } from 'react-native';
import { useAppState } from '../store';
import { C, F, R, S } from '../theme';
import { Icon } from './Icon';
import { Pill } from './StatePill';

export function StatusBanner() {
  const online = useAppState((s) => s.online);
  const issue = useAppState((s) => s.syncIssue);
  const pending = useAppState((s) => s.pending);
  if (online === false) {
    return (
      <View style={[styles.bar, { backgroundColor: C.ink }]}>
        <Icon name="wifi-slash" size={18} color={C.onInk} />
        <Text style={[styles.text, { color: C.onInk }]}>
          Offline. Everything is saved on the phone{pending ? ` (${pending} waiting)` : ''}.
        </Text>
      </View>
    );
  }
  if (issue) {
    return (
      <View style={[styles.bar, { backgroundColor: C.errorBg }]}>
        <Icon name="warning" size={18} color={C.error} />
        <Text style={[styles.text, { color: C.error }]}>{issue}</Text>
      </View>
    );
  }
  return null;
}

export function WaitingBadge() {
  const pending = useAppState((s) => s.pending);
  const errors = useAppState((s) => s.errors);
  const syncing = useAppState((s) => s.syncing);
  if (!pending && !errors) {
    return syncing
      ? <Pill text="Sending…" bg={C.card} fg={C.muted} />
      : <Pill text="All sent" icon="check-circle" bg={C.card} fg={C.ok} />;
  }
  return (
    <View style={styles.badges}>
      {pending ? <Pill text={`${syncing ? 'Sending… ' : ''}${pending} waiting`} bg={C.warnBg} fg={C.warn} /> : null}
      {errors ? <Pill text={`${errors} error${errors > 1 ? 's' : ''}`} bg={C.errorBg} fg={C.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', gap: S.md, alignItems: 'center', marginHorizontal: S.md, marginBottom: S.sm,
    paddingHorizontal: S.lg, paddingVertical: S.md, borderRadius: R.panel,
  },
  text: { flex: 1, fontSize: 14, lineHeight: 19, fontFamily: F.medium },
  badges: { flexDirection: 'row', gap: S.xs },
});
