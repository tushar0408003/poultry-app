import { BadRequestException, Injectable } from '@nestjs/common';
import { oldDuesLeftPaise } from '../customers/customer.mapper';
import { BusinessClock } from '../common/business-clock.service';
import {
  addDays,
  customRange,
  DateRange,
  dayRange,
  formatDateOnly,
  lastDayOf,
  monthRange,
  parseDateOnly,
  PeriodKind,
  previousRange,
  rangeDays,
  weekRange,
} from '../common/dates';
import { gramsToKg, paiseToRupees } from '../common/money';
import { CustomersRepository } from '../customers/customers.repository';
import { ExpensesRepository } from '../expenses/expenses.repository';
import { PaymentsRepository } from '../payments/payments.repository';
import { PurchasesRepository } from '../purchases/purchases.repository';
import { SalesRepository } from '../sales/sales.repository';
import { SupplierPaymentsRepository } from '../suppliers/supplier-payments.repository';
import type { CurrentOutstanding, PeriodSummary, Report, SeriesPoint } from './reports.interfaces';

const MAX_CUSTOM_DAYS = 731;
const MAX_DAILY_POINTS = 62;

@Injectable()
export class ReportsService {
  constructor(
    private readonly sales: SalesRepository,
    private readonly payments: PaymentsRepository,
    private readonly customers: CustomersRepository,
    private readonly purchases: PurchasesRepository,
    private readonly expenses: ExpensesRepository,
    private readonly supplierPayments: SupplierPaymentsRepository,
    private readonly clock: BusinessClock,
  ) {}

  daily(date?: string): Promise<Report> {
    return this.build('day', dayRange(this.day(date)));
  }

  weekly(date?: string): Promise<Report> {
    return this.build('week', weekRange(this.day(date)));
  }

  monthly(date?: string): Promise<Report> {
    return this.build('month', monthRange(this.day(date)));
  }

