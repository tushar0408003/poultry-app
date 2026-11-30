import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useReport } from '../api/hooks';
import type { Report, ReportKind } from '../api/types';
import { BarChart } from '../components/BarChart';
import { DateField } from '../components/DateField';
import { Screen } from '../components/Screen';
import { HeroStat, StatStrip } from '../components/StatCard';
import { Card, ErrorState, Loading, Muted, Row, Segmented, SectionTitle } from '../components/ui';
import { colors, font, spacing } from '../theme';
import { addDaysString, addMonthsString, chartLabel, formatDate, formatDateShort, formatMonth, todayString } from '../utils/dates';
import { formatINR, formatKg, paiseToINR } from '../utils/money';
import { ProfitRow, profitRows } from '../utils/profit';
import { usePullToRefresh } from '../utils/usePullToRefresh';

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

export function ReportsScreen() {
  const today = todayString();
  const [kind, setKind] = useState<ReportKind>('day');
  const [date, setDate] = useState(today);
  const [from, setFrom] = useState(addDaysString(today, -6));
  const [to, setTo] = useState(today);

  const params = kind === 'custom' ? { from, to } : { date };
  const { data, isLoading, error, refetch, isPlaceholderData } = useReport(kind, params);
  const pull = usePullToRefresh(refetch);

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
            <DateField value={date} onChange={setDate} compact />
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
  const period =
    r.kind === 'day' ? formatDate(r.from) : r.kind === 'month' ? formatMonth(r.from) : `${formatDate(r.from)} – ${formatDate(r.to)}`;
  const previousLabel = r.kind === 'day' ? 'previous day' : r.kind === 'week' ? 'previous week' : r.kind === 'month' ? 'previous month' : 'previous period';
  const showChart = r.kind !== 'day' && r.series.points.length > 1;
  const points = r.series.points.map((p) => ({ ...p, label: chartLabel(p.label, r.series.granularity) }));

  // Money in paise and weight in grams, so the differences round once.
  const soldPaise = Math.round(r.sales.totalAmount * 100);
  const boughtPaise = Math.round(r.purchases.totalAmount * 100);
  const profitPaise = soldPaise - boughtPaise;
  const shortGrams = Math.round(r.purchases.totalWeight * 1000) - Math.round(r.sales.totalWeight * 1000);
  const hasPurchases = r.purchases.count > 0;

  return (
    <>
      <Text style={styles.period}>{period}</Text>
      <View style={{ height: spacing.md }} />

      {/* Profit needs a cost; without purchases it would just repeat the sales figure, so show sales instead. */}
      {hasPurchases ? (
        <HeroStat label={profitPaise >= 0 ? 'Profit' : 'Loss'} value={paiseToINR(Math.abs(profitPaise))} color={profitPaise >= 0 ? colors.received : colors.due}>
          <View>
            <Row label="Sold" value={paiseToINR(soldPaise)} />
            <Row label="− Bought from suppliers" value={paiseToINR(boughtPaise)} />
          </View>
          <Muted>Sales minus purchases in this period, before other expenses.</Muted>
        </HeroStat>
      ) : (
        <HeroStat label="Sold" value={paiseToINR(soldPaise)} color={colors.sales}>
          <Muted>No purchases recorded in this period, so profit can’t be worked out.</Muted>
        </HeroStat>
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
      <Muted style={styles.note}>
        {hasPurchases && shortGrams > 0 ? 'Short = bought but not sold: weight loss, deaths or stock left over. ' : ''}
        {formatINR(r.sales.stillUnpaid)} of this period’s sales is still unpaid.
      </Muted>

      <SectionTitle>Money received</SectionTitle>
      <StatStrip
        items={[
          { label: 'Cash', value: formatINR(r.collections.cash), color: colors.received },
          { label: 'Online', value: formatINR(r.collections.online), color: colors.received },
          { label: 'Total', value: formatINR(r.collections.total), color: colors.received, footnote: change(r.comparison.totalCollected) },
        ]}
      />
      <Muted style={styles.note}>Payments received in this period, including for older sales.</Muted>

      <Muted style={styles.note}>
        ▲▼ compared with the {previousLabel} ({formatDate(r.previous.from)}
        {r.previous.from === r.previous.to ? '' : ` – ${formatDate(r.previous.to)}`}).
      </Muted>

      {showChart && (
        <>
          <SectionTitle>Sales by {r.series.granularity}</SectionTitle>
          <Card>
            <BarChart
              data={points.map((p) => ({ label: p.label, values: { sales: p.sales } }))}
              series={[{ key: 'sales', label: 'Sales', color: colors.sales }]}
              formatValue={(n) => formatINR(n)}
            />
          </Card>

          <SectionTitle>Money received by {r.series.granularity}</SectionTitle>
          <Card>
            <BarChart
              data={points.map((p) => ({ label: p.label, values: { cash: p.cash, online: p.online } }))}
              series={[
                { key: 'cash', label: 'Cash', color: colors.received },
                { key: 'online', label: 'Online', color: colors.online },
              ]}
              formatValue={(n) => formatINR(n)}
            />
          </Card>
        </>
      )}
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
    !daily ? formatMonth(row.from) : row.from === row.to ? formatDateShort(row.from) : `${formatDateShort(row.from)} – ${formatDateShort(row.to)}`;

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
                Sold {paiseToINR(row.soldPaise)} · Bought {paiseToINR(row.boughtPaise)}
              </Text>
            </View>
            <Text style={[styles.profitValue, { color: row.profitPaise >= 0 ? colors.received : colors.due }]}>
              {row.profitPaise < 0 ? '−' : ''}
              {paiseToINR(Math.abs(row.profitPaise))}
            </Text>
          </View>
        ))}
      </Card>
      <Muted style={styles.note}>Orange is a loss. A day you buy stock and sell it the next day shows as a loss, then a profit.</Muted>
    </>
  );
}

/** Short change for a strip footnote: "▲ 12%", "Same", "New". */
function change(pct: number | null): string {
  if (pct === null) return 'New';
  if (pct === 0) return 'Same';
  return `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}%`;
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
  period: { fontSize: font.title, fontWeight: '800', color: colors.text, marginTop: spacing.lg },
  note: { marginTop: spacing.sm },
  profitCard: { padding: 0 },
  profitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  profitDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  profitLabel: { fontSize: font.body, fontWeight: '700', color: colors.text },
  profitSub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  profitValue: { fontSize: font.body + 1, fontWeight: '800' },
});
