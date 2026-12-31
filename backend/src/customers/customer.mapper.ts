import { paiseToRupees } from '../common/money';
import { formatDateOnly } from '../common/dates';
import type { Customer } from './customer.schema';
import type { CustomerSalesStats } from '../sales/sales.interfaces';
import type { CustomerPaymentStats } from '../payments/payments.interfaces';
import type { CustomerResponse, CustomerStatsResponse } from './customers.interfaces';

export function toCustomerStats(
  outstandingPaise: number,
  stats?: CustomerSalesStats,
  payments?: CustomerPaymentStats,
): CustomerStatsResponse {
  const totalPaise = outstandingPaise + (stats?.totalAmount ?? 0);
  // Sale caches cover sale payments; `payments` adds the ones against outstanding.
  const onlinePaise = (stats?.onlinePaidPaise ?? 0) + (payments?.onlinePaise ?? 0);
  const offlinePaise = (stats?.cashPaidPaise ?? 0) + (payments?.cashPaise ?? 0);
  // What settled the sales beyond cash and online, plus deductions from old dues.
  const deductionPaise =
    (stats ? stats.totalPaid - stats.cashPaidPaise - stats.onlinePaidPaise : 0) + (payments?.deductionPaise ?? 0);
  return {
    salesCount: stats?.count ?? 0,
    weight: stats?.weight ?? 0,
    sales: paiseToRupees(stats?.totalAmount ?? 0),
    total: paiseToRupees(totalPaise),
    onlinePayment: paiseToRupees(onlinePaise),
    offlinePayment: paiseToRupees(offlinePaise),
    deduction: paiseToRupees(deductionPaise),
    outstandingBalance: paiseToRupees(totalPaise - onlinePaise - offlinePaise - deductionPaise),
    lastPaymentDate: payments?.lastPaymentDate ? formatDateOnly(payments.lastPaymentDate) : null,
  };
}

/**
 * Old dues (the outstanding entered on the customer) still unpaid, in paise. They are paid by payments
 * with no sale, and by money received with a sale above that sale's amount (one payment, kept on the sale).
 */
export function oldDuesLeftPaise(outstandingPaise: number, stats?: CustomerSalesStats, payments?: CustomerPaymentStats): number {
  // A sale's remaining never goes below 0, so paid - (amount - remaining) is what was paid above its amount.
  const paidAboveSales = (stats?.totalPaid ?? 0) - ((stats?.totalAmount ?? 0) - (stats?.remaining ?? 0));
  return outstandingPaise - (payments ? payments.cashPaise + payments.onlinePaise + payments.deductionPaise : 0) - paidAboveSales;
}

export function toCustomerResponse(
  c: Customer,
  stats?: CustomerSalesStats,
  payments?: CustomerPaymentStats,
): CustomerResponse {
  return {
    id: c._id.toString(),
    ownerName: c.ownerName ?? '',
    phone: c.phone ?? '',
    address: c.address ?? '',
    outstanding: paiseToRupees(c.outstandingPaise ?? 0),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    stats: toCustomerStats(c.outstandingPaise ?? 0, stats, payments),
  };
}
