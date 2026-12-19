// Bottom tabs: New round, History, Settings. The header shows how many rounds wait to be sent.
import { Tabs } from 'expo-router/tabs';
import { type ColorValue, Text } from 'react-native';
import { WaitingBadge } from '../../src/components/StatusBanner';
import { useAppState } from '../../src/store';
import { C } from '../../src/theme';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 20 }}>{glyph}</Text>;

export default function TabsLayout() {
  const pending = useAppState((s) => s.pending);
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.card },
        headerTitleStyle: { color: C.text },
        headerRight: () => <WaitingBadge />,
        tabBarActiveTintColor: C.primary,
        tabBarInactiveTintColor: C.muted,
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'New round', tabBarIcon: icon('＋') }} />
      <Tabs.Screen
        name="history"
        options={{ title: 'History', tabBarIcon: icon('☰'), tabBarBadge: pending ? pending : undefined }}
      />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('⚙') }} />
    </Tabs>
  );
}
