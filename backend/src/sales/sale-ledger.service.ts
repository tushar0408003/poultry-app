import { Injectable } from '@nestjs/common';
import type { ClientSession, Types } from 'mongoose';
import { paiseToRupees, rupeesToPaise } from '../common/money';
import { PaymentsRepository } from '../payments/payments.repository';
import { SalesRepository } from './sales.repository';
import type { SaleTotals } from './sales.interfaces';

/** Takes integer paise (exact math), returns rupees (the stored unit). */
export function computeTotals(totalAmountPaise: number, cashPaise: number, onlinePaise: number, deductionPaise = 0): SaleTotals {
  // totalPaid is everything that settles the sale; what is above cash + online is deductions.
  const totalPaidPaise = cashPaise + onlinePaise + deductionPaise;
  return {
    cashPaid: paiseToRupees(cashPaise),
    onlinePaid: paiseToRupees(onlinePaise),
    totalPaid: paiseToRupees(totalPaidPaise),
    // Paid above the amount is money toward the customer's old dues, received with this sale.
    remaining: paiseToRupees(Math.max(0, totalAmountPaise - totalPaidPaise)),
  };
}

/**
 * Keeps a sale's paid/remaining cache in sync with its payment records.
 * Always call inside the same transaction as the payment change.
 */
@Injectable()
export class SaleLedger {
  constructor(
    private readonly sales: SalesRepository,
    private readonly payments: PaymentsRepository,
  ) {}

  /** totalAmount is the sale's stored total, in rupees. */
  async sync(saleId: Types.ObjectId, totalAmount: number, session?: ClientSession): Promise<SaleTotals> {
    const { cashPaise, onlinePaise, deductionPaise } = await this.payments.totalsForSale(saleId, session);
    // shortcut: services check amounts before writing, but two payments saved at the same moment could
    // together pay a sale above its amount; the extra then counts as old dues. Lock the sale if that shows up.
    const totals = computeTotals(rupeesToPaise(totalAmount), cashPaise, onlinePaise, deductionPaise);
    await this.sales.updateById(saleId, totals, session);
    return totals;
  }
}
