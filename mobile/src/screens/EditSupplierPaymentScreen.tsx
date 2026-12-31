import { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { errorMessage } from '../api/client';
import { useDeleteSupplierPayment, useSupplier, useSupplierPayments, useUpdateSupplierPayment } from '../api/hooks';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { ErrorState, Loading } from '../components/ui';
import { PaymentForm } from '../forms/PaymentForm';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR } from '../utils/money';

/** Change or delete one payment made to a supplier. */
export function EditSupplierPaymentScreen({ route, navigation }: RootScreenProps<'EditSupplierPayment'>) {
  const { supplierId, id } = route.params;
  const { data: supplier, isLoading, error, refetch } = useSupplier(supplierId);
  const payments = useSupplierPayments(supplierId);
  const update = useUpdateSupplierPayment(supplierId, id);
  const remove = useDeleteSupplierPayment(supplierId);
  const toast = useToast();
  const [submitError, setSubmitError] = useState<string>();
  const payment = payments.data?.find((p) => p.id === id);
  const deduction = payment?.paymentMode === 'DEDUCTION';
  const noun = deduction ? 'deduction' : 'payment';

  useLayoutEffect(() => {
    navigation.setOptions({ title: `Edit ${noun}` });
  }, [navigation, noun]);

  // While deleting, the refreshed list no longer has this payment; that is not an error to show.
  if (isLoading || payments.isLoading || remove.isPending || remove.isSuccess) return <Loading />;
  if (!supplier || !payment) {
    const e = error ?? payments.error;
    return <ErrorState message={e ? errorMessage(e) : 'This payment no longer exists.'} onRetry={() => Promise.all([refetch(), payments.refetch()])} />;
  }

  // What was owed before this payment: today's balance plus this payment, which the edit replaces.
  const amountPaise = Math.round(payment.amount * 100);
  const owedPaise = Math.round(supplier.stats.balance * 100) + amountPaise;

  const confirmDelete = () =>
    Alert.alert(`Delete ${noun}?`, `${formatINR(payment.amount)} ${deduction ? 'deducted' : 'paid'} on ${formatDate(payment.paymentDate)} will be removed and added back to the balance.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await remove.mutateAsync(id);
            toast({ message: deduction ? 'Deduction deleted' : 'Payment deleted' });
            navigation.goBack();
          } catch (e) {
            Alert.alert('Could not delete', errorMessage(e));
          }
        },
      },
    ]);

  return (
    <Screen>
      <Text style={styles.name}>{supplier.ownerName}</Text>
      <PaymentForm
        // After an advance the amount may stay or go down, not up: the same limit as the server.
        duePaise={Math.max(owedPaise, amountPaise)}
        dueLabel={owedPaise < amountPaise ? `This ${noun}` : `Owed before this ${noun}`}
        deduction={deduction}
        amountLabel={deduction ? 'Amount to deduct' : 'Amount paid'}
        initial={{
          amount: String(payment.amount),
          paymentMode: payment.paymentMode,
          paymentDate: payment.paymentDate,
          transactionReference: payment.transactionReference,
        }}
        submitLabel="Save changes"
        submitError={submitError}
        onSubmit={async (input) => {
          setSubmitError(undefined);
          try {
            await update.mutateAsync(input);
            navigation.goBack();
          } catch (e) {
            setSubmitError(errorMessage(e));
          }
        }}
      />
      <Pressable accessibilityRole="button" onPress={confirmDelete} hitSlop={8} style={({ pressed }) => [styles.delete, pressed && { opacity: 0.6 }]}>
        <Text style={styles.deleteText}>Delete this {noun}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
