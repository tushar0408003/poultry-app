import { useLayoutEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useCustomerLedger, useSupplierLedger } from '../api/hooks';
import type { SupplierLedgerEntry } from '../api/types';
import { useListBottomPadding } from '../components/Screen';
import { HeroStat } from '../components/StatCard';
import { Button, EmptyState, ErrorState, Loading, Row, SectionTitle } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, gutter, radius, spacing } from '../theme';
import { balanceSheetHtml } from '../utils/balanceSheetHtml';
import { formatDate, todayString } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { sharePdf } from '../utils/sharePdf';
import { usePullToRefresh } from '../utils/usePullToRefresh';

type Entry = Omit<SupplierLedgerEntry, 'type' | 'rate'> & { rate?: number | null };

/** Words that differ between the supplier and customer balance sheets. */
interface Labels {
  added: string;
  paid: string;
  balance: (closing: number) => string;
  empty: string;
}

const SUPPLIER: Labels = {
  added: 'Purchases',
  paid: 'Paid',
  balance: (b) => (b < 0 ? 'Advance paid' : 'Balance to pay'),
  empty: 'No purchases or payments yet.',
};

const CUSTOMER: Labels = {
  added: 'Sales',
  paid: 'Received',
  balance: (b) => (b < 0 ? 'Advance received' : 'Balance due'),
  empty: 'No sales or payments yet.',
};

interface SheetData {
  ownerName: string;
  openingBalance: number;
  added: number;
  paid: number;
  totalDeductions?: number;
  closingBalance: number;
  entries: Entry[];
}

/**
 * Supplier balance sheet: old dues, then every purchase and payment in date order
 * with the running balance after each line.
 */
export function SupplierLedgerScreen({ route, navigation }: RootScreenProps<'SupplierLedger'>) {
  const query = useSupplierLedger(route.params.supplierId);
  const d = query.data;
  return (
    <BalanceSheet navigation={navigation} query={query} labels={SUPPLIER} data={d && { ...d, added: d.totalPurchases, paid: d.totalPaid }} />
  );
}

/** Customer balance sheet: old dues, then every sale and payment received, with the running balance. */
export function CustomerLedgerScreen({ route, navigation }: RootScreenProps<'CustomerLedger'>) {
  const query = useCustomerLedger(route.params.customerId);
  const d = query.data;
  return (
    <BalanceSheet navigation={navigation} query={query} labels={CUSTOMER} data={d && { ...d, added: d.totalSales, paid: d.totalReceived }} />
  );
}

function BalanceSheet({
  navigation,
  query: { isLoading, error, refetch },
  labels: l,
  data,
}: {
  navigation: { setOptions: (o: { title: string }) => void };
  query: { isLoading: boolean; error: unknown; refetch: () => Promise<unknown> };
  labels: Labels;
  data: SheetData | undefined;
}) {
  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Balance sheet' });
  }, [navigation]);
  const pull = usePullToRefresh(refetch);
  const bottomPadding = useListBottomPadding();
  const [sharing, setSharing] = useState(false);

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  const hasEntries = !(data.entries.length <= 1 && data.openingBalance === 0);
  const share = async () => {
    setSharing(true);
    try {
      const html = balanceSheetHtml({ ...data, balanceLabel: l.balance(data.closingBalance), addedLabel: l.added, paidLabel: l.paid }, todayString());
      await sharePdf(html, `Balance sheet - ${data.ownerName}`);
    } catch (e) {
      Alert.alert('Could not share', errorMessage(e));
    } finally {
      setSharing(false);
    }
  };
  // A FlatList, not Screen: the server sends the whole history, which can run to thousands of lines.
  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={{ padding: spacing.lg, paddingHorizontal: gutter, paddingBottom: bottomPadding }}
      {...pull}
      data={hasEntries ? data.entries : []}
      keyExtractor={(e) => e.id}
      initialNumToRender={15}
      ListHeaderComponent={
        <>
          <Text style={styles.name}>{data.ownerName}</Text>
          <HeroStat
            label={l.balance(data.closingBalance)}
            value={formatINR(Math.abs(data.closingBalance))}
            color={balanceColor(data.closingBalance)}
          >
            <View>
              <Row label="Old dues" value={formatINR(data.openingBalance)} />
              <Row label={`+ ${l.added}`} value={formatINR(data.added)} />
              <Row label={`− ${l.paid}`} value={formatINR(data.paid)} color={colors.received} />
              {data.totalDeductions ? <Row label="− Deducted" value={formatINR(data.totalDeductions)} color={colors.partial} /> : null}
            </View>
          </HeroStat>
          {hasEntries && (
            <Button title="Share as PDF" variant="secondary" icon="share-social-outline" onPress={share} loading={sharing} style={{ marginTop: spacing.md }} />
          )}
          <SectionTitle>Every entry, oldest first</SectionTitle>
        </>
      }
      renderItem={({ item, index }) => <LedgerRow entry={item} first={index === 0} last={index === data.entries.length - 1} paidLabel={l.paid} />}
      ListEmptyComponent={<EmptyState message={l.empty} />}
    />
  );
}

