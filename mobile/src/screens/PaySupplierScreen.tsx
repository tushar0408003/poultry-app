import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorMessage } from '../api/client';
import { suppliersApi } from '../api/endpoints';
import { useAddSupplierPayment, useSupplier } from '../api/hooks';
import { useToast } from '../components/Toast';
import { Screen } from '../components/Screen';
import { ErrorState, Loading } from '../components/ui';
import { PaymentForm } from '../forms/PaymentForm';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatINR } from '../utils/money';

/** Record money paid to a supplier against their balance. */
export function PaySupplierScreen({ route, navigation }: RootScreenProps<'PaySupplier'>) {
  const { supplierId, deduction } = route.params;
  const { data: supplier, isLoading, error, refetch } = useSupplier(supplierId);
  const pay = useAddSupplierPayment(supplierId);
  const [submitError, setSubmitError] = useState<string>();
  const toast = useToast();

  if (isLoading) return <Loading />;
  if (error || !supplier) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  return (
    <Screen>
      <Text style={styles.name}>{supplier.ownerName}</Text>
      {deduction && <Text style={styles.hint}>Lowers what you owe without any money paid.</Text>}
      <PaymentForm
        duePaise={Math.max(Math.round(supplier.stats.balance * 100), 0)}
        dueLabel="Balance to pay"
        deduction={deduction}
        amountLabel={deduction ? 'Amount to deduct' : 'Amount paid'}
        submitError={submitError}
        submitLabel={deduction ? 'Save deduction' : 'Save payment'}
        onSubmit={async (input) => {
          setSubmitError(undefined);
          try {
            const p = await pay.mutateAsync(input);
            toast({ message: deduction ? `${formatINR(p.amount)} deducted from ${supplier.ownerName}.` : `${formatINR(p.amount)} paid to ${supplier.ownerName}.`, undo: () => suppliersApi.removePayment(supplierId, p.id) });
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
  name: { fontSize: font.title, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  hint: { fontSize: font.small, color: colors.textMuted, marginTop: -spacing.sm, marginBottom: spacing.lg },
});
