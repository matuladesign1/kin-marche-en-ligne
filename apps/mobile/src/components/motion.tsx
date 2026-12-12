import * as Haptics from 'expo-haptics';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated, Easing, Platform, Pressable,
  type AccessibilityRole, type AccessibilityState, type Insets, type StyleProp, type ViewStyle,
} from 'react-native';

// Version 3.0 — mouvements dans l'esprit de l'iPhone 17 (iOS 26) :
// boutons et cartes qui s'enfoncent avec un ressort, petits retours haptiques,
// contenus qui apparaissent en fondu en glissant légèrement vers le haut.

const native = Platform.OS !== 'web';
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Retours haptiques légers (aucun effet si le téléphone n'a pas de vibreur ou si l'appel échoue). */
export const haptic = {
  /** Changement de sélection (onglet, puce, filtre). */
  select: () => { if (native) Haptics.selectionAsync().catch(() => undefined); },
  /** Appui sur un bouton. */
  light: () => { if (native) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); },
  /** Action réussie (ajout au panier). */
  success: () => { if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined); },
};

/** Ressort « iOS » : rapide, presque sans rebond. */
export const SPRING = { speed: 22, bounciness: 4, useNativeDriver: true } as const;

/**
 * Zone appuyable qui s'enfonce légèrement sous le doigt puis revient avec un ressort.
 * `feedback` : retour haptique au relâchement du doigt (appui confirmé).
 */
export function PressScale({
  children, onPress, onLongPress, style, scale = 0.96, disabled, feedback, hitSlop,
  accessibilityRole = 'button', accessibilityLabel, accessibilityHint, accessibilityState, dim = true,
}: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; scale?: number;
  disabled?: boolean; feedback?: 'light' | 'select'; hitSlop?: number | Insets;
  accessibilityRole?: AccessibilityRole; accessibilityLabel?: string; accessibilityHint?: string;
  accessibilityState?: AccessibilityState; dim?: boolean;
}) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (n: number) => Animated.spring(v, { toValue: n, ...SPRING, speed: n < 1 ? 50 : 18, bounciness: n < 1 ? 0 : 8 }).start();
  const opacity = dim ? v.interpolate({ inputRange: [scale, 1], outputRange: [0.86, 1], extrapolate: 'clamp' }) : 1;
  return (
    <AnimatedPressable
      onPress={disabled ? undefined : () => { if (feedback) haptic[feedback](); onPress?.(); }}
      onLongPress={disabled ? undefined : onLongPress}
      onPressIn={disabled ? undefined : () => to(scale)}
      onPressOut={() => to(1)}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={accessibilityState}
      // Le style (taille, flex, marges) reste sur la zone appuyable elle-même : même mise en page qu'avant.
      style={[style, { transform: [{ scale: v }] }, dim ? { opacity } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Apparition en fondu avec une légère montée (12 px), éventuellement décalée. */
export function FadeIn({ children, delay = 0, style, from = 12, skip }: {
  children: ReactNode; delay?: number; style?: StyleProp<ViewStyle>; from?: number; skip?: boolean;
}) {
  const v = useRef(new Animated.Value(skip ? 1 : 0)).current;
  useEffect(() => {
    if (skip) return;
    Animated.timing(v, { toValue: 1, duration: 380, delay, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

// Les produits n'apparaissent en fondu qu'à leur premier affichage : en revenant en arrière
// dans une liste déjà vue, ils sont là tout de suite (pas d'effet répété pendant le défilement).
const seen = new Set<string>();
export function useFirstAppearance(key: string): boolean {
  const first = useRef(!seen.has(key)).current;
  useEffect(() => { seen.add(key); }, [key]);
  return first;
}

/** Petit rebond (icône panier après un ajout, compteur qui change). */
export function useBounce() {
  const v = useRef(new Animated.Value(1)).current;
  const run = () => {
    v.setValue(0.8);
    Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 16 }).start();
  };
  return { scale: v, run };
}
