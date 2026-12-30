// Floating tab bar: a dark pill in which the open tab grows into a white pill with its name.
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '../store';
import { C, F, S } from '../theme';
import { Icon, type IconName } from './Icon';

const ICONS: Record<string, IconName> = { index: 'plus-circle', money: 'wallet', history: 'clock-counter-clockwise', settings: 'gear-six' };
const CLOSED = 60;
const OPEN = 138;

export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const pending = useAppState((s) => s.pending);
  const errors = useAppState((s) => s.errors);
  const moneyPending = useAppState((s) => s.moneyPending);
  const moneyErrors = useAppState((s) => s.moneyErrors);
  const dotOf = (e: number, w: number) => (e ? '#FF6B5E' : w ? C.egg : null);
  const dots: Record<string, string | null> = {
    history: dotOf(errors - moneyErrors, pending - moneyPending),
    money: dotOf(moneyErrors, moneyPending),
  };
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (typing) return null; // leaves the room to the form
  return (
    <View style={[styles.place, { bottom: insets.bottom + S.md }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const active = state.index === i;
          const title = descriptors[route.key].options.title ?? route.name;
          return (
            <Tab
              key={route.key}
              title={title}
              icon={ICONS[route.name] ?? 'plus-circle'}
              active={active}
              dot={active ? null : dots[route.name] ?? null}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!active && !e.defaultPrevented) navigateToTab(route.key);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

function Tab({ title, icon, active, dot, onPress }: {
  title: string; icon: IconName; active: boolean; dot: string | null; onPress: () => void;
}) {
  const open = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(open, { toValue: active ? 1 : 0, duration: 200, useNativeDriver: false }).start();
  }, [active, open]);
  const width = open.interpolate({ inputRange: [0, 1], outputRange: [CLOSED, OPEN] });
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: active }}>
      <Animated.View style={[styles.tab, { width }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.white, { opacity: open }]} />
        <Icon name={icon} size={22} color={active ? C.ink : C.onInkMuted} />
        {active ? <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.1}>{title}</Text> : null}
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, alignItems: 'center', pointerEvents: 'box-none' },
  bar: {
    flexDirection: 'row', backgroundColor: C.ink, borderRadius: 34, padding: 6,
    boxShadow: '0px 10px 24px rgba(20, 23, 28, 0.28)',
  },
  tab: { height: 56, flexDirection: 'row', gap: S.sm, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  white: { backgroundColor: C.card, borderRadius: 28 },
  label: { fontSize: 15, color: C.ink, fontFamily: F.semibold },
  dot: { position: 'absolute', top: 14, right: 15, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: C.ink },
});
