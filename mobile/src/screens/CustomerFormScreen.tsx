import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useLayoutEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { errorMessage } from '../api/client';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { useCreateCustomer, useCustomer, useDeleteCustomer, useUpdateCustomer } from '../api/hooks';
import { Screen } from '../components/Screen';
import { Banner, Button, Field, Input, Loading } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { useToast } from '../components/Toast';

const schema = z.object({
  ownerName: z.string().trim().min(1, 'Customer name is required').max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\+?\d[\d\s-]{6,18}\d$/.test(v), 'Enter a valid phone number'),
  address: z.string().trim().max(300),
  outstanding: z
    .string()
    .trim()
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), 'Enter an amount like 0, 1500 or 1500.50'),
});
type CustomerFormValues = z.infer<typeof schema>;

export function CustomerFormScreen({ route, navigation }: RootScreenProps<'CustomerForm'>) {
  const id = route.params?.id;
  const existing = useCustomer(id ?? '');
  const create = useCreateCustomer();
  const update = useUpdateCustomer(id ?? '');
  const deleteCustomer = useDeleteCustomer();
  const toast = useToast();

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ownerName: '', phone: '', address: '', outstanding: '' },
  });

  useLayoutEffect(() => navigation.setOptions({ title: id ? 'Edit customer' : 'New customer' }), [navigation, id]);

  useEffect(() => {
    // A background refresh must not overwrite what is being typed.
    if (existing.data && !isDirty) {
      const { ownerName, phone, address, outstanding } = existing.data;
      reset({ ownerName, phone, address, outstanding: String(outstanding) });
    }
  }, [existing.data, isDirty, reset]);

  if (id && existing.isLoading) return <Loading />;

  const submit = handleSubmit(async ({ outstanding, ...rest }) => {
    const values = { ...rest, outstanding: Number(outstanding) };
    try {
      if (id) {
        await update.mutateAsync(values);
        navigation.goBack();
      } else {
        const c = await create.mutateAsync(values);
        navigation.replace('CustomerDetail', { id: c.id });
      }
    } catch (e) {
      setError('root', { message: errorMessage(e) });
    }
  });

  const confirmDelete = () => {
    const c = existing.data;
    if (!id || !c) return;
    const s = c.stats;
    const hasHistory = s.salesCount > 0 || s.onlinePayment + s.offlinePayment > 0;
    Alert.alert(
      'Delete customer?',
      hasHistory
        ? `${c.ownerName} and all their history (${s.salesCount} sale${s.salesCount === 1 ? '' : 's'} and every payment received) will be deleted. This cannot be undone.`
        : `${c.ownerName} will be removed. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCustomer.mutateAsync(id);
              toast({ message: `${c.ownerName} deleted` });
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

  const text = (name: keyof CustomerFormValues, label: string, props: Partial<React.ComponentProps<typeof Input>> = {}) => (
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
      {text('ownerName', 'Customer name', { autoCapitalize: 'words', autoFocus: !id })}
      {text('phone', 'Phone number (optional)', { keyboardType: 'phone-pad' })}
      {text('address', 'Address (optional)', { multiline: true })}
      {text('outstanding', 'Old dues ₹', { keyboardType: 'decimal-pad', placeholder: 'Money owed before this app, 0 if none' })}
      <Button title={id ? 'Save changes' : 'Add customer'} icon="checkmark" onPress={submit} loading={isSubmitting} />

      {/* Destructive, so it lives here behind "Edit" and not on the profile people scroll through. */}
      {id && existing.data && (
        <Pressable
          accessibilityRole="button"
          onPress={confirmDelete}
          disabled={deleteCustomer.isPending}
          hitSlop={8}
          style={({ pressed }) => [styles.delete, (pressed || deleteCustomer.isPending) && { opacity: 0.6 }]}
        >
          <Text style={styles.deleteText}>{deleteCustomer.isPending ? 'Deleting…' : 'Delete customer'}</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  delete: { alignSelf: 'center', marginTop: spacing.xxl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
