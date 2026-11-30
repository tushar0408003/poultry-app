import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Payment, PaymentStatus, Sale } from '../api/types';
import { colors, font, radius, spacing } from '../theme';
import { formatDateShort } from '../utils/dates';
import { formatINR, formatKg, paiseToINR, saleDuePaise, salePaidPaise } from '../utils/money';

const STATUS_STYLE: Record<PaymentStatus, { fg: string; bg: string; label: string }> = {
  PAID: { fg: colors.received, bg: colors.receivedBg, label: 'Paid' },
  PARTIAL: { fg: colors.partial, bg: colors.partialBg, label: 'Part paid' },
  // Orange, not red: money owed is normal business, red is kept for errors.
  UNPAID: { fg: colors.due, bg: colors.dueBg, label: 'Due' },
};

export function StatusBadge({ status }: { status: PaymentStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <View style={[styles.badge, { backgroundColor: s.bg }]}>
      <Text style={[styles.badgeText, { color: s.fg }]}>{s.label}</Text>
    </View>
  );
}

/** One sale in a list: customer (or date), weight, total and status; a part-paid sale also shows what is still due. */
export function SaleRow({
  sale,
  onPress,
  showCustomer = true,
}: {
  sale: Sale;
  onPress: () => void;
  showCustomer?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}>
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {showCustomer ? (sale.customer?.ownerName ?? 'Unknown customer') : formatDateShort(sale.saleDate)}
        </Text>
        <Text style={styles.amount}>{formatINR(sale.totalAmount)}</Text>
      </View>
      <View style={styles.rowTop}>
        <Text style={styles.sub}>
          {showCustomer ? `${formatDateShort(sale.saleDate)} · ` : ''}
          {formatKg(sale.weight)}
        </Text>
        <StatusBadge status={sale.status} />
      </View>
      {sale.status === 'PARTIAL' && (
        <Text style={styles.moneyText}>
          {paiseToINR(salePaidPaise(sale))} received · <Text style={styles.due}>{paiseToINR(saleDuePaise(sale))} due</Text>
        </Text>
      )}
    </Pressable>
  );
}

export function PaymentRow({
  payment,
  showCustomer,
  onDelete,
  onPress,
}: {
  payment: Payment & { covers?: string | null; modeLabel?: string };
  showCustomer?: boolean;
  onDelete?: () => void;
  /** Opens the payment to edit it. */
  onPress?: () => void;
}) {
  const online = payment.paymentMode === 'ONLINE';
  const mode = payment.modeLabel ?? (online ? 'Online' : 'Cash');
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.paymentRow, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.modeIcon, { backgroundColor: online ? '#F4F3FF' : colors.receivedBg }]}>
        <Ionicons name={online ? 'phone-portrait-outline' : 'cash-outline'} size={20} color={online ? colors.online : colors.received} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {showCustomer ? (payment.customer?.ownerName ?? 'Unknown customer') : mode}
        </Text>
        <Text style={styles.sub}>
          {formatDateShort(payment.paymentDate)}
          {showCustomer ? ` · ${mode}` : ''}
          {payment.source === 'SALE_ENTRY' ? ' · with sale' : ''}
          {payment.transactionReference ? ` · Ref ${payment.transactionReference}` : ''}
        </Text>
        {payment.covers ? <Text style={styles.sub}>Paid {payment.covers}</Text> : null}
      </View>
      <Text style={[styles.amount, styles.green]}>+{formatINR(payment.amount)}</Text>
      {onDelete && (
        <Pressable onPress={onDelete} hitSlop={10} accessibilityLabel="Delete payment" style={{ marginLeft: spacing.sm }}>
          <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
        </Pressable>
      )}
      {onPress && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} style={{ marginLeft: spacing.sm }} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  badgeText: { fontSize: 12, fontWeight: '700' },
  row: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  rowTitle: { fontSize: font.body + 1, fontWeight: '700', color: colors.text, flex: 1, marginRight: spacing.sm },
  amount: { fontSize: font.body + 1, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, flex: 1 },
  moneyText: { fontSize: font.small, color: colors.textMuted },
  green: { color: colors.received, fontWeight: '700' },
  due: { color: colors.due, fontWeight: '700' },
  paymentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  modeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
});
