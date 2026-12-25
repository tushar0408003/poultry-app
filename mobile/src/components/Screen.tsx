import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, RefreshControl, ScrollView, ScrollViewInstance, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gutter, spacing } from '../theme';

/** Space kept between the focused input and the keyboard, so its error/hint text stays visible too. */
const REVEAL_MARGIN = 72;

const RevealContext = createContext<() => void>(() => {});

/** Scrolls the focused input above the keyboard. Called by `Input` on focus; a no-op outside `Screen`. */
export const useRevealFocusedInput = () => useContext(RevealContext);

export const TAB_BAR_HEIGHT = 58;

/** Distance from the screen edge to the floating tab bar. */
export function useTabBarBottom() {
  const { bottom } = useSafeAreaInsets();
  // iPhone's home indicator is a thin line at the very edge, so the bar may dip into its 34pt inset.
  // Android's nav bar has buttons there, so the bar must stay fully above it.
  return Platform.OS === 'ios' ? Math.max(bottom - 14, spacing.md) : bottom + spacing.sm;
}

/** Space covered at the bottom: the phone's nav bar, plus the floating tab bar inside a tab screen. */
export function useBottomInset() {
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const { bottom } = useSafeAreaInsets();
  const tabBarBottom = useTabBarBottom();
  return inTabs ? tabBarBottom + TAB_BAR_HEIGHT : bottom;
}

/** Bottom padding for lists that don't use `Screen`: clears the phone's nav bar and a floating button. */
export const useListBottomPadding = () => spacing.xxl * 2 + useBottomInset();

/**
 * Scrollable screen body with optional pull-to-refresh and keyboard handling.
 * Expo apps are edge-to-edge on Android, so the window does not resize for the keyboard:
 * we pad the content by the keyboard height and scroll the focused input into view ourselves.
 */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  footer,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Pinned below the scrolling content and kept above the keyboard (e.g. a Save button). */
  footer?: ReactNode;
}) {
  const bottom = useBottomInset();
  const isFocused = useIsFocused();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const footerHeight = useRef(0);

  const reveal = useCallback(() => {
    // Wait a moment so the extra bottom padding is laid out before we scroll.
    setTimeout(() => {
      const top = keyboardTop.current;
      const input = TextInput.State.currentlyFocusedInput();
      if (top === null || !input) return;
      input.measureInWindow((_x, y, _w, height) => {
        // A pinned footer sits on top of the keyboard, so inputs must clear it too.
        const overlap = y + height + REVEAL_MARGIN - (top - footerHeight.current);
        if (overlap > 0)
          scrollRef.current?.scrollTo({
            y: scrollY.current + overlap,
            animated: true,
          });
      });
    }, 60);
  }, []);

  useEffect(() => {
    // Tabs keep other screens mounted; only the visible one should react to the keyboard.
    if (!isFocused) return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      keyboardTop.current = e.endCoordinates.screenY;
      setKeyboardHeight(e.endCoordinates.height);
      reveal();
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardTop.current = null;
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [isFocused, reveal]);

  const bottomSpace = keyboardHeight || bottom;
  return (
    <RevealContext.Provider value={reveal}>
      <View style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          // With a footer, the footer takes the keyboard / nav-bar space instead.
          contentContainerStyle={[styles.content, footer ? null : { paddingBottom: styles.content.paddingBottom + bottomSpace }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={(e) => {
            scrollY.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        >
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={[styles.footer, { paddingBottom: spacing.md + bottomSpace }]}
            onLayout={(e) => {
              footerHeight.current = e.nativeEvent.layout.height - bottomSpace;
            }}
          >
            {footer}
          </View>
        ) : null}
      </View>
    </RevealContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingHorizontal: gutter, paddingBottom: spacing.xxl * 2 },
  footer: {
    paddingHorizontal: gutter,
    paddingTop: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
