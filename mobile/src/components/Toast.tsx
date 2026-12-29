import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '../api/client';
import { colors, font, radius, spacing } from '../theme';

type ToastInput = { message: string; tone?: 'success' | 'error'; undo?: () => Promise<unknown> };
type Toast = ToastInput & { key: number };

const SHOW_MS = 5000;
const ToastContext = createContext<(t: ToastInput) => void>(() => {});

/** Short message at the bottom that hides itself, with an optional Undo. Replaces "Saved" alerts you had to dismiss. */
export const useToast = () => useContext(ToastContext);

/** A light buzz so the user feels an action worked without looking. Never throws: some devices have no motor. */
export function buzz(kind: 'success' | 'warning' = 'success') {
  Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [opacity] = useState(() => new Animated.Value(0));
  const { top } = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const show = useCallback(
    (t: ToastInput) => {
      buzz(t.tone === 'error' ? 'warning' : 'success');
      setUndoing(false);
      setToast({ ...t, key: Date.now() });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setToast((cur) => (cur?.key === toast.key ? null : cur)));
    }, SHOW_MS);
    return () => clearTimeout(timer);
  }, [toast, opacity]);

  const undo = async () => {
    if (!toast?.undo || undoing) return;
    setUndoing(true);
    try {
      await toast.undo();
      await queryClient.invalidateQueries();
      show({ message: 'Undone' });
    } catch (e) {
      show({ message: `Could not undo: ${errorMessage(e)}`, tone: 'error' });
    }
  };

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        // Just under the header: at the bottom it covered Save buttons and the + tab.
        <Animated.View
          style={[styles.toast, { top: top + 64, opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] }, toast.tone === 'error' && { backgroundColor: colors.danger }]}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          <Text style={styles.text} numberOfLines={3}>
            {toast.message}
          </Text>
          {toast.undo && (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={undo} disabled={undoing} style={styles.undo}>
              <Text style={styles.undoText}>{undoing ? 'Undoing…' : 'Undo'}</Text>
            </Pressable>
          )}
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  text: { flex: 1, color: '#fff', fontSize: font.label, fontWeight: '600' },
  undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  undoText: { color: colors.onPrimaryMuted, fontSize: font.label, fontWeight: '800' },
});
