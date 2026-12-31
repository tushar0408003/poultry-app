import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { useState } from 'react';
import { saveOnce } from '../utils/saveOnce';
import { filterBySearch } from '../utils/search';
import { customersApi, dashboardApi, expensesApi, paymentsApi, purchasesApi, reportsApi, salesApi, suppliersApi } from './endpoints';
import type {
  CustomerInput,
  ExpenseInput,
  PaymentInput,
  PurchaseInput,
  ReportKind,
  SaleInput,
  PaymentsQuery,
  SalesQuery,
  SupplierInput,
  SupplierPaymentInput,
} from './types';

export const queryKeys = {
  dashboard: (date: string) => ['dashboard', date] as const,
  sales: (query: SalesQuery) => ['sales', query] as const,
  sale: (id: string) => ['sale', id] as const,
  customers: ['customers'] as const,
  customer: (id: string) => ['customer', id] as const,
  payments: (query: PaymentsQuery) => ['payments', query] as const,
  customerPayments: (id: string) => ['customerPayments', id] as const,
  customerLedger: (id: string) => ['customerLedger', id] as const,
  suppliers: ['suppliers'] as const,
  supplier: (id: string) => ['supplier', id] as const,
  supplierPurchases: (supplierId: string) => ['supplierPurchases', supplierId] as const,
  purchase: (id: string) => ['purchase', id] as const,
  supplierPayments: (supplierId: string) => ['supplierPayments', supplierId] as const,
  supplierLedger: (supplierId: string) => ['supplierLedger', supplierId] as const,
  expenses: (from: string, to: string) => ['expenses', from, to] as const,
  expense: (id: string) => ['expense', id] as const,
  report: (kind: ReportKind, params: object) => ['report', kind, params] as const,
};

/**
 * Any sale/payment/customer change affects totals on almost every screen, so
 * every mutation simply invalidates all cached queries. Queries only subscribe while their
 * screen is focused (tabs stay mounted), so only the visible screen refetches; others refetch on return.
 */
function useInvalidateAll() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}

/**
 * Same, but saving does not wait for the refetch. Only for changes that leave no outdated figures on
 * screen; edits and payments wait, so an old balance is never shown as if nothing was saved.
 */
function useInvalidateInBackground() {
  const invalidate = useInvalidateAll();
  return () => void invalidate();
}

// ---------- queries ----------

export const useDashboard = (date: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.dashboard(date), queryFn: () => dashboardApi.summary(date), placeholderData: keepPreviousData });

export const useSalesInfinite = (query: Omit<SalesQuery, 'page'>) =>
  useInfiniteQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.sales(query),
    queryFn: ({ pageParam }) => salesApi.list({ ...query, page: pageParam, limit: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

export const useSale = (id: string) => useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.sale(id), queryFn: () => salesApi.get(id) });

/** The server sends every customer anyway, so searching happens on the phone: instant, and no request per keystroke. */
export const useCustomers = (search = '') =>
  useQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.customers,
    queryFn: () => customersApi.list(),
    select: (all) => filterBySearch(all, search),
  });

export const useCustomer = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.customer(id), queryFn: () => customersApi.get(id), enabled: !!id });

export const useCustomerPayments = (id: string) =>
  useInfiniteQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.customerPayments(id),
    queryFn: ({ pageParam }) => paymentsApi.byCustomer(id, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

export const useAllPayments = (query: PaymentsQuery) =>
  useInfiniteQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.payments(query),
    queryFn: ({ pageParam }) => paymentsApi.list(query, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

export const useCustomerLedger = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.customerLedger(id), queryFn: () => customersApi.ledger(id) });

export const useSuppliers = (search = '') =>
  useQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.suppliers,
    queryFn: () => suppliersApi.list(),
    select: (all) => filterBySearch(all, search),
  });

export const useSupplier = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.supplier(id), queryFn: () => suppliersApi.get(id), enabled: !!id });

export const useSupplierPurchases = (supplierId: string) =>
  useInfiniteQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.supplierPurchases(supplierId),
    queryFn: ({ pageParam }) => purchasesApi.bySupplier(supplierId, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

export const usePurchase = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.purchase(id), queryFn: () => purchasesApi.get(id), enabled: !!id });

export const useSupplierPayments = (supplierId: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.supplierPayments(supplierId), queryFn: () => suppliersApi.payments(supplierId) });

export const useSupplierLedger = (supplierId: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.supplierLedger(supplierId), queryFn: () => suppliersApi.ledger(supplierId) });

