import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useListBottomPadding } from '../components/Screen';
import { errorMessage } from '../api/client';
import { useSalesInfinite } from '../api/hooks';
import type { CustomerSummary, PaymentStatus } from '../api/types';
import { CustomerPicker } from '../components/CustomerPicker';
import { DateField } from '../components/DateField';
import { DayHeader, SaleRow } from '../components/ledger';
import { Chip, EmptyState, ErrorState, Input, Loading } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, gutter, spacing } from '../theme';
import { formatINR, formatKg } from '../utils/money';
import { useDebounced } from '../utils/useDebounced';
import { usePullToRefresh } from '../utils/usePullToRefresh';

// Tapping the selected status again shows all.
const STATUS_OPTIONS: { value: PaymentStatus; label: string }[] = [
  { value: 'UNPAID', label: 'Due' },
  { value: 'PARTIAL', label: 'Part paid' },
  { value: 'PAID', label: 'Paid' },
];

/** Every sale, newest first, with filters: the "See all" target from Home. */
export function TransactionsScreen({ navigation }: RootScreenProps<'Transactions'>) {
  const [search, setSearch] = useState('');
  const [date, setDate] = useState<string | undefined>();
  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [status, setStatus] = useState<PaymentStatus | undefined>();
  const debouncedSearch = useDebounced(search.trim());

  const query = useMemo(
    () => ({ search: debouncedSearch || undefined, date, customerId: customer?.id, status }),
    [debouncedSearch, date, customer, status],
  );
  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useSalesInfinite(query);
  const pull = usePullToRefresh(refetch);
  const listBottom = useListBottomPadding();
  const sales = data?.pages.flatMap((p) => p.items) ?? [];
  const dayTotals = new Map(data?.pages.flatMap((p) => p.dayTotals ?? []).map((d) => [d.date, d]));
  const total = data?.pages[0]?.total ?? 0;
  const hasFilters = !!(debouncedSearch || date || customer || status);

  const header = (
    <View style={styles.filters}>
      <Input
        icon="search-outline"
        value={search}
        onChangeText={setSearch}
        placeholder="Search name, phone or amount"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <DateField chip value={date ?? ''} onChange={(d) => setDate(d || undefined)} />
        <CustomerPicker chip value={customer} onChange={setCustomer} placeholder="Any customer" />
        {STATUS_OPTIONS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            active={status === o.value}
            onPress={() => setStatus(status === o.value ? undefined : o.value)}
          />
        ))}
      </ScrollView>
      {!isLoading && !error && (
        <Text style={styles.count}>
          {total} sale{total === 1 ? '' : 's'}
          {hasFilters ? ' found' : ''}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      data={sales}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: listBottom }}
      renderItem={({ item, index }) => {
        const day = dayTotals.get(item.saleDate);
        return (
          <>
            {item.saleDate !== sales[index - 1]?.saleDate && (
              <DayHeader date={item.saleDate}>
                {day && (
                  <Text style={styles.dayTotals}>
                    {day.count} sale{day.count === 1 ? '' : 's'} · {formatKg(day.weight)} · <Text style={styles.dayAmount}>{formatINR(day.totalAmount)}</Text>
                  </Text>
                )}
              </DayHeader>
            )}
            <SaleRow sale={item} onPress={() => navigation.navigate('SaleDetail', { id: item.id })} />
          </>
        );
      }}
      onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
      onEndReachedThreshold={0.4}
      {...pull}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        isLoading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : (
          <EmptyState
            message={hasFilters ? 'No sales match these filters.' : 'No sales recorded yet.'}
            action={hasFilters ? undefined : { label: 'Add your first sale', onPress: () => navigation.navigate('Main', { screen: 'AddSale' }) }}
          />
        )
      }
      ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.lg }} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  filters: { padding: spacing.lg, paddingHorizontal: gutter, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  dayTotals: { fontSize: font.body, color: colors.textMuted },
  dayAmount: { fontWeight: '700', color: colors.sales, fontVariant: ['tabular-nums'] },
  count: { color: colors.textMuted, fontSize: font.small },
});
