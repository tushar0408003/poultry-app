import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Payment, PaymentStatus, Sale } from '../api/types';
import { colors, font, gutter, radius, spacing } from '../theme';
import { formatDateShort } from '../utils/dates';
import { formatINR, formatKg, paiseToINR, saleDuePaise } from '../utils/money';
import { modeName } from '../utils/receipts';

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

/** Status of a sale in a list. A part-paid sale shows the amount still due, which says more than "Part paid". */
export function SaleBadge({ sale }: { sale: Sale }) {
  if (sale.status !== 'PARTIAL') return <StatusBadge status={sale.status} />;
  const s = STATUS_STYLE.PARTIAL;
  return (
    <View style={[styles.badge, { backgroundColor: s.bg }]}>
      <Text style={[styles.badgeText, { color: s.fg }]}>{paiseToINR(saleDuePaise(sale))} due</Text>
    </View>
  );
}

/** Starts a day in a list: its date, with that day's totals below. */
export function DayHeader({ date, children }: { date: string; children?: React.ReactNode }) {
  return (
    <View style={styles.day}>
      <Text style={styles.dayDate}>{formatDateShort(date)}</Text>
      {children}
    </View>
  );
}

/** One sale in a list: customer (under a DayHeader) or date, weight, total and status. */
export function SaleRow({
  sale,
  onPress,
  showCustomer = true,
  last,
}: {
  sale: Sale;
  onPress: () => void;
  showCustomer?: boolean;
  /** Last row in a card: the card's own edge closes it. */
  last?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, last && styles.lastRow, pressed && { backgroundColor: colors.surface }]}>
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {showCustomer ? (sale.customer?.ownerName ?? 'Unknown customer') : formatDateShort(sale.saleDate)}
        </Text>
        <Text style={styles.amount}>{formatINR(sale.totalAmount)}</Text>
      </View>
      <View style={styles.rowTop}>
        <Text style={styles.sub}>
          {formatKg(sale.weight)}
        </Text>
        <SaleBadge sale={sale} />
      </View>
    </Pressable>
  );
}

export function PaymentRow({
  payment,
  showCustomer,
  onPress,
  last,
}: {
  payment: Payment & { covers?: string | null; modeLabel?: string; split?: string | null };
  showCustomer?: boolean;
  /** Opens the payment to edit it. */
  onPress?: () => void;
  /** Last row in a card: the card's own edge closes it. */
  last?: boolean;
}) {
  const online = payment.paymentMode === 'ONLINE';
  const deduction = payment.paymentMode === 'DEDUCTION';
  const mode = payment.modeLabel ?? modeName(payment.paymentMode);
  const tone = online ? { fg: colors.online, bg: colors.onlineBg } : deduction ? { fg: colors.partial, bg: colors.partialBg } : { fg: colors.received, bg: colors.receivedBg };
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.paymentRow, last && styles.lastRow, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.modeIcon, { backgroundColor: tone.bg }]}>
        <Ionicons name={online ? 'phone-portrait-outline' : deduction ? 'remove-circle-outline' : 'cash-outline'} size={20} color={tone.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {showCustomer ? (payment.customer?.ownerName ?? 'Unknown customer') : mode}
        </Text>
        <Text style={styles.sub}>
          {showCustomer ? mode : formatDateShort(payment.paymentDate)}
          {payment.transactionReference ? ` · ${deduction ? '' : 'Ref '}${payment.transactionReference}` : ''}
        </Text>
        {payment.split ? <Text style={styles.sub}>{payment.split}</Text> : null}
        {payment.covers ? <Text style={styles.sub}>{deduction ? 'Taken off' : 'Paid'} {payment.covers}</Text> : null}
      </View>
      <Text style={[styles.amount, deduction ? { color: colors.partial } : styles.green]}>{deduction ? '−' : '+'}{formatINR(payment.amount)}</Text>
      {onPress && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} style={{ marginLeft: spacing.sm }} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  day: { paddingHorizontal: gutter, paddingVertical: spacing.md, gap: 4, backgroundColor: colors.surface },
  dayDate: { fontSize: font.body, fontWeight: '700', color: colors.text },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  badgeText: { fontSize: font.small, fontWeight: '600' },
  lastRow: { borderBottomWidth: 0 },
  row: { gap: 4, paddingVertical: spacing.md, paddingHorizontal: gutter, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: { fontSize: font.body + 1, fontWeight: '700', color: colors.text, flex: 1, marginRight: spacing.sm },
  amount: { fontSize: font.body + 1, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  sub: { fontSize: font.small, color: colors.textMuted, flex: 1 },
  green: { color: colors.received, fontWeight: '700' },
  paymentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  modeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
});
