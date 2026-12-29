import { useLayoutEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useDeleteSupplierPayment, useSupplier, useSupplierPayments, useSupplierPurchases } from '../api/hooks';
import type { Purchase, SupplierPayment } from '../api/types';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { HeroStat, StatStrip } from '../components/StatCard';
import { Avatar, Button, Card, EmptyState, ErrorState, IconButton, Loading, Row, Segmented, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';

/** Supplier profile: rate, totals, balance owed, and purchase / payment history. */
export function SupplierDetailScreen({ route, navigation }: RootScreenProps<'SupplierDetail'>) {
  const { id } = route.params;
  const { data: supplier, isLoading, error, refetch } = useSupplier(id);
  const purchases = useSupplierPurchases(id);
  const payments = useSupplierPayments(id);
  const deletePayment = useDeleteSupplierPayment(id);
  const toast = useToast();
  const [tab, setTab] = useState<'purchases' | 'payments'>('purchases');
  const pull = usePullToRefresh(() => Promise.all([refetch(), purchases.refetch(), payments.refetch()]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: supplier?.ownerName ?? 'Supplier',
      headerTitle: supplier
        ? () => (
            <View style={styles.headerTitle}>
              <Avatar name={supplier.ownerName} size={36} />
              <Text style={styles.headerName} numberOfLines={1}>
                {supplier.ownerName}
              </Text>
            </View>
          )
        : undefined,
      headerRight: () => (
        <View style={styles.headerActions}>
          {supplier?.phone ? (
            <IconButton icon="call-outline" label={`Call ${supplier.ownerName}`} onPress={() => Linking.openURL(`tel:${supplier.phone}`)} />
          ) : null}
          <IconButton icon="create-outline" label="Edit supplier" onPress={() => navigation.navigate('SupplierForm', { id })} />
        </View>
      ),
    });
  }, [navigation, supplier, id]);

  if (isLoading) return <Loading />;
  if (error || !supplier) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  const s = supplier.stats;
  const purchaseItems = purchases.data?.pages.flatMap((p) => p.items) ?? [];
  const advance = s.balance < 0;

  const confirmDeletePayment = (p: SupplierPayment) =>
    Alert.alert('Delete payment?', `${formatINR(p.amount)} paid on ${formatDate(p.paymentDate)} will be removed and added back to the balance.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePayment.mutateAsync(p.id);
            toast({ message: 'Payment deleted' });
          } catch (e) {
            Alert.alert('Could not delete', errorMessage(e));
          }
        },
      },
    ]);

  return (
    <Screen
      {...pull}
    >
      {supplier.address ? <Text style={styles.address}>{supplier.address}</Text> : null}

      <HeroStat
        label={s.balance > 0 ? 'You owe' : advance ? 'Advance paid' : 'Balance'}
        value={s.balance === 0 ? 'No dues' : formatINR(Math.abs(s.balance))}
        color={s.balance > 0 ? colors.due : colors.received}
      >
        <View>
          {supplier.outstanding > 0 && <Row label="Old dues" value={formatINR(supplier.outstanding)} />}
          <Row label="+ Purchases" value={formatINR(s.purchases)} />
          <Row label="− Paid" value={formatINR(s.paid)} color={colors.received} />
        </View>
        <View style={styles.actions}>
          {s.balance > 0 && (
            <Button title="Pay" icon="cash-outline" onPress={() => navigation.navigate('PaySupplier', { supplierId: id })} style={styles.action} />
          )}
          <Button
            title="Balance sheet"
            variant="secondary"
            icon="document-text-outline"
            onPress={() => navigation.navigate('SupplierLedger', { supplierId: id })}
            style={styles.action}
          />
        </View>
      </HeroStat>

      <View style={{ height: spacing.md }} />
      <StatStrip
        items={[
          ...(supplier.rate > 0 ? [{ label: 'Rate', value: `${formatINR(supplier.rate)}/kg` }] : []),
          { label: 'Bought', value: formatKg(s.weight), footnote: `${s.purchasesCount} purchase${s.purchasesCount === 1 ? '' : 's'}` },
        ]}
      />
      <Button title="Add purchase" variant={s.balance > 0 ? 'secondary' : 'primary'} icon="add-circle-outline" onPress={() => navigation.navigate('PurchaseForm', { supplierId: id })} style={{ marginTop: spacing.md }} />

      <SectionTitle>History</SectionTitle>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'purchases', label: `Purchases · ${s.purchasesCount}` },
          { value: 'payments', label: `Payments · ${s.paymentsCount}` },
        ]}
      />
      <Card style={styles.list}>
        {tab === 'purchases' ? (
          purchases.isLoading ? (
            <ActivityIndicator style={{ margin: spacing.lg }} />
          ) : purchases.error ? (
            <ErrorState message={errorMessage(purchases.error)} onRetry={purchases.refetch} />
          ) : purchaseItems.length === 0 ? (
            <EmptyState message="No purchases yet." />
          ) : (
            purchaseItems.map((p, i) => (
              <PurchaseRow key={p.id} purchase={p} last={i === purchaseItems.length - 1} onPress={() => navigation.navigate('PurchaseForm', { supplierId: id, id: p.id })} />
            ))
          )
        ) : payments.isLoading ? (
          <ActivityIndicator style={{ margin: spacing.lg }} />
        ) : payments.error ? (
          <ErrorState message={errorMessage(payments.error)} onRetry={payments.refetch} />
        ) : !payments.data?.length ? (
          <EmptyState message={s.paidAtPurchase > 0 ? 'No separate payments yet. Amounts paid with purchases are in the Purchases list.' : 'No payments yet.'} />
        ) : (
          payments.data.map((p, i, all) => <PaymentRow key={p.id} payment={p} last={i === all.length - 1} onPress={() => confirmDeletePayment(p)} />)
        )}
      </Card>
      {tab === 'purchases' && purchases.hasNextPage && (
        <Button
          title="Load more"
          variant="secondary"
          onPress={() => purchases.fetchNextPage()}
          loading={purchases.isFetchingNextPage}
          style={{ marginTop: spacing.md }}
        />
      )}

    </Screen>
  );
}

function PurchaseRow({ purchase: p, last, onPress }: { purchase: Purchase; last: boolean; onPress: () => void }) {
  const paidWith = p.cashPaid + p.onlinePaid;
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.row, last && styles.lastRow, pressed && { backgroundColor: colors.surface }]} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{formatDate(p.purchaseDate)}</Text>
        <Text style={styles.muted}>
          {formatKg(p.weight)} × {formatINR(p.rate)}/kg
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.rowTitle}>{formatINR(p.totalAmount)}</Text>
        {/* Only what was paid WITH this purchase; later payments go against the whole balance. */}
        <Text style={[styles.muted, paidWith > 0 && { color: colors.received, fontWeight: '600' }]}>
          {p.remaining === 0 ? 'Paid in full' : paidWith > 0 ? `${formatINR(paidWith)} paid` : 'On credit'}
        </Text>
      </View>
    </Pressable>
  );
}

function PaymentRow({ payment: p, last, onPress }: { payment: SupplierPayment; last: boolean; onPress: () => void }) {
  return (
    // Tapping only offers to delete (there is no edit), so the row says so.
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Delete this payment"
      style={({ pressed }) => [styles.row, last && styles.lastRow, pressed && { backgroundColor: colors.surface }]}
      onPress={onPress}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{formatDate(p.paymentDate)}</Text>
        <Text style={styles.muted}>
          {p.paymentMode === 'CASH' ? 'Cash' : 'Online'}
          {p.transactionReference ? ` · ${p.transactionReference}` : ''}
          {p.notes ? ` · ${p.notes}` : ''}
        </Text>
      </View>
      <Text style={[styles.rowTitle, { color: colors.received }]}>{formatINR(p.amount)}</Text>
      <Ionicons name="trash-outline" size={20} color={colors.textMuted} style={{ marginLeft: spacing.md }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: 220 },
  headerName: { fontSize: font.title, fontWeight: '700', color: colors.text, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  address: { fontSize: font.label, color: colors.textMuted, marginBottom: spacing.md },
  muted: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  list: { padding: 0, overflow: 'hidden', marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  lastRow: { borderBottomWidth: 0 },
  rowTitle: { fontSize: font.body + 1, fontWeight: '700', color: colors.text },
});
