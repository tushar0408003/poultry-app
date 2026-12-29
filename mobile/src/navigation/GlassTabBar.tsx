import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CommonActions } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GlassFill, SlidingThumb } from '../components/Glass';
import { TAB_BAR_HEIGHT, useTabBarBottom } from '../components/Screen';
import { colors, spacing } from '../theme';

/** Floating glass tab bar. Screens scroll behind it, so they pad themselves with `useBottomInset`. */
export function GlassTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const bottom = useTabBarBottom();
  return (
    <View style={[styles.bar, { bottom }]} accessibilityRole="tablist">
      <GlassFill radius={TAB_BAR_HEIGHT / 2} fallback={colors.background} />
      <View style={styles.items}>
        <SlidingThumb index={state.index} count={state.routes.length} style={styles.thumb} />
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key];
          const focused = state.index === i;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
          const color = focused ? colors.primary : colors.textMuted;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              style={styles.item}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.dispatch({ ...CommonActions.navigate(route.name, route.params), target: state.key });
              }}
            >
              {options.tabBarIcon?.({ focused, color, size: 22 })}
              {/* The bar has a fixed height, so its labels only follow the phone's font size a little. */}
              <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    height: TAB_BAR_HEIGHT,
    borderRadius: TAB_BAR_HEIGHT / 2,
    elevation: 8,
    shadowColor: '#101828',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  items: { flex: 1, flexDirection: 'row', margin: 5 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, fontWeight: '600' },
  thumb: { borderRadius: TAB_BAR_HEIGHT / 2, backgroundColor: colors.primaryBg },
});
