import type { Types } from 'mongoose';
import type { Payment, PaymentMode, PaymentSource } from './payment.schema';
import type { CustomerRef, CustomerSummary } from '../sales/sales.interfaces';

export interface PaymentResponse {
  id: string;
  saleId: string | null;
  customerId: string;
  customer: CustomerSummary | null;
  amount: number;
  paymentMode: PaymentMode;
  paymentDate: string;
  transactionReference: string;
  source: PaymentSource;
  /** Records with the same receiptId are one payment the user entered. */
  receiptId: string | null;
  createdAt: Date;
}

/** Money received on one day, over every payment that matches the list's filters. */
export interface PaymentDayTotal {
  date: string;
  cash: number;
  online: number;
}

export type PaymentWithCustomer = Omit<Payment, 'customerId'> & { customerId: CustomerRef | null };

export interface CustomerPaymentStats {
  _id: Types.ObjectId;
  /** Paid against outstanding only. */
  cashPaise: number;
  onlinePaise: number;
  deductionPaise: number;
  lastPaymentDate: Date | null;
}

export interface CollectionTotals {
  count: number;
  cashPaise: number;
  onlinePaise: number;
  deductionPaise: number;
}

export interface CollectionBucket {
  _id: string;
  cashPaise: number;
  onlinePaise: number;
  deductionPaise: number;
}
