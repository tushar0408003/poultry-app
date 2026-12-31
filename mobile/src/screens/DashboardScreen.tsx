import { Ionicons } from '@expo/vector-icons';
import { useLayoutEffect, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '../api/client';
import { useDashboard } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { CustomerPicker } from '../components/CustomerPicker';
import { DateField } from '../components/DateField';
import { RecentActivity } from '../components/RecentActivity';
import { Screen } from '../components/Screen';
import { HeroStat, StatStrip } from '../components/StatCard';
import { Button, ErrorState, IconButton, Loading, SectionTitle } from '../components/ui';
import type { TabScreenProps } from '../navigation/types';
import { colors, font, gutter, radius, spacing } from '../theme';
import { formatDate } from '../utils/dates';
import { formatINR, formatKg, receivedSplit } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';
import { useDateFromToday, useToday } from '../utils/useToday';

export function DashboardScreen({ navigation }: TabScreenProps<'Dashboard'>) {
  const { logout } = useAuth();
  const today = useToday();
  const [date, setDate] = useDateFromToday();
  const [menuOpen, setMenuOpen] = useState(false);
  const { top } = useSafeAreaInsets();
  const { data, isLoading, error, refetch } = useDashboard(date);
  const pull = usePullToRefresh(refetch);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerRight}>
          <IconButton
            icon="ellipsis-vertical"
            label="Settings"
            onPress={() => setMenuOpen(true)}
          />
        </View>
      ),
    });
  }, [navigation]);

  const confirmLogout = () =>
    Alert.alert('Log out?', 'You will need your password to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void logout() },
    ]);

  const isToday = date === today;

  return (
    <Screen {...pull}>
      <Modal visible={menuOpen} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuOverlay} accessibilityLabel="Close menu" onPress={() => setMenuOpen(false)} />
        <View style={[styles.menu, { top: top + 52 }]}>
          <MenuItem
            icon="key-outline"
            label="Change password"
            onPress={() => {
              setMenuOpen(false);
              navigation.navigate('ChangePassword');
            }}
          />
          <MenuItem
            icon="log-out-outline"
            label="Log out"
            color={colors.danger}
            onPress={() => {
              setMenuOpen(false);
              // iOS drops an alert opened while the menu is still closing.
              setTimeout(confirmLogout, 350);
            }}
          />
        </View>
      </Modal>
      {isLoading ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState message={errorMessage(error)} onRetry={refetch} />
      ) : (
        <>
          <HeroStat branded label="Customers owe you" value={formatINR(data.currentOutstanding.amount)}>
            <View style={styles.heroFoot}>
              <Text style={styles.heroNote}>
                from {data.currentOutstanding.customers} customer
                {data.currentOutstanding.customers === 1 ? '' : 's'}
              </Text>
              <Pressable accessibilityRole="link" hitSlop={10} onPress={() => navigation.navigate('Customers', { section: 'customers' })}>
                <Text style={styles.link}>See who owes →</Text>
              </Pressable>
            </View>
            <CustomerPicker
              value={null}
              onChange={(c) => c && navigation.navigate('CollectPayment', { customerId: c.id })}
              renderTrigger={(open) => <Button title="Receive payment" variant="inverse" icon="cash-outline" onPress={open} />}
            />
          </HeroStat>

          {/* The date only changes this section, so it sits here and not in the header. */}
          <SectionTitle right={<DateField value={date} onChange={setDate} pill />}>{isToday ? 'Today' : `On ${formatDate(date)}`}</SectionTitle>
          <StatStrip
            items={[
              {
                label: 'Sold',
                value: formatKg(data.day.totalWeight),
                footnote: `${data.day.salesCount} sale${data.day.salesCount === 1 ? '' : 's'}`,
              },
              {
                label: 'Sales',
                value: formatINR(data.day.totalSales),
                color: colors.sales,
              },
              {
                label: 'Received',
                value: formatINR(data.day.totalReceived),
                color: colors.received,
                footnote: receivedSplit(data.day.cashReceived, data.day.onlineReceived),
              },
            ]}
          />
          {data.day.totalReceived > data.day.totalSales && <Text style={styles.stripNote}>Received includes old dues paid that day.</Text>}

          <RecentActivity
            sales={data.recentSales}
            payments={data.recentPayments}
            onOpenSale={(id) => navigation.navigate('SaleDetail', { id })}
            onOpenPayment={(p) =>
              p.source === 'SALE_ENTRY' && p.saleId
                ? navigation.navigate('SaleDetail', { id: p.saleId })
                : navigation.navigate('EditPayment', { id: p.id })
            }
            onSeeAllSales={() => navigation.navigate('Transactions')}
            onSeeAllPayments={() => navigation.navigate('Payments')}
            onAddSale={() => navigation.navigate('AddSale')}
          />
        </>
      )}
    </Screen>
  );
}

function MenuItem({ icon, label, color = colors.text, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; color?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.surface }]}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.menuText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menuOverlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  menu: { position: 'absolute', right: gutter, minWidth: 220, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.background },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg },
  menuText: { fontSize: font.body + 1, fontWeight: '600' },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginRight: spacing.sm,
  },
  heroFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroNote: { fontSize: font.label, color: colors.onPrimaryMuted },
  link: { fontSize: font.label, fontWeight: '700', color: colors.primaryText },
  stripNote: {
    fontSize: font.small,
    color: colors.textMuted,
    marginTop: spacing.xs + 2,
  },
});
