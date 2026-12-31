import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorMessage } from '../api/client';
import { paymentsApi } from '../api/endpoints';
import { useAllocatePayment, useCustomer } from '../api/hooks';
import { useToast } from '../components/Toast';
import { Screen } from '../components/Screen';
import { ErrorState, Loading } from '../components/ui';
import { PaymentForm } from '../forms/PaymentForm';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatINR } from '../utils/money';

/**
 * Receive a lump-sum payment from a customer. The server applies it to the
 * outstanding, then the oldest unpaid sales, with one payment record per target.
 */
export function CollectPaymentScreen({ route, navigation }: RootScreenProps<'CollectPayment'>) {
  const { customerId, deduction } = route.params;
  const { data: customer, isLoading, error, refetch } = useCustomer(customerId);
  const allocate = useAllocatePayment(customerId);
  const [submitError, setSubmitError] = useState<string>();
  const toast = useToast();

  if (isLoading) return <Loading />;
  if (error || !customer) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  return (
    <Screen>
      <Text style={styles.shop}>{customer.ownerName}</Text>
      <Text style={styles.hint}>{deduction ? 'Lowers what they owe without any money received. It comes off' : 'This pays'} old dues first, then the oldest unpaid sales.</Text>
      <PaymentForm
        allowSplit={!deduction}
        deduction={deduction}
        amountLabel={deduction ? 'Amount to deduct' : undefined}
        duePaise={Math.round(customer.stats.outstandingBalance * 100)}
        submitError={submitError}
        submitLabel={deduction ? 'Save deduction' : 'Save payment'}
        onSubmit={async (input) => {
          setSubmitError(undefined);
          try {
            const res = await allocate.mutateAsync(input);
            const n = new Set(res.payments.flatMap((p) => p.saleId ?? [])).size;
            const old = res.payments.some((p) => !p.saleId) ? ' and old dues' : '';
            // One id per receipt: a cash + online split is two.
            const receipts = [...new Map(res.payments.map((p) => [p.receiptId, p.id])).values()];
            toast({
              message: deduction
                ? `${formatINR(res.totalAllocated)} deducted for ${customer.ownerName}.`
                : `${formatINR(res.totalAllocated)} received from ${customer.ownerName}, applied to ${n} sale${n === 1 ? '' : 's'}${old}.`,
              // Deleting one record of a receipt removes all of that receipt.
              undo: async () => {
                for (const id of receipts) await paymentsApi.remove(id);
              },
            });
            navigation.goBack();
          } catch (e) {
            setSubmitError(errorMessage(e));
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  shop: { fontSize: font.title, fontWeight: '800', color: colors.text },
  hint: { fontSize: font.small, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
});
