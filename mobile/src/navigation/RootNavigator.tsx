import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { Loading } from '../components/ui';
import { AddPaymentScreen } from '../screens/AddPaymentScreen';
import { AddSaleScreen } from '../screens/AddSaleScreen';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';
import { CollectPaymentScreen } from '../screens/CollectPaymentScreen';
import { CustomerDetailScreen } from '../screens/CustomerDetailScreen';
import { CustomerFormScreen } from '../screens/CustomerFormScreen';
import { CustomersScreen } from '../screens/CustomersScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { EditPaymentScreen } from '../screens/EditPaymentScreen';
import { EditSaleScreen } from '../screens/EditSaleScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { SaleDetailScreen } from '../screens/SaleDetailScreen';
import { PaySupplierScreen } from '../screens/PaySupplierScreen';
import { PurchaseFormScreen } from '../screens/PurchaseFormScreen';
import { CustomerLedgerScreen, SupplierLedgerScreen } from '../screens/SupplierLedgerScreen';
import { SupplierDetailScreen } from '../screens/SupplierDetailScreen';
import { SupplierFormScreen } from '../screens/SupplierFormScreen';
import { TransactionsScreen } from '../screens/TransactionsScreen';
import { colors } from '../theme';
import type { RootStackParamList, TabParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICONS: Record<keyof TabParamList, keyof typeof Ionicons.glyphMap> = {
  Dashboard: 'home',
  Customers: 'people',
  AddSale: 'add-circle',
  Transactions: 'list',
  Reports: 'bar-chart',
};

function MainTabs() {
  // A fixed tabBar height drops the system nav-bar inset, so add it back.
  const { bottom } = useSafeAreaInsets();
  const queryClient = useQueryClient();
  return (
    <Tab.Navigator
      // Switching tabs refetches what's on screen, so totals entered elsewhere (or on another phone) show up.
      screenListeners={{ focus: () => void queryClient.invalidateQueries() }}
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
        tabBarStyle: { height: 64 + bottom, paddingTop: 6, paddingBottom: bottom },
        headerTitleStyle: { fontSize: 20, fontWeight: '700' },
        headerShadowVisible: false,
        tabBarIcon: ({ color, focused }) =>
          // The main action gets a filled round button in the middle of the bar.
          route.name === 'AddSale' ? (
            <View style={{ width: 52, height: 52, borderRadius: 26, marginTop: -14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 3 }}>
              <Ionicons name="add" size={32} color={colors.primaryText} />
            </View>
          ) : (
          <Ionicons
            name={focused ? TAB_ICONS[route.name] : (`${TAB_ICONS[route.name]}-outline` as keyof typeof Ionicons.glyphMap)}
            size={26}
            color={color}
          />
          ),
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Khata', tabBarLabel: 'Home', headerTitleAlign: 'left', headerTitleStyle: { fontSize: 24, fontWeight: '800' } }} />
      <Tab.Screen name="Customers" component={CustomersScreen} />
      <Tab.Screen name="AddSale" component={AddSaleScreen} options={{ title: 'Add Sale', tabBarLabel: () => null, tabBarAccessibilityLabel: 'Add sale' }} />
      <Tab.Screen name="Transactions" component={TransactionsScreen} options={{ title: 'Sales' }} />
      <Tab.Screen name="Reports" component={ReportsScreen} />
    </Tab.Navigator>
  );
}

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.background, primary: colors.primary } };

export function RootNavigator() {
  const { status } = useAuth();
  if (status === 'loading') return <Loading />;

  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator screenOptions={{ headerShadowVisible: false, headerTitleStyle: { fontWeight: '700' } }}>
        {status === 'signedOut' ? (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen name="SaleDetail" component={SaleDetailScreen} options={{ title: 'Sale details' }} />
            <Stack.Screen name="EditSale" component={EditSaleScreen} options={{ title: 'Edit sale' }} />
            <Stack.Screen name="AddPayment" component={AddPaymentScreen} options={{ title: 'Add payment' }} />
            <Stack.Screen name="EditPayment" component={EditPaymentScreen} options={{ title: 'Edit payment' }} />
            <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} options={{ title: 'Customer' }} />
            <Stack.Screen name="CustomerForm" component={CustomerFormScreen} options={{ title: 'Customer' }} />
            <Stack.Screen name="CollectPayment" component={CollectPaymentScreen} options={{ title: 'Receive payment' }} />
            <Stack.Screen name="SupplierForm" component={SupplierFormScreen} options={{ title: 'Supplier' }} />
            <Stack.Screen name="SupplierDetail" component={SupplierDetailScreen} options={{ title: 'Supplier' }} />
            <Stack.Screen name="PurchaseForm" component={PurchaseFormScreen} options={{ title: 'Purchase' }} />
            <Stack.Screen name="PaySupplier" component={PaySupplierScreen} options={{ title: 'Pay supplier' }} />
            <Stack.Screen name="SupplierLedger" component={SupplierLedgerScreen} options={{ title: 'Balance sheet' }} />
            <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Change password' }} />
            <Stack.Screen name="CustomerLedger" component={CustomerLedgerScreen} options={{ title: 'Balance sheet' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
