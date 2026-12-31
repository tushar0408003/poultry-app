import { useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useAllPayments, useCustomer, useCustomerPayments, useSalesInfinite } from '../api/hooks';
import { PaymentRow, SaleRow } from '../components/ledger';
import { Screen } from '../components/Screen';
import { HeroStat } from '../components/StatCard';
import { Avatar, Button, Card, EmptyState, ErrorState, IconButton, Loading, Row, Segmented, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { daysAgo } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { mergeReceipts } from '../utils/receipts';
import { usePullToRefresh } from '../utils/usePullToRefresh';
import { whatsappUrl } from '../utils/whatsapp';

/** Customer profile: lifetime totals, outstanding balance, sales and payment history. */
export function CustomerDetailScreen({ route, navigation }: RootScreenProps<'CustomerDetail'>) {
  const { id } = route.params;
  const { data: customer, isLoading, error, refetch } = useCustomer(id);
  const sales = useSalesInfinite({ customerId: id });
  const payments = useCustomerPayments(id);
  const deductions = useAllPayments({ customerId: id, paymentMode: 'DEDUCTION' });
  const [tab, setTab] = useState<'sales' | 'payments' | 'deductions'>('sales');
  const pull = usePullToRefresh(() => Promise.all([refetch(), sales.refetch(), payments.refetch(), deductions.refetch()]));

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
  const deductionItems = mergeReceipts(deductions.data?.pages.flatMap((p) => p.items) ?? []);
  const active = { sales, payments, deductions }[tab];
  const rows = tab === 'deductions' ? deductionItems : paymentItems;

  return (
    <Screen
      {...pull}
    >
      {customer.address ? <Text style={styles.contact}>{customer.address}</Text> : null}

      <HeroStat
        label={`${s.outstandingBalance > 0 ? 'Owes you' : 'Balance'}${s.lastPaymentDate ? ` · last paid ${daysAgo(s.lastPaymentDate)}` : ''}`}
        value={s.outstandingBalance > 0 ? formatINR(s.outstandingBalance) : 'No dues'}
        color={s.outstandingBalance > 0 ? colors.due : colors.received}
      >
        <View>
          {customer.outstanding > 0 && <Row label="Old dues" value={formatINR(customer.outstanding)} />}
          <Row label={`+ Sales · ${formatKg(s.weight)}`} value={formatINR(s.sales)} />
          <Row label="− Received" value={formatINR(s.onlinePayment + s.offlinePayment)} color={colors.received} />
          {s.deduction ? <Row label="− Deducted" value={formatINR(s.deduction)} color={colors.partial} /> : null}
        </View>
        <View style={styles.actions}>
          {s.outstandingBalance > 0 && (
            <Button
              title="Receive"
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
        {customer.phone && s.outstandingBalance > 0 ? (
          <Button
            title="Send balance on WhatsApp"
            variant="secondary"
            icon="logo-whatsapp"
            onPress={() =>
              Linking.openURL(
                whatsappUrl(customer.phone, `Namaste ${customer.ownerName}, your balance due is ${formatINR(s.outstandingBalance)}. Thank you.`),
              ).catch(() => Alert.alert('Could not open WhatsApp'))
            }
          />
        ) : null}
      </HeroStat>

      <SectionTitle>History</SectionTitle>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sales', label: `Sales · ${s.salesCount}` },
          { value: 'payments', label: payments.data ? `Payments · ${paymentItems.length}${payments.hasNextPage ? '+' : ''}` : 'Payments' },
          { value: 'deductions', label: 'Deductions' },
        ]}
      />
      {tab === 'deductions' && s.outstandingBalance > 0 && (
        <Button
          title="Add deduction"
          variant="secondary"
          icon="remove-circle-outline"
          onPress={() => navigation.navigate('CollectPayment', { customerId: id, deduction: true })}
          style={{ marginTop: spacing.md }}
        />
      )}
      <Card style={styles.list}>
        {active.isLoading ? (
          <ActivityIndicator style={{ margin: spacing.lg }} />
        ) : active.error ? (
          <ErrorState message={errorMessage(active.error)} onRetry={active.refetch} />
        ) : tab === 'sales' ? (
          saleItems.length === 0 ? (
            <EmptyState message="No sales yet." action={{ label: 'Add a sale', onPress: () => navigation.navigate('Main', { screen: 'AddSale' }) }} />
          ) : (
            saleItems.map((sale, i) => (
              <SaleRow
                key={sale.id}
                sale={sale}
                showCustomer={false}
                last={i === saleItems.length - 1}
                onPress={() => navigation.navigate('SaleDetail', { id: sale.id })}
              />
            ))
          )
        ) : rows.length === 0 ? (
          <EmptyState message={tab === 'deductions' ? 'No deductions yet.' : 'No payments yet.'} />
        ) : (
          <View style={{ paddingHorizontal: spacing.lg }}>
            {rows.map((p, i) => (
              <PaymentRow
                key={p.id}
                payment={p}
                last={i === rows.length - 1}
                onPress={() =>
                  p.source === 'SALE_ENTRY' && p.saleId
                    ? navigation.navigate('EditSale', { id: p.saleId })
                    : navigation.navigate('EditPayment', { id: p.id })
                }
              />
            ))}
          </View>
        )}
      </Card>
      {active.hasNextPage && (
        <Button title="Load more" variant="secondary" onPress={() => active.fetchNextPage()} loading={active.isFetchingNextPage} style={{ marginTop: spacing.md }} />
      )}

    </Screen>
  );
}

const styles = StyleSheet.create({
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: 220 },
  headerName: { fontSize: font.title, fontWeight: '700', color: colors.text, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  contact: { fontSize: font.label, color: colors.textMuted, marginBottom: spacing.md },
  list: { padding: 0, overflow: 'hidden', marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md },
});
