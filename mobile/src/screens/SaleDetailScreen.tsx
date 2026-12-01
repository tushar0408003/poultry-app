import { Ionicons } from '@expo/vector-icons';
import { useLayoutEffect } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useDeletePayment, useDeleteSale, useSale } from '../api/hooks';
import type { Payment } from '../api/types';
import { PaymentRow, StatusBadge } from '../components/ledger';
import { Screen } from '../components/Screen';
import { HeroStat } from '../components/StatCard';
import { Avatar, Button, Card, Divider, ErrorState, IconButton, Loading, Row, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, radius, spacing } from '../theme';
import { formatDate, formatDateShort } from '../utils/dates';
import { formatINR, formatKg, paiseToINR, saleDuePaise, salePaidPaise } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';
import { useToast } from '../components/Toast';

export function SaleDetailScreen({ route, navigation }: RootScreenProps<'SaleDetail'>) {
  const { id } = route.params;
  const { data: sale, isLoading, error, refetch } = useSale(id);
  const pull = usePullToRefresh(refetch);
  const deleteSale = useDeleteSale();
  const deletePayment = useDeletePayment();
  const toast = useToast();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: sale ? `Sale · ${formatDateShort(sale.saleDate)}` : 'Sale details',
      headerRight: () => <IconButton icon="create-outline" label="Edit sale" onPress={() => navigation.navigate('EditSale', { id })} />,
    });
  }, [navigation, id, sale]);

  if (isLoading) return <Loading />;
  if (error || !sale) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  const paid = salePaidPaise(sale);
  const due = saleDuePaise(sale);
  const totalPaise = paid + due;
  const paidShare = totalPaise > 0 ? Math.min(100, Math.max(0, (paid / totalPaise) * 100)) : 0;
  const perKg = sale.weight > 0 ? formatINR(Math.round((sale.totalAmount / sale.weight) * 100) / 100) : null;

  const confirmDeleteSale = () => {
    const n = sale.payments.length;
    Alert.alert(
      'Delete this sale?',
      `${formatINR(sale.totalAmount)} sale to ${sale.customer?.ownerName ?? 'customer'} on ${formatDate(sale.saleDate)}.` +
        (n > 0 ? `\n\nIts ${n} payment record${n === 1 ? '' : 's'} (${paiseToINR(salePaidPaise(sale))}) will also be deleted.` : '') +
        '\n\nThis cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSale.mutateAsync(id);
              toast({ message: 'Sale deleted' });
              navigation.goBack();
            } catch (e) {
              Alert.alert('Could not delete', errorMessage(e));
            }
          },
        },
      ],
    );
  };

  const confirmDeletePayment = (p: Payment) => {
    Alert.alert(
      'Delete this payment?',
      `${formatINR(p.amount)} ${p.paymentMode === 'CASH' ? 'cash' : 'online'} on ${formatDate(p.paymentDate)}.\n\n` +
        'Use this only to fix a wrong entry. The whole payment is removed, including any part of it that paid old dues or other sales, and those balances go back up.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            deletePayment
              .mutateAsync(p.id)
              .then(() => toast({ message: 'Payment deleted' }))
              .catch((e) => Alert.alert('Could not delete', errorMessage(e))),
        },
      ],
    );
  };

  return (
    <Screen {...pull}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open customer ${sale.customer?.ownerName ?? ''}`}
        disabled={!sale.customer}
        onPress={() => sale.customer && navigation.navigate('CustomerDetail', { id: sale.customer.id })}
        style={({ pressed }) => [styles.customer, pressed && { backgroundColor: colors.surface }]}
      >
        <Avatar name={sale.customer?.ownerName ?? '?'} size={36} />
        <Text style={styles.shop} numberOfLines={1}>
          {sale.customer?.ownerName ?? 'Unknown customer'}
        </Text>
        {sale.customer && <Text style={styles.view}>View customer</Text>}
        {sale.customer && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
      </Pressable>

      <HeroStat
        label={due > 0 ? 'Still due' : 'Fully paid'}
        value={paiseToINR(due > 0 ? due : paid)}
        color={due > 0 ? colors.due : colors.received}
        right={<StatusBadge status={sale.status} />}
      >
        <View
          style={styles.bar}
          accessible
          accessibilityLabel={`${paiseToINR(paid)} of ${formatINR(sale.totalAmount)} received`}
        >
          <View style={[styles.barFill, { width: `${paidShare}%` }]} />
        </View>
        <Text style={styles.barText}>
          <Text style={{ color: colors.received, fontWeight: '700' }}>{paiseToINR(paid)} received</Text> of {formatINR(sale.totalAmount)}
        </Text>
        <View>
          <Divider />
          <Row label="Weight" value={formatKg(sale.weight)} />
          {perKg && <Row label="Rate" value={`≈ ${perKg} / kg`} />}
          {sale.cashReceived > 0 && <Row label="Cash at sale" value={formatINR(sale.cashReceived)} color={colors.received} />}
          {sale.onlineReceived > 0 && <Row label="Online at sale" value={formatINR(sale.onlineReceived)} color={colors.received} />}
          {sale.notes ? <Text style={styles.notes}>{sale.notes}</Text> : null}
        </View>
        {due > 0 && (
          <Button
            title={`Receive ${paiseToINR(due)}`}
            variant="success"
            icon="cash-outline"
            onPress={() => navigation.navigate('AddPayment', { saleId: id })}
          />
        )}
      </HeroStat>

      <SectionTitle>Payment history</SectionTitle>
      <Card style={{ paddingVertical: 0 }}>
        {sale.payments.length === 0 ? (
          <Text style={styles.none}>No payments received yet.</Text>
        ) : (
          sale.payments.map((p) => (
            <PaymentRow
              key={p.id}
              payment={p}
              onDelete={() => confirmDeletePayment(p)}
              // Money received with the sale is part of the sale; other payments open on their own.
              onPress={() => (p.source === 'SALE_ENTRY' ? navigation.navigate('EditSale', { id }) : navigation.navigate('EditPayment', { id: p.id }))}
            />
          ))
        )}
      </Card>

      <Pressable
        accessibilityRole="button"
        onPress={confirmDeleteSale}
        disabled={deleteSale.isPending}
        hitSlop={8}
        style={({ pressed }) => [styles.delete, (pressed || deleteSale.isPending) && { opacity: 0.6 }]}
      >
        <Text style={styles.deleteText}>{deleteSale.isPending ? 'Deleting…' : 'Delete this sale'}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  customer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    padding: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  shop: { flex: 1, fontSize: font.body + 1, fontWeight: '600', color: colors.text },
  view: { fontSize: font.small + 1, color: colors.textMuted },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.dueBg, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5, backgroundColor: colors.received },
  barText: { fontSize: font.label, color: colors.textMuted },
  notes: { fontSize: font.body, color: colors.text, marginTop: spacing.sm },
  none: { color: colors.textMuted, paddingVertical: spacing.lg },
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
