import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Payment, Sale } from '../api/types';
import { colors, font, spacing } from '../theme';
import { formatDateShort } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { mergeReceipts, type Receipt } from '../utils/receipts';
import { SaleBadge } from './ledger';
import { Avatar, Card, EmptyState, SectionTitle, Segmented } from './ui';

type Tab = 'sales' | 'payments';

/**
 * Home-screen "Recent activity": recent sales and recent payments as two tabs,
 * with compact, easy-to-scan rows.
 */
export function RecentActivity({
  sales,
  payments,
  onOpenSale,
  onOpenPayment,
  onSeeAllSales,
  onSeeAllPayments,
  onAddSale,
}: {
  sales: Sale[];
  payments: Payment[];
  onOpenSale: (id: string) => void;
  /** Tapped payment: received with a sale opens that sale, others open to edit. */
  onOpenPayment: (payment: Receipt) => void;
  onSeeAllSales: () => void;
  onSeeAllPayments: () => void;
  onAddSale: () => void;
}) {
  const [tab, setTab] = useState<Tab>('sales');
  // The server sends extra records so a payment split into parts is not cut off; show 5 payments.
  const receipts = mergeReceipts(payments).slice(0, 5);

  return (
    <>
      <SectionTitle
        right={
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={tab === 'sales' ? 'See all sales' : 'See all payments'}
            hitSlop={14}
            onPress={tab === 'sales' ? onSeeAllSales : onSeeAllPayments}
          >
            <Text style={styles.seeAll}>See all →</Text>
          </Pressable>
        }
      >
        Recent activity
      </SectionTitle>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sales', label: 'Sales' },
          { value: 'payments', label: 'Payments' },
        ]}
      />
      <Card style={styles.card}>
        {tab === 'sales' ? (
          sales.length === 0 ? (
            <EmptyState icon="receipt-outline" message="No sales recorded yet." action={{ label: 'Add your first sale', onPress: onAddSale }} />
          ) : (
            sales.map((s, i) => <SaleItem key={s.id} sale={s} last={i === sales.length - 1} onPress={() => onOpenSale(s.id)} />)
          )
        ) : receipts.length === 0 ? (
          <EmptyState icon="wallet-outline" message="No payments received yet." />
        ) : (
          receipts.map((p, i) => <PaymentItem key={p.id} payment={p} last={i === receipts.length - 1} onPress={() => onOpenPayment(p)} />)
        )}
      </Card>
    </>
  );
}

function SaleItem({ sale, last, onPress }: { sale: Sale; last: boolean; onPress: () => void }) {
  const name = sale.customer?.ownerName ?? 'Unknown customer';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.item, !last && styles.divider, pressed && styles.pressed]}>
      <Avatar name={name} size={38} />
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {formatDateShort(sale.saleDate)} · {formatKg(sale.weight)}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
          {formatINR(sale.totalAmount)}
        </Text>
        <SaleBadge sale={sale} />
      </View>
    </Pressable>
  );
}

function PaymentItem({ payment, last, onPress }: { payment: Receipt; last: boolean; onPress: () => void }) {
  const online = payment.paymentMode === 'ONLINE';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.item, !last && styles.divider, pressed && styles.pressed]}>
      <View style={[styles.avatar, { backgroundColor: online ? colors.onlineBg : colors.receivedBg }]}>
        <Ionicons name={online ? 'phone-portrait-outline' : 'cash-outline'} size={20} color={online ? colors.online : colors.received} />
      </View>
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>
          {payment.customer?.ownerName ?? 'Unknown customer'}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {formatDateShort(payment.paymentDate)} · {payment.modeLabel}
          {payment.covers ? ` · ${payment.covers}` : ''}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.amount, { color: colors.received }]} numberOfLines={1} adjustsFontSizeToFit>
          +{formatINR(payment.amount)}
        </Text>
        {payment.transactionReference ? (
          <Text style={styles.ref} numberOfLines={1}>
            Ref {payment.transactionReference}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden', marginTop: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.surface },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1 },
  title: { fontSize: font.body, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 4, maxWidth: '40%' },
  amount: { fontSize: font.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  ref: { fontSize: font.small, color: colors.textMuted },
  seeAll: { color: colors.primary, fontWeight: '700', fontSize: font.label },
});