export const useExpenses = (from: string, to: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.expenses(from, to), queryFn: () => expensesApi.list(from, to) });

export const useExpense = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: queryKeys.expense(id), queryFn: () => expensesApi.get(id), enabled: !!id });

export const useReport = (kind: ReportKind, params: { date?: string; from?: string; to?: string }) =>
  useQuery({ subscribed: useIsFocused(),
    queryKey: queryKeys.report(kind, params),
    queryFn: () => reportsApi.get(kind, params),
    placeholderData: keepPreviousData,
  });

// ---------- mutations ----------

/** Tapping Save again after a lost reply repeats the same save instead of recording a second one. */
function useSaveOnce<I, R>(save: (input: I, key: string) => Promise<R>, onSuccess: () => unknown) {
  const [once] = useState(saveOnce);
  return useMutation({ mutationFn: (input: I) => once((key) => save(input, key)), onSuccess });
}

export function useCreateSale() {
  const invalidate = useInvalidateInBackground();
  return useSaveOnce(salesApi.create, invalidate);
}

export function useUpdateSale(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (input: Partial<SaleInput>) => salesApi.update(id, input), onSuccess: invalidate });
}

export function useDeleteSale() {
  const invalidate = useInvalidateInBackground();
  return useMutation({ mutationFn: (id: string) => salesApi.remove(id), onSuccess: invalidate });
}

export function useAddPayment(saleId: string) {
  const invalidate = useInvalidateAll();
  return useSaveOnce((input: PaymentInput, key) => paymentsApi.create(saleId, input, key), invalidate);
}

export function useAllocatePayment(customerId: string) {
  const invalidate = useInvalidateAll();
  return useSaveOnce((input: PaymentInput, key) => paymentsApi.allocate(customerId, input, key), invalidate);
}

export const usePaymentReceipt = (id: string) =>
  useQuery({ subscribed: useIsFocused(), queryKey: ['paymentReceipt', id] as const, queryFn: () => paymentsApi.receipt(id) });

export function useUpdatePayment(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (input: PaymentInput) => paymentsApi.update(id, input), onSuccess: invalidate });
}

export function useDeletePayment() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => paymentsApi.remove(id), onSuccess: invalidate });
}

export function useCreateCustomer() {
  const invalidate = useInvalidateInBackground();
  return useMutation({ mutationFn: (input: CustomerInput) => customersApi.create(input), onSuccess: invalidate });
}

export function useUpdateCustomer(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: Partial<CustomerInput>) => customersApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCustomer() {
  const invalidate = useInvalidateInBackground();
  return useMutation({ mutationFn: (id: string) => customersApi.remove(id), onSuccess: invalidate });
}

export function useCreateSupplier() {
  const invalidate = useInvalidateInBackground();
  return useMutation({ mutationFn: (input: SupplierInput) => suppliersApi.create(input), onSuccess: invalidate });
}

export function useUpdateSupplier(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: Partial<SupplierInput>) => suppliersApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteSupplier() {
  const invalidate = useInvalidateInBackground();
  return useMutation({ mutationFn: (id: string) => suppliersApi.remove(id), onSuccess: invalidate });
}

export function useAddSupplierPayment(supplierId: string) {
  const invalidate = useInvalidateAll();
  return useSaveOnce((input: SupplierPaymentInput, key) => suppliersApi.addPayment(supplierId, input, key), invalidate);
}

export function useUpdateSupplierPayment(supplierId: string, paymentId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: SupplierPaymentInput) => suppliersApi.updatePayment(supplierId, paymentId, input),
    onSuccess: invalidate,
  });
}

export function useDeleteSupplierPayment(supplierId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (paymentId: string) => suppliersApi.removePayment(supplierId, paymentId), onSuccess: invalidate });
}

export function useCreateExpense() {
  const invalidate = useInvalidateAll();
  return useSaveOnce(expensesApi.create, invalidate);
}

export function useUpdateExpense(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (input: ExpenseInput) => expensesApi.update(id, input), onSuccess: invalidate });
}

export function useDeleteExpense() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => expensesApi.remove(id), onSuccess: invalidate });
}

export function useCreatePurchase() {
  const invalidate = useInvalidateAll();
  return useSaveOnce(purchasesApi.create, invalidate);
}

export function useUpdatePurchase(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: Partial<PurchaseInput>) => purchasesApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeletePurchase() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => purchasesApi.remove(id), onSuccess: invalidate });
}
