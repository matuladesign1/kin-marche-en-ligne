import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Redirect, Tabs } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CountBadge } from '@/components/kit';
import { LoyaltyWelcome } from '@/components/LoyaltyWelcome';
import { haptic } from '@/components/motion';
import type { IconName } from '@/components/ui';
import { useCart, useUnreadCount } from '@/hooks/data';
import { homeForRole } from '@/lib/roles';
import { useAuth } from '@/providers/AuthProvider';
import { useSettings } from '@/providers/SettingsProvider';

/** Icône pleine quand l'onglet est actif, contour sinon. */
function tabIcon(name: string) {
  return ({ color, size, focused }: { color: string; size: number; focused: boolean }) => (
    <Ionicons name={(focused ? name : `${name}-outline`) as IconName} color={color} size={size} />
  );
}

// Version 3.0 — barre d'onglets dans l'esprit de l'iPhone 17 : une capsule arrondie, une pastille
// qui glisse avec un ressort sous l'onglet choisi, l'icône qui grossit un peu, un léger retour haptique.
const PAD = 5;

function TabItem({ focused, label, icon, badge, color, onPress, onLongPress }: {
  focused: boolean; label: string; icon: ReturnType<typeof tabIcon> | undefined; badge?: string | number;
  color: string; onPress: () => void; onLongPress: () => void;
}) {
  const s = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => { Animated.spring(s, { toValue: focused ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 10 }).start(); }, [focused, s]);
  const scale = Animated.multiply(s.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }), press);
  const lift = s.interpolate({ inputRange: [0, 1], outputRange: [0, -1] });
  const to = (n: number) => Animated.spring(press, { toValue: n, useNativeDriver: true, speed: 60, bounciness: n < 1 ? 0 : 8 }).start();
  const n = typeof badge === 'number' ? badge : badge ? 99 : 0;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} onPressIn={() => to(0.86)} onPressOut={() => to(1)}
      style={styles.item} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}>
      <Animated.View style={{ transform: [{ scale }, { translateY: lift }] }}>
        {icon ? icon({ color, size: 23, focused }) : null}
        {n > 0 ? <CountBadge count={n} style={styles.badge} /> : null}
      </Animated.View>
      <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={[styles.label, { color, fontWeight: focused ? '800' : '600' }]}>{label}</Text>
    </Pressable>
  );
}

function CapsuleTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { colors, isDark } = useSettings();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const count = state.routes.length;
  const slot = w > 0 ? (w - PAD * 2) / count : 0;
  const x = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (!slot) return;
    const target = state.index * slot;
    if (first.current) { x.setValue(target); first.current = false; return; }
    Animated.spring(x, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 8 }).start();
  }, [state.index, slot, x]);
  // La barre passe au-dessus de la barre de navigation du téléphone (boutons ou geste),
  // avec un petit espace sous la capsule pour qu'elle ne touche pas les boutons du téléphone.
  const bottom = insets.bottom + 8;
  return (
    <View style={{ backgroundColor: colors.surface, paddingTop: 6, paddingBottom: bottom, paddingHorizontal: 12 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={[styles.capsule, { backgroundColor: colors.surfaceAlt, borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(22,24,29,0.05)' }]}>
        {slot > 0 ? (
          <Animated.View pointerEvents="none"
            style={[styles.pill, { width: slot, backgroundColor: isDark ? colors.border : '#FFFFFF', transform: [{ translateX: x }] }]} />
        ) : null}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.title === 'string' ? options.title : route.name;
          const onPress = () => {
            const ev = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (focused || ev.defaultPrevented) return;
            haptic.select();
            navigation.navigate(route.name, route.params);
          };
          const onLongPress = () => navigation.emit({ type: 'tabLongPress', target: route.key });
          return (
            <TabItem key={route.key} focused={focused} label={label} badge={options.tabBarBadge}
              icon={options.tabBarIcon as ReturnType<typeof tabIcon> | undefined}
              color={focused ? colors.primary : colors.text} onPress={onPress} onLongPress={onLongPress} />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    flexDirection: 'row', height: 60, borderRadius: 30, borderWidth: 1, padding: PAD,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  pill: {
    position: 'absolute', top: PAD, left: PAD, bottom: PAD, borderRadius: 25,
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { fontSize: 10.5, lineHeight: 13, letterSpacing: 0.1 },
  badge: { position: 'absolute', top: -6, right: -14 },
});

export default function CustomerTabs() {
  const { colors, t } = useSettings();
  const { profile } = useAuth();
  const cart = useCart();
  const unread = useUnreadCount();

  // Les comptes non-clients sont renvoyés vers leur espace.
  if (profile && profile.role !== 'customer') return <Redirect href={homeForRole(profile.role)} />;

  const count = cart.data?.lines.length ?? 0;
  const messages = unread.data?.total ?? 0;
  return (
    <>
      <LoyaltyWelcome />
      <Tabs
        tabBar={(props) => <CapsuleTabBar {...props} />}
        screenOptions={{
          // Passage d'un onglet à l'autre : léger glissement en fondu, comme sur iPhone.
          animation: 'shift',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '800' },
        }}
      >
        <Tabs.Screen name="index" options={{ headerShown: false, title: t('tab.home'), tabBarIcon: tabIcon('home') }} />
        <Tabs.Screen name="categories" options={{ headerShown: false, title: t('tab.categories'), tabBarIcon: tabIcon('grid') }} />
        <Tabs.Screen name="messages" options={{ title: t('tab.messages'), tabBarBadge: messages > 0 ? messages : undefined, tabBarIcon: tabIcon('chatbox-ellipses') }} />
        <Tabs.Screen name="cart" options={{ title: t('tab.cart'), tabBarBadge: count > 0 ? count : undefined, tabBarIcon: tabIcon('cart') }} />
        <Tabs.Screen name="account" options={{ headerShown: false, title: t('tab.account'), tabBarIcon: tabIcon('person') }} />
      </Tabs>
    </>
  );
}
