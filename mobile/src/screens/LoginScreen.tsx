import { zodResolver } from '@hookform/resolvers/zod';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Image, Keyboard, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInputInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Banner, Button, Field, Input, PasswordInput } from '../components/ui';
import { colors, font, radius, spacing } from '../theme';

const schema = z.object({
  username: z.string().trim().min(1, 'Enter your username'),
  password: z.string().min(1, 'Enter your password'),
});
type LoginValues = z.infer<typeof schema>;

/** How far the white card sits over the teal header. */
const CARD_OVERLAP = 48;

export function LoginScreen() {
  const { login } = useAuth();
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [keyboard, setKeyboard] = useState<{ top: number; height: number } | null>(null);
  const heroHeight = useRef(0);
  const cardBottom = useRef(0);

  // Keyboard open: scroll just enough to keep both boxes and the Log in button above it.
  const showCard = useCallback(() => {
    if (keyboard) scrollRef.current?.scrollTo({ y: Math.max(0, cardBottom.current + spacing.md - keyboard.top) });
  }, [keyboard]);
  useEffect(() => {
    // Wait a moment so the extra bottom padding is laid out before we scroll.
    const t = setTimeout(showCard, 60);
    return () => clearTimeout(t);
  }, [showCard]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboard({ top: e.endCoordinates.screenY, height: e.endCoordinates.height }));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', password: '' },
  });

  const submit = handleSubmit(async ({ username, password }) => {
    try {
      await login(username, password);
    } catch (e) {
      setError('root', { message: errorMessage(e) });
    }
  });

  return (
    <View style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.container, { paddingBottom: (keyboard?.height ?? insets.bottom) + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[styles.hero, { paddingTop: insets.top + spacing.xxl }]}
          onLayout={(e) => {
            heroHeight.current = e.nativeEvent.layout.height;
          }}
        >
          <View style={styles.logoWrap}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Khata
          </Text>
          <Text style={styles.tagline}>Daily sales, payments and dues for your shop</Text>
        </View>

        <View style={styles.body}>
          <View
            style={styles.card}
            onLayout={(e) => {
              // The card starts where the header ends, less the overlap. An error message makes it taller.
              cardBottom.current = heroHeight.current - CARD_OVERLAP + e.nativeEvent.layout.height;
              showCard();
            }}
          >
            <Text style={styles.cardTitle}>Welcome back</Text>

            {errors.root?.message && <Banner tone="error" message={errors.root.message} />}

            <Field label="Username" error={errors.username?.message}>
              <Controller
                control={control}
                name="username"
                render={({ field }) => (
                  <Input
                    icon="person-outline"
                    value={field.value}
                    onChangeText={field.onChange}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username"
                    textContentType="username"
                    placeholder="Enter username"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    error={!!errors.username}
                  />
                )}
              />
            </Field>
            <Field label="Password" error={errors.password?.message}>
              <Controller
                control={control}
                name="password"
                render={({ field }) => (
                  <PasswordInput
                    ref={passwordRef}
                    value={field.value}
                    onChangeText={field.onChange}
                    autoComplete="password"
                    textContentType="password"
                    placeholder="Enter password"
                    returnKeyType="go"
                    onSubmitEditing={() => submit()}
                    error={!!errors.password}
                  />
                )}
              />
            </Field>
            <Button
              title="Log in"
              onPress={submit}
              loading={isSubmitting}
              style={styles.loginButton}
            />
          </View>

          <Text style={[styles.footerText, styles.help]}>Forgot your password? Ask your Khata admin to reset it.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  container: { flexGrow: 1 },
  hero: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl + CARD_OVERLAP, // room for the card to overlap
  },
  logoWrap: {
    borderRadius: radius.lg + 4,
    overflow: 'hidden',
    marginBottom: spacing.lg,
  },
  // The icon file keeps wide margins for the phone's icon mask; zoom in so the book fills the tile.
  logo: { width: 84, height: 84, transform: [{ scale: 1.2 }] },
  title: {
    fontSize: font.big + 4,
    fontWeight: '700',
    color: colors.primaryText,
  },
  tagline: {
    fontSize: font.label,
    color: colors.onPrimaryMuted,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  body: { flex: 1, paddingHorizontal: spacing.xl, marginTop: -CARD_OVERLAP },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  loginButton: { marginTop: spacing.sm },
  cardTitle: { fontSize: font.heading, fontWeight: '700', color: colors.text, marginBottom: spacing.lg },
  footerText: { fontSize: font.small, color: colors.textMuted },
  help: { textAlign: 'center', marginTop: spacing.xl },
});
