import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { errorMessage } from "../api/client";
import { useAllPayments } from "../api/hooks";
import type { CustomerSummary, PaymentMode } from "../api/types";
import { CustomerPicker } from "../components/CustomerPicker";
import { DateField } from "../components/DateField";
import { DayHeader, PaymentRow } from "../components/ledger";
import { useListBottomPadding } from "../components/Screen";
import { Chip, EmptyState, ErrorState, Input, Loading } from "../components/ui";
import type { RootScreenProps } from "../navigation/types";
import { colors, font, gutter, spacing } from "../theme";
import { formatINR } from "../utils/money";
import { mergeReceipts } from "../utils/receipts";
import { useDebounced } from "../utils/useDebounced";
import { usePullToRefresh } from "../utils/usePullToRefresh";

// Tapping the selected mode again shows all.
const MODE_OPTIONS: { value: PaymentMode; label: string }[] = [
  { value: "CASH", label: "Cash" },
  { value: "ONLINE", label: "Online" },
];

/** Every payment received, newest first, filterable like the Sales list: the "See all payments" target from Home. */
export function PaymentsScreen({ navigation }: RootScreenProps<"Payments">) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search.trim());
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();
  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [mode, setMode] = useState<PaymentMode | undefined>();

  const query = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      from,
      to,
      customerId: customer?.id,
      paymentMode: mode,
    }),
    [debouncedSearch, from, to, customer, mode],
  );
  const {
    data,
    isLoading,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useAllPayments(query);
  const pull = usePullToRefresh(refetch);
  const listBottom = useListBottomPadding();
  // shortcut: a payment split across a page boundary shows as two rows until the next page loads.
  const payments = mergeReceipts(data?.pages.flatMap((p) => p.items) ?? []);
  const dayTotals = new Map(
    data?.pages.flatMap((p) => p.dayTotals ?? []).map((d) => [d.date, d]),
  );
  const hasFilters = !!(debouncedSearch || from || to || customer || mode);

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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Same day in both = one day; picking a From after To (or To before From) moves the other along. */}
        <DateField
          chip
          placeholder="From"
          value={from ?? ""}
          onChange={(d) => {
            setFrom(d || undefined);
            if (d && to && d > to) setTo(d);
          }}
        />
        <DateField
          chip
          placeholder="To"
          value={to ?? ""}
          minimumDate={from}
          onChange={(d) => {
            setTo(d || undefined);
            if (d && from && d < from) setFrom(d);
          }}
        />
        <CustomerPicker
          chip
          value={customer}
          onChange={setCustomer}
          placeholder="Any customer"
        />
        {MODE_OPTIONS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            active={mode === o.value}
            onPress={() => setMode(mode === o.value ? undefined : o.value)}
          />
        ))}
      </ScrollView>
      {!isLoading && !error && (
        <Text style={styles.count}>
          {payments.length}
          {hasNextPage ? "+" : ""} payment{payments.length === 1 ? "" : "s"}
          {hasFilters ? " found" : ""}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      data={payments}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: listBottom }}
      renderItem={({ item: p, index }) => {
        const day = dayTotals.get(p.paymentDate);
        return (
          <>
            {p.paymentDate !== payments[index - 1]?.paymentDate && (
              <DayHeader date={p.paymentDate}>
                {day && (
                  <View style={styles.dayTotals}>
                    {mode !== "ONLINE" && (
                      <Text style={styles.dayLabel}>
                        Cash <Text style={[styles.dayAmount, { color: colors.received }]}>{formatINR(day.cash)}</Text>
                      </Text>
                    )}
                    {mode !== "CASH" && (
                      <Text style={styles.dayLabel}>
                        Online <Text style={[styles.dayAmount, { color: colors.online }]}>{formatINR(day.online)}</Text>
                      </Text>
                    )}
                  </View>
                )}
              </DayHeader>
            )}
            <View style={{ paddingHorizontal: gutter, backgroundColor: colors.background }}>
              <PaymentRow
                payment={p}
                showCustomer
                // Same as Home: a payment made with a sale opens that sale, others open to edit.
                onPress={() =>
                  p.source === "SALE_ENTRY" && p.saleId
                    ? navigation.navigate("SaleDetail", { id: p.saleId })
                    : navigation.navigate("EditPayment", { id: p.id })
                }
              />
            </View>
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
            icon="wallet-outline"
            message={
              hasFilters
                ? "No payments match these filters."
                : "No payments received yet."
            }
          />
        )
      }
      ListFooterComponent={
        isFetchingNextPage ? (
          <ActivityIndicator style={{ margin: spacing.lg }} />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  dayTotals: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg + 4, rowGap: 2 },
  dayLabel: { fontSize: font.body, color: colors.textMuted },
  dayAmount: { fontWeight: "700", fontVariant: ["tabular-nums"] },
  filters: {
    padding: spacing.lg,
    paddingHorizontal: gutter,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  count: { color: colors.textMuted, fontSize: font.small },
});
