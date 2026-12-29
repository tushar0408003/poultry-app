import { Ionicons } from '@expo/vector-icons';
import { useLayoutEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { GlassFill } from '../components/Glass';
import { useBottomInset, useListBottomPadding } from '../components/Screen';
import { errorMessage } from '../api/client';
import { useCustomers } from '../api/hooks';
import { SuppliersList } from '../components/SuppliersList';
import { Avatar, EmptyState, ErrorState, Input, Loading, Segmented } from '../components/ui';
import type { TabScreenProps } from '../navigation/types';
import { colors, font, gutter, spacing } from '../theme';
import { daysAgo } from '../utils/dates';
import { formatINR } from '../utils/money';
import { useDebounced } from '../utils/useDebounced';
import { usePullToRefresh } from '../utils/usePullToRefresh';

type Section = 'customers' | 'suppliers';

/** Customers and suppliers in one place, switched with a two-way toggle at the top. */
export function CustomersScreen({ navigation, route }: TabScreenProps<'Customers'>) {
  // Kept in the route, so navigate('Customers', { section }) switches it even though the tab stays mounted.
  const section: Section = route.params?.section ?? 'customers';
  const setSection = (s: Section) => navigation.setParams({ section: s });

  const isSuppliers = section === 'suppliers';
  const bottom = useBottomInset();
  useLayoutEffect(() => {
    navigation.setOptions({ title: isSuppliers ? 'Suppliers' : 'Customers' });
  }, [navigation, isSuppliers]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={styles.toggle}>
        <Segmented
          value={section}
          onChange={setSection}
          options={[
            { value: 'customers', label: 'Customers' },
            { value: 'suppliers', label: 'Suppliers' },
          ]}
        />
      </View>
      {section === 'customers' ? (
        <CustomersList onOpen={(id) => navigation.navigate('CustomerDetail', { id })} />
      ) : (
        <SuppliersList onOpen={(id) => navigation.navigate('SupplierDetail', { id })} />
      )}
      {/* Floating add button; 48 tall + margin fits inside the lists' bottom padding, so the last row stays reachable. */}
      <Pressable
        accessibilityRole="button"
        onPress={() => (isSuppliers ? navigation.navigate('SupplierForm', {}) : navigation.navigate('CustomerForm', {}))}
        style={({ pressed }) => [styles.fab, { bottom: bottom + spacing.md }, pressed && { transform: [{ scale: 0.96 }] }]}
      >
        <GlassFill radius={24} tint={colors.primary} fallback={colors.primary} />
        <Ionicons name="person-add" size={20} color={colors.primaryText} />
        <Text style={styles.fabText}>{isSuppliers ? 'Add supplier' : 'Add customer'}</Text>
      </Pressable>
    </View>
  );
}

function CustomersList({ onOpen }: { onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim());
  const { data, isLoading, error, refetch } = useCustomers(debounced || undefined);
  const pull = usePullToRefresh(refetch);
  const listBottom = useListBottomPadding();

  // Highest due first: that is who the owner calls first.
  const sorted = [...(data ?? [])].sort((a, b) => b.stats.outstandingBalance - a.stats.outstandingBalance);
  const totalDue = (data ?? []).reduce((s, c) => s + c.stats.outstandingBalance, 0);

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      data={sorted}
      keyExtractor={(c) => c.id}
      contentContainerStyle={{ paddingBottom: listBottom }}
      {...pull}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Input icon="search-outline" value={search} onChangeText={setSearch} placeholder="Search name or phone" />
          {data && data.length > 0 && (
            <Text style={styles.summary}>
              {data.length} customer{data.length === 1 ? '' : 's'} · Total due{' '}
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
          <EmptyState icon="people-outline" message={debounced ? 'No customers match your search.' : 'No customers yet. Tap + to add one, or add one while entering a sale.'} />
        )
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}
          onPress={() => onOpen(item.id)}
        >
          <Avatar name={item.ownerName} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {item.ownerName}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {/* When they last paid tells the owner who to call first. */}
              {item.stats.lastPaymentDate ? `Last paid ${daysAgo(item.stats.lastPaymentDate)}` : 'No payment yet'}
              {item.phone ? ` · ${item.phone}` : ''}
            </Text>
          </View>
          <Text
            // The list header says "Total due"; a screen reader still needs the word on each row.
            accessibilityLabel={item.stats.outstandingBalance > 0 ? `${formatINR(item.stats.outstandingBalance)} due` : undefined}
            style={[styles.due, item.stats.outstandingBalance === 0 && { color: colors.received }]}>
            {item.stats.outstandingBalance > 0 ? `${formatINR(item.stats.outstandingBalance)}` : 'No dues'}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  toggle: { paddingHorizontal: gutter, paddingTop: spacing.md },
  header: { padding: spacing.lg, paddingHorizontal: gutter, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  summary: { color: colors.textMuted, fontSize: font.small },
  row: { backgroundColor: colors.background, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg, paddingHorizontal: gutter, borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { fontSize: font.body + 1, fontWeight: '700', color: colors.text },
  sub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  due: { fontSize: font.body + 1, fontWeight: '700', color: colors.due, fontVariant: ['tabular-nums'] },
  fab: {
    position: 'absolute',
    right: gutter,
    height: 48,
    paddingHorizontal: spacing.lg + 2,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: { color: colors.primaryText, fontSize: font.body, fontWeight: '700' },
});