/** One passbook entry: what happened with its + or − amount, then the balance after it on its own line. */
function LedgerRow({ entry: e, first, last, paidLabel }: { entry: Entry; first: boolean; last: boolean; paidLabel: string }) {
  // A sale / purchase can carry money paid at the time too, so only a dated line with nothing added is a plain payment (old dues have no date).
  const paid = e.debit === 0 && !!e.date;
  const opening = !e.date;
  const online = paid && !!e.online;
  const deduction = !!e.deduction;
  const tone = online ? { fg: colors.online, bg: colors.onlineBg } : deduction ? { fg: colors.partial, bg: colors.partialBg } : paid ? { fg: colors.received, bg: colors.receivedBg } : opening ? { fg: colors.textMuted, bg: colors.surface } : { fg: colors.sales, bg: colors.salesBg };
  // Money paid with a sale / purchase, one line per way it came.
  const paidLines = [
    { label: `Cash ${paidLabel.toLowerCase()}`, amount: e.cash ?? 0, color: colors.received },
    { label: `Online ${paidLabel.toLowerCase()}`, amount: e.online ?? 0, color: colors.online },
    { label: paidLabel, amount: e.cash === undefined ? e.credit : 0, color: colors.received }, // server older than the app
  ].filter((p) => !paid && p.amount > 0);
  // The lines below already say how it was paid, so "Sale (received cash)" is just "Sale".
  const description = e.cash !== undefined && paidLines.length ? e.description.replace(/ \((received|paid) [^)]*\)$/, '') : e.description;
  const detail = [
    e.date ? formatDate(e.date) : null,
    e.weight != null ? `${formatKg(e.weight)}${e.rate != null ? ` × ${formatINR(e.rate)}/kg` : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    // Rows draw the card's border themselves, so the list can stay virtualized.
    <View style={[styles.row, first && styles.rowFirst, last && styles.rowLast]}>
      <View style={[styles.icon, { backgroundColor: tone.bg }]}>
        <Ionicons name={online ? 'phone-portrait-outline' : deduction ? 'remove-circle-outline' : paid ? 'cash-outline' : opening ? 'time-outline' : 'receipt-outline'} size={20} color={tone.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.line}>
          <Text style={styles.desc}>{description}</Text>
          <Text style={[styles.amount, { color: tone.fg }]}>{paid ? `− ${formatINR(e.credit)}` : `+ ${formatINR(e.debit)}`}</Text>
        </View>
        {detail ? <Text style={styles.sub}>{detail}</Text> : null}
        {paidLines.map((p) => (
          <View key={p.label} style={styles.line}>
            <Text style={[styles.sub, { flex: 1 }]}>{p.label}</Text>
            <Text style={[styles.amount, { color: p.color }]}>− {formatINR(p.amount)}</Text>
          </View>
        ))}
        <View style={styles.line}>
          <Text style={[styles.sub, { flex: 1 }]}>Balance</Text>
          <Text style={[styles.amount, { color: balanceColor(e.balance) }]}>{formatINR(e.balance)}</Text>
        </View>
      </View>
    </View>
  );
}

const balanceColor = (balance: number) => (balance > 0 ? colors.due : colors.received);

const styles = StyleSheet.create({
  name: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  list: { flex: 1, backgroundColor: colors.canvas },
  row: {
    backgroundColor: colors.background,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderColor: colors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  desc: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  amount: { fontSize: font.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
