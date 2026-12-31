import { api } from './client';
import type {
  Customer,
  CustomerInput,
  CustomerLedger,
  DashboardSummary,
  Expense,
  ExpenseInput,
  LoginResponse,
  Paginated,
  Payment,
  PaymentInput,
  Report,
  ReportKind,
  Sale,
  SaleDetail,
  SaleInput,
  Purchase,
  PurchaseInput,
  PaymentsPage,
  PaymentsQuery,
  SalesPage,
  SalesQuery,
  Supplier,
  SupplierInput,
  SupplierLedger,
  SupplierPayment,
  SupplierPaymentInput,
} from './types';

/** Drops empty values so they are not sent as query parameters. */
function clean<T extends object>(params: T): Partial<T> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')) as Partial<T>;
}

/** The server records a save with the same key only once. */
const once = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export const authApi = {
  login: (username: string, password: string) =>
    api.post<LoginResponse>('/auth/login', { username, password }).then((r) => r.data),
  me: () => api.get<{ id: string; username: string }>('/auth/me').then((r) => r.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post<{ accessToken: string }>('/auth/change-password', { currentPassword, newPassword }).then((r) => r.data),
};

export const customersApi = {
  list: () => api.get<Customer[]>('/customers').then((r) => r.data),
  get: (id: string) => api.get<Customer>(`/customers/${id}`).then((r) => r.data),
  create: (input: CustomerInput) => api.post<Customer>('/customers', input).then((r) => r.data),
  update: (id: string, input: Partial<CustomerInput>) => api.patch<Customer>(`/customers/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete(`/customers/${id}`).then((r) => r.data),
  ledger: (id: string) => api.get<CustomerLedger>(`/customers/${id}/ledger`).then((r) => r.data),
};

export const suppliersApi = {
  list: () => api.get<Supplier[]>('/suppliers').then((r) => r.data),
  get: (id: string) => api.get<Supplier>(`/suppliers/${id}`).then((r) => r.data),
  create: (input: SupplierInput) => api.post<Supplier>('/suppliers', input).then((r) => r.data),
  update: (id: string, input: Partial<SupplierInput>) => api.patch<Supplier>(`/suppliers/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete(`/suppliers/${id}`).then((r) => r.data),
  ledger: (id: string) => api.get<SupplierLedger>(`/suppliers/${id}/ledger`).then((r) => r.data),
  payments: (id: string) => api.get<SupplierPayment[]>(`/suppliers/${id}/payments`).then((r) => r.data),
  addPayment: (id: string, input: SupplierPaymentInput, key: string) =>
    api.post<SupplierPayment>(`/suppliers/${id}/payments`, input, once(key)).then((r) => r.data),
  updatePayment: (id: string, paymentId: string, input: SupplierPaymentInput) =>
    api.patch<SupplierPayment>(`/suppliers/${id}/payments/${paymentId}`, input).then((r) => r.data),
  removePayment: (id: string, paymentId: string) =>
    api.delete<{ deleted: true }>(`/suppliers/${id}/payments/${paymentId}`).then((r) => r.data),
};

export const purchasesApi = {
  bySupplier: (supplierId: string, page = 1) =>
    api.get<Paginated<Purchase>>('/purchases', { params: { supplierId, page, limit: 20 } }).then((r) => r.data),
  get: (id: string) => api.get<Purchase>(`/purchases/${id}`).then((r) => r.data),
  create: (input: PurchaseInput, key: string) => api.post<Purchase>('/purchases', input, once(key)).then((r) => r.data),
  update: (id: string, input: Partial<PurchaseInput>) => api.patch<Purchase>(`/purchases/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete<{ deleted: true }>(`/purchases/${id}`).then((r) => r.data),
};

export const salesApi = {
  list: (query: SalesQuery) => api.get<SalesPage>('/sales', { params: clean(query) }).then((r) => r.data),
  get: (id: string) => api.get<SaleDetail>(`/sales/${id}`).then((r) => r.data),
  create: (input: SaleInput, key: string) => api.post<SaleDetail>('/sales', input, once(key)).then((r) => r.data),
  update: (id: string, input: Partial<SaleInput>) => api.patch<SaleDetail>(`/sales/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete<{ deleted: true; paymentsDeleted: number }>(`/sales/${id}`).then((r) => r.data),
};

export const paymentsApi = {
  create: (saleId: string, input: PaymentInput, key: string) =>
    api.post<{ payment: Payment; sale: Sale }>('/payments', { saleId, ...input }, once(key)).then((r) => r.data),
  allocate: (customerId: string, input: PaymentInput, key: string) =>
    api
      .post<{ payments: Payment[]; totalAllocated: number }>('/payments/allocate', { customerId, ...input }, once(key))
      .then((r) => r.data),
  list: (query: PaymentsQuery, page: number) =>
    api.get<PaymentsPage>('/payments', { params: clean({ ...query, page, limit: 20 }) }).then((r) => r.data),
  bySale: (saleId: string) => api.get<Payment[]>(`/payments/${saleId}`).then((r) => r.data),
  byCustomer: (customerId: string, page = 1) =>
    api.get<Paginated<Payment>>(`/payments/customer/${customerId}`, { params: { page, limit: 20 } }).then((r) => r.data),
  remove: (id: string) => api.delete<{ deleted: true; sale: Sale | null }>(`/payments/${id}`).then((r) => r.data),
  /** One payment as entered: all its parts added together. */
  receipt: (id: string) => api.get<Payment>(`/payments/receipt/${id}`).then((r) => r.data),
  update: (id: string, input: PaymentInput) => api.patch<Payment>(`/payments/${id}`, input).then((r) => r.data),
};

export const expensesApi = {
  list: (from: string, to: string) => api.get<Expense[]>('/expenses', { params: { from, to } }).then((r) => r.data),
  get: (id: string) => api.get<Expense>(`/expenses/${id}`).then((r) => r.data),
  create: (input: ExpenseInput, key: string) => api.post<Expense>('/expenses', input, once(key)).then((r) => r.data),
  update: (id: string, input: ExpenseInput) => api.patch<Expense>(`/expenses/${id}`, input).then((r) => r.data),
  remove: (id: string) => api.delete<{ deleted: true }>(`/expenses/${id}`).then((r) => r.data),
};

export const reportsApi = {
  get: (kind: ReportKind, params: { date?: string; from?: string; to?: string }) => {
    const path = { day: 'daily', week: 'weekly', month: 'monthly', custom: 'custom' }[kind];
    return api.get<Report>(`/reports/${path}`, { params: clean(params) }).then((r) => r.data);
  },
};

export const dashboardApi = {
  summary: (date: string) => api.get<DashboardSummary>('/dashboard/summary', { params: { date } }).then((r) => r.data),
};
