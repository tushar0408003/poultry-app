import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorMessage } from '../api/client';
import { useAddPayment, useCustomer, useSale } from '../api/hooks';
import { Screen } from '../components/Screen';
import { ErrorState, Loading } from '../components/ui';
import { PaymentForm } from '../forms/PaymentForm';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR, saleDuePaise } from '../utils/money';

/** Records a later payment against one sale; any amount above it goes to the customer's other dues. */
export function AddPaymentScreen({ route, navigation }: RootScreenProps<'AddPayment'>) {
  const { saleId } = route.params;
  const { data: sale, isLoading, error, refetch } = useSale(saleId);
  const addPayment = useAddPayment(saleId);
  // The customer's total due lets one payment clear this sale and their other dues too.
  const customer = useCustomer(sale?.customerId ?? '');
  const [submitError, setSubmitError] = useState<string>();

  // The form's limit is fixed when it opens, so wait for the customer's total due.
  if (isLoading || customer.isLoading) return <Loading />;
  if (error || !sale) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  return (
    <Screen>
      <Text style={styles.context}>
        {sale.customer?.ownerName} · {formatDate(sale.saleDate)} · Sale {formatINR(sale.totalAmount)}
      </Text>
      <PaymentForm
        allowSplit
        duePaise={saleDuePaise(sale)}
        // shortcut: this is the all-time balance; the server counts only debts dated on or before the
        // payment date and rejects the excess with a clear message.
        maxPaise={Math.round((customer.data?.stats.outstandingBalance ?? 0) * 100)}
        maxLabel="All dues"
        minimumDate={sale.saleDate}
        submitError={submitError}
        onSubmit={async (input) => {
          setSubmitError(undefined);
          try {
            await addPayment.mutateAsync(input);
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
  context: { fontSize: font.body, color: colors.textMuted, marginBottom: spacing.md },
});
