import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useExpenses } from '../api/hooks';
import type { ExpenseCategory } from '../api/types';
import { DayHeader } from '../components/ledger';
import { useListBottomPadding } from '../components/Screen';
import { HeroStat } from '../components/StatCard';
import { Button, EmptyState, ErrorState, Loading } from '../components/ui';
import type { RootScreenProps } from '../navigation/types';
import { colors, font, gutter, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR, paiseToINR } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';

const CATEGORY_LABEL: Record<ExpenseCategory, string> = { FEED: 'Feed', TRANSPORT: 'Transport', WAGES: 'Wages', OTHER: 'Other' };

/** Every expense of the period chosen in Reports, newest first. Tap one to change it. */
export function ExpensesScreen({ route, navigation }: RootScreenProps<'Expenses'>) {
  const { from, to } = route.params;
  const { data, isLoading, error, refetch } = useExpenses(from, to);
  const pull = usePullToRefresh(refetch);
  const bottomPadding = useListBottomPadding();

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingBottom: bottomPadding }}
      data={data}
      keyExtractor={(e) => e.id}
      {...pull}
      ListHeaderComponent={
        <View style={styles.header}>
          <HeroStat
            label={from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`}
            value={paiseToINR(data.reduce((sum, e) => sum + Math.round(e.amount * 100), 0))}
          />
          <Button title="Add expense" icon="add-circle-outline" onPress={() => navigation.navigate('ExpenseForm')} />
        </View>
      }
      ListEmptyComponent={<EmptyState message="No expenses in this period." />}
      renderItem={({ item: e, index }) => (
        <>
          {e.expenseDate !== data[index - 1]?.expenseDate && <DayHeader date={e.expenseDate} />}
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('ExpenseForm', { id: e.id })}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{CATEGORY_LABEL[e.category]}</Text>
              {e.notes ? <Text style={styles.note}>{e.notes}</Text> : null}
            </View>
            <Text style={styles.title}>{formatINR(e.amount)}</Text>
          </Pressable>
        </>
      )}
    />
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg, paddingHorizontal: gutter, gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: gutter,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  title: { fontSize: font.body + 1, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  note: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
});
