import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useLayoutEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { errorMessage } from '../api/client';
import { useCreateSupplier, useDeleteSupplier, useSupplier, useUpdateSupplier } from '../api/hooks';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { Banner, Button, Card, Field, Input, Loading, Row } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatKg, paiseToINR, toGrams, toPaise } from '../utils/money';

const amount = (example: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), `Enter an amount like ${example}`);

const schema = z.object({
  ownerName: z.string().trim().min(1, 'Supplier name is required').max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\+?\d[\d\s-]{6,18}\d$/.test(v), 'Enter a valid phone number'),
  address: z.string().trim().max(300),
  rate: amount('95 or 95.50'),
  weight: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d+(\.\d{1,3})?$/.test(v), 'Enter a weight like 100 or 100.5'),
  outstanding: amount('0, 1500 or 1500.50'),
});
type SupplierFormValues = z.infer<typeof schema>;

export function SupplierFormScreen({ route, navigation }: RootScreenProps<'SupplierForm'>) {
  const id = route.params?.id;
  const existing = useSupplier(id ?? '');
  const create = useCreateSupplier();
  const update = useUpdateSupplier(id ?? '');
  const deleteSupplier = useDeleteSupplier();
  const toast = useToast();

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ownerName: '', phone: '', address: '', rate: '', weight: '', outstanding: '' },
  });

  // New supplier: weight x rate is their first purchase, added to the old outstanding.
  const watched = useWatch({ control });
  const grams = toGrams(watched.weight ?? '') ?? 0;
  const ratePaise = toPaise(watched.rate ?? '') ?? 0;
  const purchasePaise = Math.round((grams * ratePaise) / 1000); // same rounding as the server
  const oldPaise = toPaise(watched.outstanding ?? '') ?? 0;

  useLayoutEffect(() => navigation.setOptions({ title: id ? 'Edit supplier' : 'New supplier' }), [navigation, id]);

  useEffect(() => {
    // A background refresh must not overwrite what is being typed.
    if (existing.data && !isDirty) {
      const { ownerName, phone, address, rate, weight, outstanding } = existing.data;
      reset({ ownerName, phone, address, rate: String(rate), weight: weight ? String(weight) : '', outstanding: String(outstanding) });
    }
  }, [existing.data, isDirty, reset]);

  if (id && existing.isLoading) return <Loading />;

  const submit = handleSubmit(async ({ rate, weight, outstanding, ...rest }) => {
    const values = { ...rest, rate: Number(rate), weight: weight ? Number(weight) : 0, outstanding: Number(outstanding) };
    try {
      if (id) {
        await update.mutateAsync(values);
        navigation.goBack();
      } else {
        const s = await create.mutateAsync(values);
        navigation.replace('SupplierDetail', { id: s.id });
      }
    } catch (e) {
      setError('root', { message: errorMessage(e) });
    }
  });

  const confirmDelete = () => {
    const sup = existing.data;
    if (!id || !sup) return;
    const s = sup.stats;
    const history = [
      s.purchasesCount && `${s.purchasesCount} purchase${s.purchasesCount === 1 ? '' : 's'}`,
      s.paymentsCount && `${s.paymentsCount} payment${s.paymentsCount === 1 ? '' : 's'}`,
    ].filter(Boolean);
    Alert.alert(
      'Delete supplier?',
      history.length
        ? `${sup.ownerName} and all their history (${history.join(' and ')}) will be deleted. This cannot be undone.`
        : `${sup.ownerName} will be removed. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSupplier.mutateAsync(id);
              toast({ message: `${sup.ownerName} deleted` });
              // Their profile is gone too, so go back past it.
              navigation.popToTop();
            } catch (e) {
              Alert.alert('Could not delete', errorMessage(e));
            }
          },
        },
      ],
    );
  };

  const text = (name: keyof SupplierFormValues, label: string, props: Partial<React.ComponentProps<typeof Input>> = {}) => (
    <Field label={label} error={errors[name]?.message}>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Input value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={!!errors[name]} {...props} />
        )}
      />
    </Field>
  );

  return (
    <Screen>
      {errors.root?.message && <Banner tone="error" message={errors.root.message} />}
      {text('ownerName', 'Supplier name', { autoCapitalize: 'words', autoFocus: !id })}
      {text('phone', 'Phone number (optional)', { keyboardType: 'phone-pad' })}
      {text('address', 'Address (optional)', { multiline: true })}
      {text('rate', 'Rate ₹ per kg', { keyboardType: 'decimal-pad', placeholder: 'e.g. 95' })}
      {/* Only a new supplier's weight counts: it becomes their first purchase. */}
      {!id && text('weight', 'Weight bought now, kg (optional)', { keyboardType: 'decimal-pad', placeholder: 'e.g. 500' })}
      {text('outstanding', 'Old dues ₹', { keyboardType: 'decimal-pad', placeholder: 'Money you owed before this app, 0 if none' })}
      {!id && (purchasePaise > 0 || oldPaise > 0) && (
        <Card style={{ marginBottom: spacing.lg }}>
          {purchasePaise > 0 && (
            <Text style={{ fontSize: font.small, color: colors.textMuted, marginBottom: spacing.xs }}>
              Purchase: {formatKg(grams / 1000)} × {paiseToINR(ratePaise)}/kg
            </Text>
          )}
          <Row label="Old dues" value={paiseToINR(oldPaise)} />
          <Row label="+ Purchase" value={paiseToINR(purchasePaise)} />
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.xs }} />
          <Row label="You will owe them" value={paiseToINR(oldPaise + purchasePaise)} color={colors.due} bold />
        </Card>
      )}
      <Button title={id ? 'Save changes' : 'Add supplier'} icon="checkmark" onPress={submit} loading={isSubmitting} />

      {/* Destructive, so it lives here behind "Edit" and not on the profile. */}
      {id && existing.data && (
        <Pressable
          accessibilityRole="button"
          onPress={confirmDelete}
          disabled={deleteSupplier.isPending}
          hitSlop={8}
          style={({ pressed }) => [styles.delete, (pressed || deleteSupplier.isPending) && { opacity: 0.6 }]}
        >
          <Text style={styles.deleteText}>{deleteSupplier.isPending ? 'Deleting…' : 'Delete supplier'}</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  delete: { alignSelf: 'center', marginTop: spacing.xxl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
