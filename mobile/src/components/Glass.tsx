import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

const hasGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Fills its parent with iOS 26 Liquid Glass; Android and older iPhones get the plain `fallback` colour. */
export function GlassFill({ radius, tint, fallback }: { radius: number; tint?: string; fallback: string }) {
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius }];
  return hasGlass ? (
    // The app is always light, so the glass must not follow the phone's dark mode.
    <GlassView pointerEvents="none" colorScheme="light" tintColor={tint} style={shape} />
  ) : (
    <View pointerEvents="none" style={[shape, { backgroundColor: fallback }]} />
  );
}

/** Highlight that springs to the selected one of `count` equal-width items. Render it before the items. */
export function SlidingThumb({ index, count, inset = 0, style }: { index: number; count: number; inset?: number; style: StyleProp<ViewStyle> }) {
  const [totalWidth, setTotalWidth] = useState(0);
  const width = totalWidth / count;
  const [position] = useState(() => new Animated.Value(index));

  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!current) return;
      if (reduce) position.setValue(index);
      else Animated.spring(position, { toValue: index, speed: 18, bounciness: 7, useNativeDriver: true }).start();
    });
    return () => {
      current = false;
    };
  }, [index, position]);

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: inset, right: inset, bottom: inset, left: inset }}
      onLayout={(e) => setTotalWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && <Animated.View style={[{ width, height: '100%', transform: [{ translateX: Animated.multiply(position, width) }] }, style]} />}
    </View>
  );
}
