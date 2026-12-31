import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useLayoutEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { z } from 'zod';
import { errorMessage } from '../api/client';
import { useCreateExpense, useDeleteExpense, useExpense, useUpdateExpense } from '../api/hooks';
import { DateField } from '../components/DateField';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { Banner, Button, ErrorState, Field, Input, Loading, Segmented } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { todayString } from '../utils/dates';
import { formatINR, toInputString, toPaise } from '../utils/money';
import { useMoveDateToToday } from '../utils/useToday';

const schema = z.object({
  expenseDate: z.string(),
  category: z.enum(['FEED', 'TRANSPORT', 'WAGES', 'OTHER']),
  amount: z
    .string()
    .trim()
    .min(1, 'Enter the amount')
    .refine((v) => (toPaise(v) ?? 0) > 0, 'Enter a valid amount (up to 2 decimals)'),
  notes: z.string().trim().max(500, 'Note is too long'),
});
type ExpenseFormValues = z.infer<typeof schema>;

/** Add an expense, or change / delete one when opened with an id. */
export function ExpenseFormScreen({ route, navigation }: RootScreenProps<'ExpenseForm'>) {
  const id = route.params?.id;
  const existing = useExpense(id ?? '');
  const create = useCreateExpense();
  const update = useUpdateExpense(id ?? '');
  const remove = useDeleteExpense();
  const toast = useToast();
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    getValues,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { expenseDate: todayString(), category: 'FEED', amount: '', notes: '' },
  });
  useMoveDateToToday(!id, () => getValues('expenseDate'), (d) => setValue('expenseDate', d));

  useLayoutEffect(() => {
    navigation.setOptions({ title: id ? 'Edit expense' : 'Add expense' });
  }, [navigation, id]);

  useEffect(() => {
    const e = existing.data;
    // A background refresh must not overwrite what is being typed.
    if (!e || isDirty) return;
    reset({ expenseDate: e.expenseDate, category: e.category, amount: toInputString(e.amount), notes: e.notes });
  }, [existing.data, isDirty, reset]);

  // While deleting, the refetch of the deleted expense fails; that is not an error to show.
  if (id && (existing.isLoading || remove.isPending || remove.isSuccess)) return <Loading />;
  if (id && !existing.data) return <ErrorState message={errorMessage(existing.error)} onRetry={existing.refetch} />;

  const submit = handleSubmit(async (v) => {
    const input = { ...v, amount: Number(v.amount) };
    try {
      if (id) await update.mutateAsync(input);
      else {
        await create.mutateAsync(input);
        toast({ message: `Expense of ${formatINR(input.amount)} saved` });
      }
      navigation.goBack();
    } catch (e) {
      setError('root', { message: errorMessage(e) });
    }
  });

  const confirmDelete = () =>
    Alert.alert('Delete expense?', 'It will be removed from your expenses and profit. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await remove.mutateAsync(id!);
            toast({ message: 'Expense deleted' });
            navigation.goBack();
          } catch (e) {
            Alert.alert('Could not delete', errorMessage(e));
          }
        },
      },
    ]);

  return (
    <Screen>
      {errors.root?.message && <Banner tone="error" message={errors.root.message} />}
      <Field label="Spent on">
        <Controller
          control={control}
          name="category"
          render={({ field }) => (
            <Segmented<ExpenseFormValues['category']>
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'FEED', label: 'Feed' },
                { value: 'TRANSPORT', label: 'Transport' },
                { value: 'WAGES', label: 'Wages' },
                { value: 'OTHER', label: 'Other' },
              ]}
            />
          )}
        />
      </Field>
      <Field label="Amount" error={errors.amount?.message}>
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <Input
              autoFocus={!id}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              keyboardType="decimal-pad"
              prefix="₹"
              placeholder="0"
              error={!!errors.amount}
              accessibilityLabel="Amount in rupees"
            />
          )}
        />
      </Field>
      <Field label="Date">
        <Controller control={control} name="expenseDate" render={({ field }) => <DateField value={field.value} onChange={field.onChange} />} />
      </Field>
      <Field label="Note (optional)" error={errors.notes?.message}>
        <Controller
          control={control}
          name="notes"
          render={({ field }) => (
            <Input value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} multiline placeholder="What it was for" error={!!errors.notes} />
          )}
        />
      </Field>
      <Button title={id ? 'Save changes' : 'Save expense'} icon="checkmark" onPress={submit} loading={isSubmitting} />
      {id && (
        <Pressable accessibilityRole="button" onPress={confirmDelete} hitSlop={8} style={({ pressed }) => [styles.delete, pressed && { opacity: 0.6 }]}>
          <Text style={styles.deleteText}>Delete this expense</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
