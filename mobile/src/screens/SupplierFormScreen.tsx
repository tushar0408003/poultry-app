import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useLayoutEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Text, View } from 'react-native';
import { z } from 'zod';
import { errorMessage } from '../api/client';
import { useCreateSupplier, useSupplier, useUpdateSupplier } from '../api/hooks';
import { Screen } from '../components/Screen';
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

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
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
    if (existing.data) {
      const { ownerName, phone, address, rate, weight, outstanding } = existing.data;
      reset({ ownerName, phone, address, rate: String(rate), weight: weight ? String(weight) : '', outstanding: String(outstanding) });
    }
  }, [existing.data, reset]);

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
      {text('weight', id ? 'Weight kg (optional)' : 'Weight bought now, kg (optional)', { keyboardType: 'decimal-pad', placeholder: 'e.g. 500' })}
      {text('outstanding', 'Old outstanding ₹', { keyboardType: 'decimal-pad', placeholder: 'Old dues you owe them, 0 if none' })}
      {!id && (purchasePaise > 0 || oldPaise > 0) && (
        <Card style={{ marginBottom: spacing.lg }}>
          {purchasePaise > 0 && (
            <Text style={{ fontSize: font.small, color: colors.textMuted, marginBottom: spacing.xs }}>
              Purchase: {formatKg(grams / 1000)} × {paiseToINR(ratePaise)}/kg
            </Text>
          )}
          <Row label="Old outstanding" value={paiseToINR(oldPaise)} />
          <Row label="+ Purchase" value={paiseToINR(purchasePaise)} />
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: spacing.xs }} />
          <Row label="You will owe them" value={paiseToINR(oldPaise + purchasePaise)} color={colors.due} bold />
        </Card>
      )}
      <Button title={id ? 'Save changes' : 'Add supplier'} icon="checkmark" onPress={submit} loading={isSubmitting} />
    </Screen>
  );
}
