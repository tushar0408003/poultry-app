import { Ionicons } from '@expo/vector-icons';
import { useLayoutEffect } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useDeleteSale, useSale } from '../api/hooks';
import { PaymentRow } from '../components/ledger';
import { Screen } from '../components/Screen';
import { HeroStat } from '../components/StatCard';
import { Avatar, Button, Card, Divider, ErrorState, IconButton, Loading, Row, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, radius, spacing } from '../theme';
import { formatDate, formatDateShort } from '../utils/dates';
import { formatINR, formatKg, paiseToINR, saleDeductionPaise, saleDuePaise, salePaidPaise } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';
import { useToast } from '../components/Toast';

export function SaleDetailScreen({ route, navigation }: RootScreenProps<'SaleDetail'>) {
  const { id } = route.params;
  const { data: sale, isLoading, error, refetch } = useSale(id);
  const pull = usePullToRefresh(refetch);
  const deleteSale = useDeleteSale();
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
  const deducted = saleDeductionPaise(sale);
  const due = saleDuePaise(sale);
  const totalPaise = Math.round(sale.totalAmount * 100);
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
        {sale.customer && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
      </Pressable>

      <HeroStat
        label={due > 0 ? 'Still due' : deducted > 0 ? 'Settled' : 'Fully paid'}
        value={paiseToINR(due > 0 ? due : totalPaise)}
        color={due > 0 ? colors.due : colors.received}
      >
        {due > 0 && (
          <>
            <View style={styles.bar} accessible accessibilityLabel={`${paiseToINR(paid)} of ${formatINR(sale.totalAmount)} received`}>
              <View style={[styles.barFill, { width: `${paidShare}%` }]} />
            </View>
            <Text style={styles.barText}>
              <Text style={{ color: colors.received, fontWeight: '700' }}>{paiseToINR(paid)} received</Text> of {formatINR(sale.totalAmount)}
            </Text>
          </>
        )}
        {/* A customer can pay more than the sale; the extra comes off their balance. */}
        {paid > totalPaise && <Text style={styles.barText}>{paiseToINR(paid)} received, {paiseToINR(paid - totalPaise)} more than this sale</Text>}
        <View>
          <Divider />
          {deducted > 0 && <Row label="Deducted" value={paiseToINR(deducted)} color={colors.partial} />}
          <Row label="Weight" value={formatKg(sale.weight)} />
          {perKg && <Row label="Rate" value={`≈ ${perKg} / kg`} />}
          {sale.notes ? <Text style={styles.notes}>{sale.notes}</Text> : null}
        </View>
        {due > 0 && (
          <Button
            title={`Receive ${paiseToINR(due)}`}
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
          sale.payments.map((p, i) => (
            <PaymentRow
              key={p.id}
              payment={p}
              last={i === sale.payments.length - 1}
              // Money received with the sale is part of the sale; other payments open on their own (delete is there).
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
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  shop: { flex: 1, fontSize: font.body + 1, fontWeight: '600', color: colors.text },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.dueBg, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5, backgroundColor: colors.received },
  barText: { fontSize: font.label, color: colors.textMuted },
  notes: { fontSize: font.body, color: colors.text, marginTop: spacing.sm },
  none: { color: colors.textMuted, paddingVertical: spacing.lg },
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
});
