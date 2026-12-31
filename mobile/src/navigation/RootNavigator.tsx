import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Platform } from 'react-native';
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
import { EditSupplierPaymentScreen } from '../screens/EditSupplierPaymentScreen';
import { ExpenseFormScreen } from '../screens/ExpenseFormScreen';
import { ExpensesScreen } from '../screens/ExpensesScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { SaleDetailScreen } from '../screens/SaleDetailScreen';
import { PaymentsScreen } from '../screens/PaymentsScreen';
import { PaySupplierScreen } from '../screens/PaySupplierScreen';
import { PurchaseFormScreen } from '../screens/PurchaseFormScreen';
import { CustomerLedgerScreen, SupplierLedgerScreen } from '../screens/SupplierLedgerScreen';
import { SupplierDetailScreen } from '../screens/SupplierDetailScreen';
import { SupplierFormScreen } from '../screens/SupplierFormScreen';
import { TransactionsScreen } from '../screens/TransactionsScreen';
import { colors } from '../theme';
import { GlassTabBar } from './GlassTabBar';
import type { RootStackParamList, TabParamList } from './types';

// Native stack: push/pop transitions run on the UI thread, not JS, so they stay smooth while screens load.
const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICONS: Record<keyof TabParamList, keyof typeof Ionicons.glyphMap> = {
  Dashboard: 'home',
  Customers: 'people',
  AddSale: 'add-circle',
  Reports: 'bar-chart',
};

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={({ route }) => ({
        headerTitleStyle: { fontSize: 22, fontWeight: '700' },
        headerShadowVisible: false,
        // Only the tab bar highlight moves: a cross-fade shows both tabs at once (a ghost image) and feels like lag.
        animation: 'none',
        // Hidden tabs stay mounted; freezing them stops background re-renders while another tab is in use.
        freezeOnBlur: true,
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons
            name={focused ? TAB_ICONS[route.name] : (`${TAB_ICONS[route.name]}-outline` as keyof typeof Ionicons.glyphMap)}
            size={size}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Khata', tabBarLabel: 'Home', headerTitleAlign: 'left' }} />
      <Tab.Screen name="Customers" component={CustomersScreen} options={{ tabBarLabel: 'Customers' }} />
      <Tab.Screen name="AddSale" component={AddSaleScreen} options={{ title: 'Add sale' }} />
      <Tab.Screen name="Reports" component={ReportsScreen} />
    </Tab.Navigator>
  );
}

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.canvas, card: colors.canvas, text: colors.text, border: colors.border, primary: colors.primary } };

export function RootNavigator() {
  const { status } = useAuth();
  if (status === 'loading') return <Loading />;

  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator
        screenOptions={{
          // iPhone's own push, with swipe-back; the matching slide on Android.
          animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
          // Otherwise iPhone labels the back button with the previous route's name, "Main".
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        {status === 'signedOut' ? (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false, animation: 'fade' }} />
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="SaleDetail" component={SaleDetailScreen} options={{ title: 'Sale details' }} />
            <Stack.Screen name="EditSale" component={EditSaleScreen} options={{ title: 'Edit sale' }} />
            <Stack.Screen name="AddPayment" component={AddPaymentScreen} options={{ title: 'Receive payment' }} />
            <Stack.Screen name="EditPayment" component={EditPaymentScreen} options={{ title: 'Edit payment' }} />
            <Stack.Screen name="Transactions" component={TransactionsScreen} options={{ title: 'Sales' }} />
            <Stack.Screen name="Payments" component={PaymentsScreen} options={{ title: 'Payments' }} />
            <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} options={{ title: 'Customer' }} />
            <Stack.Screen name="CustomerForm" component={CustomerFormScreen} options={{ title: 'Customer' }} />
            <Stack.Screen name="CollectPayment" component={CollectPaymentScreen} options={({ route }) => ({ title: route.params.deduction ? 'Add deduction' : 'Receive payment' })} />
            <Stack.Screen name="SupplierForm" component={SupplierFormScreen} options={{ title: 'Supplier' }} />
            <Stack.Screen name="SupplierDetail" component={SupplierDetailScreen} options={{ title: 'Supplier' }} />
            <Stack.Screen name="PurchaseForm" component={PurchaseFormScreen} options={{ title: 'Purchase' }} />
            <Stack.Screen name="PaySupplier" component={PaySupplierScreen} options={({ route }) => ({ title: route.params.deduction ? 'Add deduction' : 'Pay supplier' })} />
            <Stack.Screen name="EditSupplierPayment" component={EditSupplierPaymentScreen} options={{ title: 'Edit payment' }} />
            <Stack.Screen name="Expenses" component={ExpensesScreen} options={{ title: 'Expenses' }} />
            <Stack.Screen name="ExpenseForm" component={ExpenseFormScreen} options={{ title: 'Expense' }} />
            <Stack.Screen name="SupplierLedger" component={SupplierLedgerScreen} options={{ title: 'Balance sheet' }} />
            <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Change password' }} />
            <Stack.Screen name="CustomerLedger" component={CustomerLedgerScreen} options={{ title: 'Balance sheet' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
