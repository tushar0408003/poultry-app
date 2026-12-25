import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Payment, Sale } from '../api/types';
import { colors, font, radius, spacing } from '../theme';
import { formatDateShort } from '../utils/dates';
import { formatINR, formatKg } from '../utils/money';
import { mergeReceipts, type Receipt } from '../utils/receipts';
import { StatusBadge } from './ledger';
import { SlidingThumb } from './Glass';
import { Avatar, EmptyState } from './ui';

type Tab = 'sales' | 'payments';

/**
 * Home-screen "Recent activity": recent sales and recent payments as two tabs
 * in one card, with compact, easy-to-scan rows.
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
    <View style={styles.card}>
      <View style={styles.tabs}>
        <SlidingThumb index={tab === 'sales' ? 0 : 1} count={2} inset={spacing.sm} style={styles.tabThumb} />
        <TabButton label="Sales" icon="receipt-outline" active={tab === 'sales'} onPress={() => setTab('sales')} />
        <TabButton label="Payments" icon="wallet-outline" active={tab === 'payments'} onPress={() => setTab('payments')} />
      </View>

      {tab === 'sales' ? (
        sales.length === 0 ? (
          <EmptyState icon="receipt-outline" message="No sales recorded yet." action={{ label: 'Add your first sale', onPress: onAddSale }} />
        ) : (
          <>
            {sales.map((s, i) => (
              <SaleItem key={s.id} sale={s} last={i === sales.length - 1} onPress={() => onOpenSale(s.id)} />
            ))}
            <Pressable onPress={onSeeAllSales} style={({ pressed }) => [styles.footer, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.footerText}>See all sales</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </Pressable>
          </>
        )
      ) : receipts.length === 0 ? (
        <EmptyState icon="wallet-outline" message="No payments received yet." />
      ) : (
        <>
          {receipts.map((p, i) => (
            <PaymentItem key={p.id} payment={p} last={i === receipts.length - 1} onPress={() => onOpenPayment(p)} />
          ))}
          <Pressable onPress={onSeeAllPayments} style={({ pressed }) => [styles.footer, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.footerText}>See all payments</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        </>
      )}
    </View>
  );
}

function TabButton({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.tab}
    >
      <Ionicons name={icon} size={18} color={active ? colors.primary : colors.textMuted} />
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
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
        <StatusBadge status={sale.status} />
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
          {payment.covers ? ` · ${payment.covers}` : payment.source === 'SALE_ENTRY' ? ' · with sale' : ''}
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
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  tabs: {
    flexDirection: 'row',
    padding: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
  },
  tabThumb: {
    borderRadius: radius.md,
    backgroundColor: colors.background,
    shadowColor: '#101828',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  tabText: { fontSize: font.label, fontWeight: '600', color: colors.textMuted },
  tabTextActive: { color: colors.text, fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.surface },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1 },
  title: { fontSize: font.body, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 4, maxWidth: '40%' },
  amount: { fontSize: font.body, fontWeight: '800', color: colors.text },
  ref: { fontSize: font.small, color: colors.textMuted },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerText: { color: colors.primary, fontWeight: '700', fontSize: font.label },
});
