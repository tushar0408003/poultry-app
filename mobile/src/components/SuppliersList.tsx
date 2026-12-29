import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useListBottomPadding } from './Screen';
import { errorMessage } from '../api/client';
import { useSuppliers } from '../api/hooks';
import { colors, font, gutter, spacing } from '../theme';
import { formatINR } from '../utils/money';
import { useDebounced } from '../utils/useDebounced';
import { Avatar, EmptyState, ErrorState, Input, Loading } from './ui';
import { usePullToRefresh } from '../utils/usePullToRefresh';

/** Searchable supplier list: rate, weight and balance owed. Used as the Suppliers section of the Customers screen. */
export function SuppliersList({ onOpen }: { onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim());
  const { data, isLoading, error, refetch } = useSuppliers(debounced || undefined);
  const pull = usePullToRefresh(refetch);
  const listBottom = useListBottomPadding();

  const totalDue = (data ?? []).reduce((s, x) => s + x.stats.balance, 0);

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      data={data ?? []}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ paddingBottom: listBottom }}
      {...pull}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Input icon="search-outline" value={search} onChangeText={setSearch} placeholder="Search name or phone" />
          {data && data.length > 0 && (
            <Text style={styles.summary}>
              {data.length} supplier{data.length === 1 ? '' : 's'} · Total to pay{' '}
              <Text style={{ color: colors.due, fontWeight: '700' }}>{formatINR(totalDue)}</Text>
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={
        isLoading ? (
          <Loading />
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : (
          <EmptyState icon="cube-outline" message={debounced ? 'No suppliers match your search.' : 'No suppliers yet. Tap + to add one.'} />
        )
      }
      renderItem={({ item }) => {
        const sub = [item.rate > 0 && `${formatINR(item.rate)}/kg`, item.phone].filter(Boolean).join(' · ');
        return (
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]} onPress={() => onOpen(item.id)}>
          <Avatar name={item.ownerName} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{item.ownerName}</Text>
            {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text
              // The list header says "Total to pay"; a screen reader still needs it on each row.
              accessibilityLabel={item.stats.balance > 0 ? `${formatINR(item.stats.balance)} to pay` : undefined}
              style={[styles.due, item.stats.balance <= 0 && { color: colors.received }]}>
              {item.stats.balance === 0 ? 'No dues' : formatINR(Math.abs(item.stats.balance))}
            </Text>
            {item.stats.balance < 0 && <Text style={styles.sub}>advance</Text>}
          </View>
        </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg, paddingHorizontal: gutter, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  summary: { color: colors.textMuted, fontSize: font.small },
  row: { backgroundColor: colors.background, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg, paddingHorizontal: gutter, borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { fontSize: font.body + 1, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  due: { fontSize: font.body + 1, fontWeight: '700', color: colors.due, fontVariant: ['tabular-nums'] },
});
