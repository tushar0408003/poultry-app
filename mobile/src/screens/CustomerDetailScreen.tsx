import { useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useCustomer, useCustomerPayments, useDeleteCustomer, useSalesInfinite } from '../api/hooks';
import { PaymentRow, SaleRow } from '../components/ledger';
import { Screen } from '../components/Screen';
import { HeroStat, StatStrip } from '../components/StatCard';
import { Avatar, Button, Card, EmptyState, ErrorState, IconButton, Loading, Row, Segmented, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { mergeReceipts } from '../utils/receipts';
import { usePullToRefresh } from '../utils/usePullToRefresh';

/** Customer profile: lifetime totals, outstanding balance, sales and payment history. */
export function CustomerDetailScreen({ route, navigation }: RootScreenProps<'CustomerDetail'>) {
  const { id } = route.params;
  const { data: customer, isLoading, error, refetch } = useCustomer(id);
  const sales = useSalesInfinite({ customerId: id });
  const payments = useCustomerPayments(id);
  const deleteCustomer = useDeleteCustomer();
  const [tab, setTab] = useState<'sales' | 'payments'>('sales');
  const pull = usePullToRefresh(() => Promise.all([refetch(), sales.refetch(), payments.refetch()]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: customer?.ownerName ?? 'Customer',
      headerTitle: customer
        ? () => (
            <View style={styles.headerTitle}>
              <Avatar name={customer.ownerName} size={36} />
              <Text style={styles.headerName} numberOfLines={1}>
                {customer.ownerName}
              </Text>
            </View>
          )
        : undefined,
      headerRight: () => (
        <View style={styles.headerActions}>
          {customer?.phone ? (
            <IconButton icon="call-outline" label={`Call ${customer.ownerName}`} onPress={() => Linking.openURL(`tel:${customer.phone}`)} />
          ) : null}
          <IconButton icon="create-outline" label="Edit customer" onPress={() => navigation.navigate('CustomerForm', { id })} />
        </View>
      ),
    });
  }, [navigation, customer, id]);

  if (isLoading) return <Loading />;
  if (error || !customer) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  const s = customer.stats;
  const saleItems = sales.data?.pages.flatMap((p) => p.items) ?? [];
  const paymentItems = mergeReceipts(payments.data?.pages.flatMap((p) => p.items) ?? []);
  const active = tab === 'sales' ? sales : payments;

  const hasHistory = s.salesCount > 0 || s.onlinePayment + s.offlinePayment > 0;
  const confirmDelete = () =>
    Alert.alert(
      'Delete customer?',
      hasHistory
        ? `${customer.ownerName} and all their history (${s.salesCount} sale${s.salesCount === 1 ? '' : 's'} and every payment received) will be deleted. This cannot be undone.`
        : `${customer.ownerName} will be removed. This cannot be undone.`,
      [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCustomer.mutateAsync(id);
            navigation.goBack();
          } catch (e) {
            Alert.alert('Could not delete', errorMessage(e));
          }
        },
      },
      ],
    );

  return (
    <Screen
      {...pull}
    >
      {customer.address ? <Text style={styles.contact}>{customer.address}</Text> : null}

      <HeroStat
        label={s.outstandingBalance > 0 ? 'Owes you' : 'Balance'}
        value={s.outstandingBalance > 0 ? formatINR(s.outstandingBalance) : 'No dues'}
        color={s.outstandingBalance > 0 ? colors.due : colors.received}
      >
        <View>
          {customer.outstanding > 0 && <Row label="Old dues" value={formatINR(customer.outstanding)} />}
          <Row label="+ Sales" value={formatINR(s.sales)} />
          <Row label="− Received" value={formatINR(s.onlinePayment + s.offlinePayment)} color={colors.received} />
        </View>
        <View style={styles.actions}>
          {s.outstandingBalance > 0 && (
            <Button
              title="Receive"
              variant="success"
              icon="cash-outline"
              onPress={() => navigation.navigate('CollectPayment', { customerId: id })}
              style={{ flex: 1 }}
            />
          )}
          <Button
            title="Balance sheet"
            variant="secondary"
            icon="document-text-outline"
            onPress={() => navigation.navigate('CustomerLedger', { customerId: id })}
            style={{ flex: 1 }}
          />
        </View>
      </HeroStat>

      <View style={{ height: spacing.md }} />
      <StatStrip
        items={[
          { label: 'Bought', value: formatKg(s.weight), footnote: `${s.salesCount} sale${s.salesCount === 1 ? '' : 's'}` },
          { label: 'Cash paid', value: formatINR(s.offlinePayment), color: colors.received },
          {
            label: 'Online paid',
            value: formatINR(s.onlinePayment),
            color: colors.received,
            footnote: s.lastPaymentDate ? `Last ${formatDate(s.lastPaymentDate)}` : undefined,
          },
        ]}
      />

      <SectionTitle>History</SectionTitle>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sales', label: `Sales · ${s.salesCount}` },
          { value: 'payments', label: payments.data ? `Payments · ${paymentItems.length}${payments.hasNextPage ? '+' : ''}` : 'Payments' },
        ]}
      />
      <Card style={styles.list}>
        {active.isLoading ? (
          <ActivityIndicator style={{ margin: spacing.lg }} />
        ) : active.error ? (
          <ErrorState message={errorMessage(active.error)} onRetry={active.refetch} />
        ) : tab === 'sales' ? (
          saleItems.length === 0 ? (
            <EmptyState message="No sales yet." />
          ) : (
            saleItems.map((sale) => (
              <SaleRow
                key={sale.id}
                sale={sale}
                showCustomer={false}
                onPress={() => navigation.navigate('SaleDetail', { id: sale.id })}
              />
            ))
          )
        ) : paymentItems.length === 0 ? (
          <EmptyState message="No payments yet." />
        ) : (
          <View style={{ paddingHorizontal: spacing.lg }}>
            {paymentItems.map((p) => (
              <PaymentRow key={p.id} payment={p} />
            ))}
          </View>
        )}
      </Card>
      {active.hasNextPage && (
        <Button title="Load more" variant="secondary" onPress={() => active.fetchNextPage()} loading={active.isFetchingNextPage} style={{ marginTop: spacing.md }} />
      )}

      {/* Destructive, so quiet and at the very bottom. */}
      <Pressable
        accessibilityRole="button"
        onPress={confirmDelete}
        disabled={deleteCustomer.isPending}
        hitSlop={8}
        style={({ pressed }) => [styles.delete, (pressed || deleteCustomer.isPending) && { opacity: 0.6 }]}
      >
        <Text style={styles.deleteText}>{deleteCustomer.isPending ? 'Deleting…' : 'Delete customer'}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: 220 },
  headerName: { fontSize: font.title, fontWeight: '700', color: colors.text, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  contact: { fontSize: font.label, color: colors.textMuted, marginBottom: spacing.md },
  delete: { alignSelf: 'center', marginTop: spacing.xl, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  deleteText: { fontSize: font.label, fontWeight: '700', color: colors.danger },
  list: { padding: 0, overflow: 'hidden', marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md },
});
