import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type TabParamList = {
  Dashboard: undefined;
  Customers: { section?: 'customers' | 'suppliers' } | undefined;
  AddSale: undefined;
  Reports: undefined;
};

export type RootStackParamList = {
  Login: undefined;
  Main: NavigatorScreenParams<TabParamList>;
  SaleDetail: { id: string };
  EditSale: { id: string };
  AddPayment: { saleId: string };
  EditPayment: { id: string };
  Transactions: undefined;
  Payments: undefined;
  CustomerDetail: { id: string };
  CustomerForm: { id?: string };
  CollectPayment: { customerId: string; deduction?: boolean };
  CustomerLedger: { customerId: string };
  SupplierForm: { id?: string };
  SupplierDetail: { id: string };
  PurchaseForm: { supplierId: string; id?: string };
  PaySupplier: { supplierId: string; deduction?: boolean };
  EditSupplierPayment: { supplierId: string; id: string };
  SupplierLedger: { supplierId: string };
  Expenses: { from: string; to: string };
  ExpenseForm: { id?: string } | undefined;
  ChangePassword: undefined;
};

export type RootScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

declare global {
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
