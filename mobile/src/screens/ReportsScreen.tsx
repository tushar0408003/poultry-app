import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useReport } from '../api/hooks';
import type { Report, ReportKind } from '../api/types';
import { DateField } from '../components/DateField';
import { Screen } from '../components/Screen';
import { HeroStat, StatStrip } from '../components/StatCard';
import { Button, Card, ErrorState, Loading, Muted, Row, Segmented, SectionTitle } from '../components/ui';
import { colors, font, spacing } from '../theme';
import { addDaysString, addMonthsString, formatDateShort, formatDayMonth, formatMonth } from '../utils/dates';
import { formatINR, formatKg, paiseToINR } from '../utils/money';
import { ProfitRow, profitRows } from '../utils/profit';
import { usePullToRefresh } from '../utils/usePullToRefresh';
import { useDateFromToday, useToday } from '../utils/useToday';

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

export function ReportsScreen() {
  const today = useToday();
  const [kind, setKind] = useState<ReportKind>('day');
  const [date, setDate] = useDateFromToday();
  const [from, setFrom] = useState(addDaysString(today, -6));
  const [to, setTo] = useState(today);

  const params = kind === 'custom' ? { from, to } : { date };
  const { data, isLoading, error, refetch, isPlaceholderData } = useReport(kind, params);
  const pull = usePullToRefresh(refetch);
  // The date box shows the whole week or month, so the page needs no second heading for it.
  const period =
    kind === 'month' ? formatMonth(date) : kind === 'week' && data?.kind === 'week' ? `${formatDayMonth(data.from)} – ${formatDayMonth(data.to)}` : undefined;

  const step = (dir: -1 | 1) => {
    const next =
      kind === 'day' ? addDaysString(date, dir) : kind === 'week' ? addDaysString(date, 7 * dir) : addMonthsString(date, dir);
    setDate(next > today ? today : next);
  };

  return (
    <Screen {...pull}>
      <Segmented value={kind} onChange={setKind} options={KINDS} />
      <View style={{ height: spacing.md }} />

      {kind === 'custom' ? (
        <View style={styles.rangeRow}>
          <View style={{ flex: 1 }}>
            <Muted>From</Muted>
            <DateField value={from} onChange={(d) => { setFrom(d); if (d > to) setTo(d); }} compact />
          </View>
          <View style={{ flex: 1 }}>
            <Muted>To</Muted>
            <DateField value={to} onChange={(d) => { setTo(d); if (d < from) setFrom(d); }} minimumDate={from} compact />
          </View>
        </View>
      ) : (
        <View style={styles.stepper}>
          <StepButton icon="chevron-back" label="Previous period" onPress={() => step(-1)} />
          <View style={{ flex: 1 }}>
            <DateField value={date} onChange={setDate} label={period} />
          </View>
          <StepButton icon="chevron-forward" label="Next period" onPress={() => step(1)} disabled={data ? data.to >= today : true} />
        </View>
      )}

      {isLoading ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState message={errorMessage(error)} onRetry={refetch} />
      ) : (
        <View style={{ opacity: isPlaceholderData ? 0.5 : 1 }}>
          <ReportBody report={data} />
        </View>
      )}
    </Screen>
  );
}

