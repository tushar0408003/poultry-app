/** Response/request shapes of the backend API (see docs/API.md). Money in rupees, weight in kg. */

export type PaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID';
/** DEDUCTION: taken off the balance without money changing hands. */
export type PaymentMode = 'CASH' | 'ONLINE' | 'DEDUCTION';
export type PaymentSource = 'SALE_ENTRY' | 'COLLECTION';

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface CustomerSummary {
  id: string;
  ownerName: string;
  phone: string;
}

export interface CustomerStats {
  salesCount: number;
  weight: number;
  sales: number;
  total: number;
  onlinePayment: number;
  offlinePayment: number;
  /** Missing from a server older than the app, like every other deduction field. */
  deduction?: number;
  outstandingBalance: number;
  lastPaymentDate: string | null;
}

export interface Customer extends CustomerSummary {
  address: string;
  outstanding: number;
  createdAt: string;
  updatedAt: string;
  stats: CustomerStats;
}

export interface CustomerInput {
  ownerName: string;
  phone?: string;
  address?: string;
  outstanding: number;
}

export interface SupplierStats {
  purchasesCount: number;
  weight: number;
  purchases: number;
  /** Paid while entering purchases. */
  paidAtPurchase: number;
  /** Paid later against the balance. */
  payments: number;
  paymentsCount: number;
  /** paidAtPurchase + payments */
  paid: number;
  deduction?: number;
  /** outstanding + purchases - paid - deduction: still owed to the supplier (negative = advance). */
  balance: number;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  paymentDate: string;
  amount: number;
  paymentMode: PaymentMode;
  transactionReference: string;
  notes: string;
}

export interface SupplierPaymentInput {
  amount: number;
  paymentMode: PaymentMode;
  paymentDate?: string;
  transactionReference?: string;
  notes?: string;
}

export type ExpenseCategory = 'FEED' | 'TRANSPORT' | 'WAGES' | 'OTHER';

export interface ExpenseInput {
  amount: number;
  category: ExpenseCategory;
  expenseDate: string;
  notes: string;
}

export interface Expense extends ExpenseInput {
  id: string;
}

export interface SupplierLedgerEntry {
  id: string;
  type: 'OPENING' | 'PURCHASE' | 'PAYMENT';
  date: string | null;
  description: string;
  weight: number | null;
  rate: number | null;
  /** Added to what we owe (purchase / old dues). */
  debit: number;
  /** Paid to the supplier. */
  credit: number;
  /** How the credit was paid; missing from a server older than the app. */
  cash?: number;
  online?: number;
  deduction?: number;
  /** Running balance after this line. */
  balance: number;
}

export interface CustomerLedgerEntry {
  id: string;
  type: 'OPENING' | 'SALE' | 'PAYMENT';
  date: string | null;
  description: string;
  weight: number | null;
  /** Added to what the customer owes (sale / old dues). */
  debit: number;
  /** Received from the customer. */
  credit: number;
  /** How the credit was paid; missing from a server older than the app. */
  cash?: number;
  online?: number;
  deduction?: number;
  /** Running balance after this line. */
  balance: number;
}

export interface CustomerLedger {
  customerId: string;
  ownerName: string;
  openingBalance: number;
  totalSales: number;
  totalReceived: number;
  totalDeductions?: number;
  closingBalance: number;
  /** Oldest first. */
  entries: CustomerLedgerEntry[];
}

export interface SupplierLedger {
  supplierId: string;
  ownerName: string;
  openingBalance: number;
  totalPurchases: number;
  totalPaid: number;
  totalDeductions?: number;
  closingBalance: number;
  /** Oldest first. */
  entries: SupplierLedgerEntry[];
}

export interface Supplier {
  id: string;
  ownerName: string;
  phone: string;
  address: string;
  /** Old dues owed to the supplier, rupees. */
  outstanding: number;
  /** Rate per kg, rupees. */
  rate: number;
  /** Weight entered on the supplier, kg. */
  weight: number;
  createdAt: string;
  updatedAt: string;
  stats: SupplierStats;
}

export interface SupplierInput {
  ownerName: string;
  phone?: string;
  address?: string;
  outstanding: number;
  rate: number;
  weight?: number;
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplier: { id: string; ownerName: string; phone: string } | null;
  purchaseDate: string;
  weight: number;
  /** Rate per kg used for this purchase. */
  rate: number;
  totalAmount: number;
  cashPaid: number;
  onlinePaid: number;
  remaining: number;
  status: PaymentStatus;
  notes: string;
}

