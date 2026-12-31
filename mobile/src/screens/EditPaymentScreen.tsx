import { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { errorMessage } from '../api/client';
import { useCustomer, useDeletePayment, usePaymentReceipt, useUpdatePayment } from '../api/hooks';
import { Screen } from '../components/Screen';
import { ErrorState, Loading } from '../components/ui';
import { PaymentForm } from '../forms/PaymentForm';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR } from '../utils/money';
import { modeName } from '../utils/receipts';
import { useToast } from '../components/Toast';

/** Change or delete one payment the user entered (all its parts at once). */
export function EditPaymentScreen({ route, navigation }: RootScreenProps<'EditPayment'>) {
  const { id } = route.params;
  const { data: payment, isLoading, error, refetch } = usePaymentReceipt(id);
  const customer = useCustomer(payment?.customerId ?? '');
  const update = useUpdatePayment(id);
  const remove = useDeletePayment();
  const toast = useToast();
  const [submitError, setSubmitError] = useState<string>();
  const deduction = payment?.paymentMode === 'DEDUCTION';
  const noun = deduction ? 'deduction' : 'payment';

  useLayoutEffect(() => {
    navigation.setOptions({ title: `Edit ${noun}` });
  }, [navigation, noun]);

  if (isLoading || customer.isLoading) return <Loading />;
  if (error || !payment) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  // What they owed before this payment: today's balance plus this payment, which the edit replaces.
  const owedPaise = Math.round(((customer.data?.stats.outstandingBalance ?? 0) + payment.amount) * 100);

  const confirmDelete = () =>
    Alert.alert(
      `Delete this ${noun}?`,
      `${formatINR(payment.amount)} ${modeName(payment.paymentMode).toLowerCase()} on ${formatDate(payment.paymentDate)}.` +
        '\n\nThe customer’s balance goes back up by this amount.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            remove
              .mutateAsync(id)
              .then(() => {
                toast({ message: deduction ? 'Deduction deleted' : 'Payment deleted' });
                navigation.goBack();
              })
              .catch((e) => Alert.alert('Could not delete', errorMessage(e))),
        },
      ],
    );

  return (
    <Screen>
      <Text style={styles.name}>{customer.data?.ownerName ?? payment.customer?.ownerName ?? 'Customer'}</Text>
      <PaymentForm
        duePaise={owedPaise}
        deduction={deduction}
        amountLabel={deduction ? 'Amount to deduct' : undefined}
        dueLabel={`Owed before this ${noun}`}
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
      <Pressable
        accessibilityRole="button"
        onPress={confirmDelete}
        disabled={remove.isPending}
        hitSlop={8}
        style={({ pressed }) => [styles.delete, (pressed || remove.isPending) && { opacity: 0.6 }]}
      >
        <Text style={styles.deleteText}>{remove.isPending ? 'Deleting…' : `Delete this ${noun}`}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