function ReportBody({ report: r }: { report: Report }) {
  const navigation = useNavigation();
  const previousLabel = r.kind === 'day' ? 'previous day' : r.kind === 'week' ? 'previous week' : r.kind === 'month' ? 'previous month' : 'previous period';

  // Money in paise and weight in grams, so the differences round once.
  const soldPaise = Math.round(r.sales.totalAmount * 100);
  const boughtPaise = Math.round(r.purchases.totalAmount * 100);
  const expensePaise = Math.round((r.expenses?.totalAmount ?? 0) * 100);
  const givenPaise = Math.round((r.deductions?.customers ?? 0) * 100);
  const savedPaise = Math.round((r.deductions?.suppliers ?? 0) * 100);
  const profitPaise = soldPaise - boughtPaise - expensePaise - givenPaise + savedPaise;
  const deductionRows = (
    <>
      {givenPaise > 0 && <Row label="− Deducted for customers" value={paiseToINR(givenPaise)} />}
      {savedPaise > 0 && <Row label="+ Deducted from suppliers" value={paiseToINR(savedPaise)} />}
    </>
  );
  const shortGrams = Math.round(r.purchases.totalWeight * 1000) - Math.round(r.sales.totalWeight * 1000);
  const hasPurchases = r.purchases.count > 0;
  // Weeks (or months) sold without a purchase entered count as pure profit in the total.
  const daily = r.series.granularity === 'day';
  const missingPurchases = hasPurchases && profitRows(r.series.points, daily).some((row) => row.soldPaise > 0 && row.boughtPaise === 0);
  const pct = r.comparison.totalCollected;
  const notes = [
    pct ? `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs ${previousLabel}` : null,
    r.sales.stillUnpaid > 0 ? `${formatINR(r.sales.stillUnpaid)} of this period’s sales still unpaid` : null,
  ].filter(Boolean);

  return (
    <>
      <View style={{ height: spacing.md }} />

      {/* Profit needs a cost; without purchases it would just repeat the sales figure, so show sales instead. */}
      {hasPurchases ? (
        <HeroStat label={`${profitPaise >= 0 ? 'Profit' : 'Loss'} ${expensePaise > 0 ? 'after' : 'before'} expenses`} value={paiseToINR(Math.abs(profitPaise))} color={profitPaise >= 0 ? colors.received : colors.due}>
          <View>
            <Row label="Sold" value={paiseToINR(soldPaise)} />
            <Row label="− Bought" value={paiseToINR(boughtPaise)} />
            {expensePaise > 0 && <Row label="− Expenses" value={paiseToINR(expensePaise)} />}
            {deductionRows}
          </View>
          {missingPurchases && <Muted style={{ color: colors.partial }}>Some {daily ? 'weeks' : 'months'} have sales but no purchases entered, so the real profit may be lower.</Muted>}
        </HeroStat>
      ) : (
        <HeroStat label="Sold" value={paiseToINR(soldPaise)} color={colors.sales}>
          {(givenPaise > 0 || savedPaise > 0) && <View>{deductionRows}</View>}
          <Muted>Add your purchases to see profit.</Muted>
        </HeroStat>
      )}

      {r.expenses && (
        <>
          <SectionTitle>Expenses</SectionTitle>
          {r.expenses.count > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Shows each expense"
              onPress={() => navigation.navigate('Expenses', { from: r.from, to: r.to })}
              style={({ pressed }) => pressed && { opacity: 0.7 }}
            >
              <Card style={styles.expenses}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.profitLabel}>{paiseToINR(expensePaise)}</Text>
                  <Text style={styles.profitSub}>
                    {r.expenses.count} expense{r.expenses.count === 1 ? '' : 's'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
              </Card>
            </Pressable>
          )}
          <Button title="Add expense" variant="secondary" icon="add-circle-outline" onPress={() => navigation.navigate('ExpenseForm')} />
        </>
      )}

      {hasPurchases && r.kind !== 'day' && <ProfitBreakdown report={r} />}

      <SectionTitle>Weight</SectionTitle>
      <StatStrip
        items={[
          ...(hasPurchases
            ? [{ label: 'Bought', value: formatKg(r.purchases.totalWeight), footnote: `${r.purchases.count} purchase${r.purchases.count === 1 ? '' : 's'}` }]
            : []),
          { label: 'Sold', value: formatKg(r.sales.totalWeight), footnote: `${r.sales.count} sale${r.sales.count === 1 ? '' : 's'}` },
          // Only when less was sold than bought; selling from older stock is not a loss to flag.
          ...(hasPurchases && shortGrams > 0 ? [{ label: 'Short', value: formatKg(shortGrams / 1000), color: colors.due }] : []),
        ]}
      />
      {hasPurchases && shortGrams > 0 && <Muted style={styles.note}>Short = weight loss, deaths or stock left over.</Muted>}

      <SectionTitle>Money received</SectionTitle>
      <StatStrip
        items={[
          { label: 'Total', value: formatINR(r.collections.total), color: colors.received },
          { label: 'Cash', value: formatINR(r.collections.cash) },
          { label: 'Online', value: formatINR(r.collections.online) },
        ]}
      />
      {notes.length > 0 && <Muted style={styles.note}>{notes.join(' · ')}</Muted>}
    </>
  );
}

/** Profit per day (week report), per day or week (month / short custom), or per month (long custom). */
function ProfitBreakdown({ report: r }: { report: Report }) {
  const daily = r.series.granularity === 'day';
  const canWeek = daily && r.kind !== 'week';
  const [by, setBy] = useState<'day' | 'week'>(canWeek ? 'week' : 'day');
  const byWeek = canWeek && by === 'week';
  const rows = profitRows(r.series.points, byWeek);

  const label = (row: ProfitRow) =>
    !daily ? formatMonth(row.from) : row.from === row.to ? formatDateShort(row.from) : `${formatDayMonth(row.from)} – ${formatDayMonth(row.to)}`;

  return (
    <>
      <SectionTitle>Profit by {daily ? (byWeek ? 'week' : 'day') : 'month'}</SectionTitle>
      {canWeek && (
        <Segmented
          value={by}
          onChange={setBy}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
          ]}
        />
      )}
      <Card style={[styles.profitCard, canWeek && { marginTop: spacing.md }]}>
        {rows.map((row, i) => (
          <View key={row.from} style={[styles.profitRow, i < rows.length - 1 && styles.profitDivider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.profitLabel}>{label(row)}</Text>
              <Text style={styles.profitSub}>
                {[
                  row.soldPaise > 0 && `Sold ${paiseToINR(row.soldPaise)}`,
                  row.boughtPaise > 0 ? `Bought ${paiseToINR(row.boughtPaise)}` : row.soldPaise > 0 && 'No purchases entered',
                  row.expensePaise > 0 && `Expenses ${paiseToINR(row.expensePaise)}`,
                  row.deductionPaise !== 0 && `Deductions ${row.deductionPaise < 0 ? '−' : '+'}${paiseToINR(Math.abs(row.deductionPaise))}`,
                ]
                  .filter(Boolean)
                  .join('\n')}
              </Text>
            </View>
            {/* Without a cost the "profit" would only repeat the sales figure. */}
            {(row.boughtPaise > 0 || row.soldPaise === 0) && (
              <Text style={[styles.profitValue, { color: row.profitPaise >= 0 ? colors.received : colors.due }]}>
                {row.profitPaise < 0 ? '−' : ''}
                {paiseToINR(Math.abs(row.profitPaise))}
              </Text>
            )}
          </View>
        ))}
      </Card>
      {rows.some((row) => row.boughtPaise > 0 && row.profitPaise < 0) && <Muted style={styles.note}>Stock bought but not sold yet shows as a loss.</Muted>}
    </>
  );
}

function StepButton({ icon, label, onPress, disabled }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={label} style={[styles.stepButton, disabled && { opacity: 0.3 }]} hitSlop={6}>
      <Ionicons name={icon} size={24} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rangeRow: { flexDirection: 'row', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.surface },
  note: { marginTop: spacing.sm },
  expenses: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  profitCard: { padding: 0 },
  profitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  profitDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  profitLabel: { fontSize: font.body, fontWeight: '700', color: colors.text },
  profitSub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  profitValue: { fontSize: font.body + 1, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
