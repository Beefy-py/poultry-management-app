// Message and confirm dialogs in the app's own style. showDialog takes the same arguments as Alert.alert;
// <DialogHost /> sits once in the root layout, above every screen.
import { useEffect, useState } from 'react';
import { BackHandler, Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F, R, S } from '../theme';
import { Button } from './ui';

export type DialogButton = { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void };
type Dialog = { title: string; message?: string; buttons: DialogButton[] };

let show: ((d: Dialog) => void) | null = null;

export function showDialog(title: string, message?: string, buttons: DialogButton[] = [{ text: 'OK' }]): void {
  Keyboard.dismiss();
  show?.({ title, message, buttons });
}

export function DialogHost() {
  const [queue, setQueue] = useState<Dialog[]>([]);
  const d = queue[0];

  useEffect(() => {
    show = (next) => setQueue((q) => [...q, next]);
    return () => { show = null; };
  }, []);

  // the back button answers with the safe choice
  useEffect(() => {
    if (!d) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setQueue((q) => q.slice(1));
      (d.buttons.find((b) => b.style === 'cancel') ?? (d.buttons.length === 1 ? d.buttons[0] : undefined))?.onPress?.();
      return true;
    });
    return () => sub.remove();
  }, [d]);

  if (!d) return null;
  const press = (b: DialogButton) => {
    setQueue((q) => q.slice(1));
    b.onPress?.();
  };
  return (
    <View style={styles.back} accessibilityViewIsModal>
      <View style={styles.card} accessibilityRole="alert">
        <Text style={styles.title}>{d.title}</Text>
        {d.message ? (
          <ScrollView style={{ flexGrow: 0 }}>
            <Text style={styles.message}>{d.message}</Text>
          </ScrollView>
        ) : null}
        <View style={styles.buttons}>
          {d.buttons.map((b, i) => (
            <Button
              key={b.text}
              text={b.text}
              kind={b.style === 'destructive' ? 'danger' : i === d.buttons.length - 1 ? 'primary' : 'soft'}
              onPress={() => press(b)}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: {
    ...StyleSheet.absoluteFill, zIndex: 10, elevation: 10, backgroundColor: 'rgba(20, 23, 28, 0.55)',
    justifyContent: 'center', padding: S.xl,
  },
  card: { backgroundColor: C.card, borderRadius: R.card, padding: S.xl, gap: S.md, maxHeight: '80%' },
  title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.5, color: C.text, fontFamily: F.semibold },
  message: { fontSize: 16, lineHeight: 23, color: C.muted, fontFamily: F.regular },
  buttons: { flexDirection: 'row', gap: S.sm, marginTop: S.sm },
});
