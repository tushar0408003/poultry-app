import { Ionicons } from '@expo/vector-icons';
import { useLayoutEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../api/client';
import { useDashboard } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { DateField } from '../components/DateField';
import { RecentActivity } from '../components/RecentActivity';
import { Screen } from '../components/Screen';
import { HeroStat, StatStrip } from '../components/StatCard';
import { ErrorState, IconButton, Loading, SectionTitle } from '../components/ui';
import type { TabScreenProps } from '../navigation/types';
import { colors, font, spacing } from '../theme';
import { formatDate, todayString } from '../utils/dates';
import { formatINR, formatKg, receivedSplit } from '../utils/money';
import { usePullToRefresh } from '../utils/usePullToRefresh';

export function DashboardScreen({ navigation }: TabScreenProps<'Dashboard'>) {
  const { logout } = useAuth();
  const [date, setDate] = useState(todayString());
  const { data, isLoading, error, refetch } = useDashboard(date);
  const pull = usePullToRefresh(refetch);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerRight}>
          <DateField value={date} onChange={setDate} pill />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Customers and suppliers"
            hitSlop={8}
            onPress={() => navigation.navigate('Customers')}
            style={({ pressed }) => [styles.people, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="people" size={22} color={colors.primary} />
          </Pressable>
          <IconButton
            icon="ellipsis-vertical"
            label="Settings"
            onPress={() =>
              Alert.alert('Settings', undefined, [
                {
                  text: 'Change password',
                  onPress: () => navigation.navigate('ChangePassword'),
                },
                {
                  text: 'Log out',
                  style: 'destructive',
                  onPress: () =>
                    Alert.alert('Log out?', 'You will need your password to log in again.', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Log out',
                        style: 'destructive',
                        onPress: () => void logout(),
                      },
                    ]),
                },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        </View>
      ),
    });
  }, [navigation, logout, date]);

  const isToday = date === todayString();

  return (
    <Screen {...pull}>
      {isLoading ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState message={errorMessage(error)} onRetry={refetch} />
      ) : (
        <>
          <HeroStat label="Customers owe you" value={formatINR(data.currentOutstanding.amount)}>
            <View style={styles.heroFoot}>
              <Text style={styles.heroNote}>
                from {data.currentOutstanding.customers} customer
                {data.currentOutstanding.customers === 1 ? '' : 's'}
              </Text>
              <Pressable accessibilityRole="link" hitSlop={10} onPress={() => navigation.navigate('Customers')}>
                <Text style={styles.link}>See who owes →</Text>
              </Pressable>
            </View>
          </HeroStat>

          <SectionTitle>{isToday ? 'Today' : `On ${formatDate(date)}`}</SectionTitle>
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
                footnote: 'billed',
              },
              {
                label: 'Received',
                value: formatINR(data.day.totalReceived),
                color: colors.received,
                footnote: receivedSplit(data.day.cashReceived, data.day.onlineReceived),
              },
            ]}
          />
          <Text style={styles.stripNote}>Received includes old dues paid that day.</Text>

          <SectionTitle>Recent activity</SectionTitle>
          <RecentActivity
            sales={data.recentSales}
            payments={data.recentPayments}
            onOpenSale={(id) => navigation.navigate('SaleDetail', { id })}
            onSeeAllSales={() => navigation.navigate('Transactions')}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Tinted round button so it reads as tappable, with room before the title.
  people: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.salesBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  heroNote: { fontSize: font.label, color: colors.textMuted },
  link: { fontSize: font.label, fontWeight: '700', color: colors.primary },
  stripNote: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: spacing.xs + 2,
  },
});