export interface PurchaseInput {
  supplierId: string;
  purchaseDate?: string;
  weight: number;
  /** Defaults to the supplier's rate on the server when left out. */
  rate?: number;
  cashPaid?: number;
  onlinePaid?: number;
  notes?: string;
}

export interface Payment {
  id: string;
  saleId: string | null;
  customerId: string;
  customer: CustomerSummary | null;
  amount: number;
  paymentMode: PaymentMode;
  paymentDate: string;
  transactionReference: string;
  source: PaymentSource;
  /** Records with the same receiptId are one payment the user entered; null on old records. */
  receiptId: string | null;
  createdAt: string;
}

export interface Sale {
  id: string;
  customerId: string;
  customer: CustomerSummary | null;
  saleDate: string;
  weight: number;
  totalAmount: number;
  cashReceived: number;
  onlineReceived: number;
  deduction?: number;
  status: PaymentStatus;
  notes: string;
}

export interface SaleDetail extends Sale {
  payments: Payment[];
}

export interface SaleInput {
  customerId: string;
  saleDate: string;
  weight: number;
  totalAmount: number;
  cashReceived: number;
  onlineReceived: number;
  onlineReference?: string;
  notes?: string;
}

/** Sales page; dayTotals has the full totals of each day on it (missing from an older server). */
export interface SalesPage extends Paginated<Sale> {
  dayTotals?: { date: string; count: number; weight: number; totalAmount: number }[];
}

export interface SalesQuery {
  page?: number;
  limit?: number;
  search?: string;
  customerId?: string;
  date?: string;
  from?: string;
  to?: string;
  status?: PaymentStatus;
}

/** Payments page; dayTotals has the full cash and online of each day on it (missing from an older server). */
export interface PaymentsPage extends Paginated<Payment> {
  dayTotals?: { date: string; cash: number; online: number }[];
}

export interface PaymentsQuery {
  search?: string;
  customerId?: string;
  paymentMode?: PaymentMode;
  from?: string;
  to?: string;
}

export interface PaymentInput {
  amount: number;
  /** Split payment: `amount` is the cash part (paymentMode CASH) and this much came online too. */
  onlineAmount?: number;
  paymentMode: PaymentMode;
  paymentDate: string;
  transactionReference?: string;
}

export interface PeriodSummary {
  from: string;
  to: string;
  sales: { count: number; totalWeight: number; totalAmount: number; paidSoFar: number; stillUnpaid: number };
  collections: { count: number; cash: number; online: number; total: number };
  /** Purchases from suppliers by purchase date: the cost side of profit. */
  purchases: { count: number; totalWeight: number; totalAmount: number };
  /** Running costs by expense date; missing from a server older than the app. */
  expenses?: { count: number; totalAmount: number };
  /** Taken off balances: `customers` lowers profit, `suppliers` raises it. */
  deductions?: { customers: number; suppliers: number };
}

export interface CurrentOutstanding {
  amount: number;
  customers: number;
}

export interface SeriesPoint {
  label: string;
  weight: number;
  sales: number;
  cash: number;
  online: number;
  collected: number;
  /** Purchase cost in this bucket. */
  purchases: number;
  /** Running costs in this bucket; missing from a server older than the app. */
  expenses?: number;
  deductions?: { customers: number; suppliers: number };
}

export type ReportKind = 'day' | 'week' | 'month' | 'custom';

export interface Report extends PeriodSummary {
  kind: ReportKind;
  previous: PeriodSummary;
  comparison: { totalWeight: number | null; totalSales: number | null; totalCollected: number | null };
  series: { granularity: 'day' | 'month'; points: SeriesPoint[] };
}

export interface DashboardSummary {
  date: string;
  isToday: boolean;
  day: {
    totalWeight: number;
    totalSales: number;
    salesCount: number;
    cashReceived: number;
    onlineReceived: number;
    totalReceived: number;
  };
  currentOutstanding: CurrentOutstanding;
  recentSales: Sale[];
  recentPayments: Payment[];
}

export interface LoginResponse {
  accessToken: string;
  user: { id: string; username: string };
}
