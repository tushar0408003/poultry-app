import { Ionicons } from '@expo/vector-icons';
import { ReactNode, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from '../api/client';
import { useCreateCustomer, useCustomers } from '../api/hooks';
import type { CustomerSummary } from '../api/types';
import { colors, font, gutter, radius, spacing, touch } from '../theme';
import { formatINR, toPaise } from '../utils/money';
import { useDebounced } from '../utils/useDebounced';
import { Avatar, Banner, Button, Chip, Field, IconButton, Input } from './ui';

/**
 * Select a customer with search, or add a new one by just typing their name —
 * so a sale for a new customer still takes only a few seconds.
 */
export function CustomerPicker({
  value,
  onChange,
  error,
  placeholder = 'Select customer',
  chip,
  renderTrigger,
}: {
  value: CustomerSummary | null;
  onChange: (c: CustomerSummary | null) => void;
  error?: boolean;
  placeholder?: string;
  /** Filter chip with an x to clear, in place of the full-width box. */
  chip?: boolean;
  /** Your own button in place of the box or chip, e.g. "Receive payment" that opens the list. */
  renderTrigger?: (open: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const { data, isFetching, error: loadError } = useCustomers(open ? debounced : undefined);
  const createCustomer = useCreateCustomer();
  // Adding a new customer is a second step, so their old dues can be entered too.
  const [adding, setAdding] = useState(false);
  const [oldDues, setOldDues] = useState('');
  const oldDuesInvalid = oldDues.trim() !== '' && toPaise(oldDues) === null;

  const typed = search.trim();
  const exact = data?.find((c) => c.ownerName.toLowerCase() === typed.toLowerCase());
  const exactMatch = !!exact;
  // What the keyboard's Enter key picks: the exact name, else the only result. Never guesses between several.
  const enterPick = typed && debounced === search && !isFetching ? (exact ?? (data?.length === 1 ? data[0] : undefined)) : undefined;

  const select = (c: CustomerSummary | null) => {
    onChange(c);
    setOpen(false);
    setSearch('');
    setAdding(false);
    setOldDues('');
    createCustomer.reset();
  };

  const addNew = async () => {
    try {
      if (oldDuesInvalid) return;
      const c = await createCustomer.mutateAsync({ ownerName: typed, outstanding: Number(oldDues.trim() || 0) });
      select(c);
    } catch {
      // error shown below via createCustomer.error
    }
  };

  return (
    <>
      {renderTrigger ? (
        renderTrigger(() => setOpen(true))
      ) : chip ? (
        <Chip
          label={value ? value.ownerName : placeholder}
          icon="person-outline"
          active={!!value}
          dropdown
          onPress={() => setOpen(true)}
          onClear={() => onChange(null)}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value ? `Customer: ${value.ownerName}. Tap to change` : placeholder}
          onPress={() => setOpen(true)}
          style={[styles.box, error && { borderColor: colors.danger }]}
        >
          {value ? <Avatar name={value.ownerName} size={32} /> : <Ionicons name="storefront-outline" size={20} color={colors.primary} />}
          <Text style={[styles.boxText, !value && { color: colors.textMuted, fontWeight: '400' }]} numberOfLines={1}>
            {value ? value.ownerName : placeholder}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </Pressable>
      )}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.modal}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Select customer</Text>
            <IconButton icon="close" label="Close" onPress={() => setOpen(false)} />
          </View>
          <Input
            autoFocus
            placeholder="Search or type a new customer name"
            value={search}
            onChangeText={(t) => {
              setSearch(t);
              setAdding(false);
            }}
            autoCapitalize="words"
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              if (enterPick) select(enterPick);
              else if (typed && !isFetching && data?.length === 0) setAdding(true);
            }}
          />
          {enterPick && <Text style={styles.enterHint}>Press Enter to choose {enterPick.ownerName}</Text>}

          {createCustomer.error && (
            <View style={{ marginTop: spacing.md }}>
              <Banner tone="error" message={errorMessage(createCustomer.error)} />
            </View>
          )}
          {loadError && (
            <View style={{ marginTop: spacing.md }}>
              <Banner tone="error" message={errorMessage(loadError)} />
            </View>
          )}

          {typed.length > 0 && !exactMatch && !adding && (
            <Pressable style={styles.addRow} onPress={() => setAdding(true)} accessibilityRole="button">
              <Ionicons name="add-circle" size={24} color={colors.primary} />
              <Text style={styles.addText}>Add new customer “{typed}”</Text>
            </Pressable>
          )}

          {typed.length > 0 && !exactMatch && adding && (
            <View style={styles.addBox}>
              <Text style={styles.addTitle}>New customer: {typed}</Text>
              <Field
                label="Old dues (optional)"
                error={oldDuesInvalid ? 'Enter an amount like 1500 or 1500.50' : undefined}
                hint="Money they already owed before using the app"
              >
                <Input
                  autoFocus
                  value={oldDues}
                  onChangeText={setOldDues}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  prefix="₹"
                  error={oldDuesInvalid}
                  accessibilityLabel="Old dues in rupees"
                  returnKeyType="done"
                  onSubmitEditing={addNew}
                />
              </Field>
              <Button
                title={`Add ${typed}`}
                icon="person-add-outline"
                onPress={addNew}
                loading={createCustomer.isPending}
                disabled={oldDuesInvalid}
              />
            </View>
          )}

          <FlatList
            data={data ?? []}
            keyExtractor={(c) => c.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              isFetching ? <ActivityIndicator style={{ marginTop: spacing.xl }} /> : <Text style={styles.empty}>No customers found</Text>
            }
            renderItem={({ item }) => (
              <Pressable
                style={[styles.item, (enterPick ? enterPick.id === item.id : value?.id === item.id) && styles.itemActive]}
                onPress={() => select(item)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{item.ownerName}</Text>
                  {!!item.phone && <Text style={styles.itemSub}>{item.phone}</Text>}
                </View>
                {item.stats.outstandingBalance > 0 && <Text style={styles.due}>Due {formatINR(item.stats.outstandingBalance)}</Text>}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touch.minHeight,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.background,
  },
  boxText: { flex: 1, fontSize: font.body + 1, color: colors.text, marginLeft: spacing.sm, fontWeight: '600' },
  enterHint: { fontSize: font.small, color: colors.textMuted, marginTop: spacing.xs },
  modal: { flex: 1, backgroundColor: colors.background, padding: spacing.lg, paddingHorizontal: gutter },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  headerTitle: { fontSize: font.title, fontWeight: '700', color: colors.text },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.primaryBg,
    borderRadius: radius.md,
  },
  addText: { marginLeft: spacing.sm, fontSize: font.body, fontWeight: '700', color: colors.primary, flex: 1 },
  addBox: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  addTitle: { fontSize: font.body + 1, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemActive: { backgroundColor: colors.surface },
  itemTitle: { fontSize: font.body + 1, fontWeight: '600', color: colors.text },
  itemSub: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  due: { fontSize: font.small, fontWeight: '700', color: colors.due },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: spacing.xl },
});