  custom(from: string, to: string): Promise<Report> {
    let range: DateRange;
    try {
      range = customRange(parseDateOnly(from), parseDateOnly(to));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (rangeDays(range) > MAX_CUSTOM_DAYS) {
      throw new BadRequestException(`Custom range cannot be longer than ${MAX_CUSTOM_DAYS} days`);
    }
    return this.build('custom', range);
  }

  async summary(range: DateRange): Promise<PeriodSummary> {
    const [sales, collections, purchases, expenses, supplierDeductions] = await Promise.all([
      this.sales.totalsForRange(range),
      this.payments.totalsForRange(range),
      this.purchases.totalsForRange(range),
      this.expenses.totalsForRange(range),
      this.supplierPayments.deductionSeries(range, '%Y-%m'),
    ]);
    return {
      from: formatDateOnly(range.from),
      to: formatDateOnly(lastDayOf(range)),
      sales: {
        count: sales.count,
        totalWeight: sales.weight,
        totalAmount: paiseToRupees(sales.totalAmount),
        paidSoFar: paiseToRupees(sales.totalPaid),
        stillUnpaid: paiseToRupees(sales.remaining),
      },
      collections: {
        count: collections.count,
        cash: paiseToRupees(collections.cashPaise),
        online: paiseToRupees(collections.onlinePaise),
        total: paiseToRupees(collections.cashPaise + collections.onlinePaise),
      },
      purchases: {
        count: purchases.count,
        totalWeight: gramsToKg(purchases.weightGrams),
        totalAmount: paiseToRupees(purchases.totalPaise),
      },
      expenses: { count: expenses.count, totalAmount: paiseToRupees(expenses.totalPaise) },
      deductions: {
        customers: paiseToRupees(collections.deductionPaise),
        suppliers: paiseToRupees(supplierDeductions.reduce((sum, m) => sum + m.totalPaise, 0)),
      },
    };
  }

  /**
   * Everything customers still owe, as of now: unpaid sales PLUS unpaid old dues
   * (the outstanding entered on the customer, minus payments made against it).
   * Same per-customer figure as the customer list, so the totals always match.
   */
  async currentOutstanding(): Promise<CurrentOutstanding> {
    const [customers, salesStats, paymentStats] = await Promise.all([
      this.customers.list(),
      this.sales.customerStats(),
      this.payments.customerPaymentStats(),
    ]);
    const salesById = new Map(salesStats.map((s) => [s.customerId.toString(), s]));
    const paidById = new Map(paymentStats.map((p) => [p._id.toString(), p]));

    let totalPaise = 0;
    let owing = 0;
    for (const c of customers) {
      const key = c._id.toString();
      const stats = salesById.get(key);
      // Old due + sales - paid, the same balance the customer list shows.
      const due = oldDuesLeftPaise(c.outstandingPaise ?? 0, stats, paidById.get(key)) + (stats?.remaining ?? 0);
      if (due > 0) {
        totalPaise += due;
        owing++;
      }
    }
    return { amount: paiseToRupees(totalPaise), customers: owing };
  }

  private async build(kind: PeriodKind, range: DateRange): Promise<Report> {
    const [current, previous, series] = await Promise.all([
      this.summary(range),
      this.summary(previousRange(range, kind)),
      this.series(range),
    ]);
    return {
      kind,
      ...current,
      previous,
      comparison: {
        totalWeight: pctChange(current.sales.totalWeight, previous.sales.totalWeight),
        totalSales: pctChange(current.sales.totalAmount, previous.sales.totalAmount),
        totalCollected: pctChange(current.collections.total, previous.collections.total),
      },
      series,
    };
  }

  private async series(range: DateRange): Promise<Report['series']> {
    const granularity = rangeDays(range) <= MAX_DAILY_POINTS ? 'day' : 'month';
    const format = granularity === 'day' ? '%Y-%m-%d' : '%Y-%m';
    const [salesBuckets, paymentBuckets, purchaseBuckets, expenseBuckets, supplierDeductions] = await Promise.all([
      this.sales.series(range, format),
      this.payments.series(range, format),
      this.purchases.series(range, format),
      this.expenses.series(range, format),
      this.supplierPayments.deductionSeries(range, format),
    ]);
    const purchasesBy = new Map(purchaseBuckets.map((b) => [b._id, b.totalPaise]));
    const expensesBy = new Map(expenseBuckets.map((b) => [b._id, b.totalPaise]));
    const supplierDeductionsBy = new Map(supplierDeductions.map((b) => [b._id, b.totalPaise]));
    const salesBy = new Map(salesBuckets.map((b) => [b._id, b]));
    const paymentsBy = new Map(paymentBuckets.map((b) => [b._id, b]));

    const points = bucketLabels(range, granularity).map((label): SeriesPoint => {
      const s = salesBy.get(label);
      const p = paymentsBy.get(label);
      const cashPaise = p?.cashPaise ?? 0;
      const onlinePaise = p?.onlinePaise ?? 0;
      return {
        label,
        weight: s?.weight ?? 0,
        sales: paiseToRupees(s?.totalAmountPaise ?? 0),
        cash: paiseToRupees(cashPaise),
        online: paiseToRupees(onlinePaise),
        collected: paiseToRupees(cashPaise + onlinePaise),
        purchases: paiseToRupees(purchasesBy.get(label) ?? 0),
        expenses: paiseToRupees(expensesBy.get(label) ?? 0),
        deductions: {
          customers: paiseToRupees(p?.deductionPaise ?? 0),
          suppliers: paiseToRupees(supplierDeductionsBy.get(label) ?? 0),
        },
      };
    });
    return { granularity, points };
  }

  private day(date?: string): Date {
    return date ? parseDateOnly(date) : this.clock.today();
  }
}

export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function bucketLabels(range: DateRange, granularity: 'day' | 'month'): string[] {
  const labels: string[] = [];
  if (granularity === 'day') {
    for (let d = range.from; d < range.toExclusive; d = addDays(d, 1)) labels.push(formatDateOnly(d));
    return labels;
  }
  let d = monthRange(range.from).from;
  while (d < range.toExclusive) {
    labels.push(formatDateOnly(d).slice(0, 7));
    d = monthRange(d).toExclusive;
  }
  return labels;
}
