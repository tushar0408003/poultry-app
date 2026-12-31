import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ClientSession, QueryFilter, Types } from 'mongoose';
import { BusinessClock } from '../common/business-clock.service';
import { addDays, formatDateOnly, parseDateOnly } from '../common/dates';
import { formatInr, PAISE_PER_RUPEE, paiseToRupees, searchAmount } from '../common/money';
import { paginated, Paginated } from '../common/pagination.dto';
import { CustomersRepository } from '../customers/customers.repository';
import { TransactionService } from '../database/transaction.service';
import { toPaymentResponse } from '../payments/payment.mapper';
import { Payment, PaymentMode, PaymentSource } from '../payments/payment.schema';
import { PaymentsRepository } from '../payments/payments.repository';
import { PaymentsService } from '../payments/payments.service';
import { CreateSaleDto, ListSalesQueryDto, UpdateSaleDto } from './dto/sale.dto';
import { computeTotals, SaleLedger } from './sale-ledger.service';
import { toSaleResponse } from './sale.mapper';
import { Sale } from './sale.schema';
import { SalesRepository } from './sales.repository';
import type { SaleDayTotal, SaleDetailResponse, SaleResponse } from './sales.interfaces';

@Injectable()
export class SalesService {
  constructor(
    private readonly sales: SalesRepository,
    private readonly payments: PaymentsRepository,
    private readonly paymentsService: PaymentsService,
    private readonly customers: CustomersRepository,
    private readonly ledger: SaleLedger,
    private readonly tx: TransactionService,
    private readonly clock: BusinessClock,
  ) {}

  /**
   * Creates the sale and, in the same transaction, one payment record per
   * non-zero amount received at the time of sale (cash and/or online), for the full amount entered.
   * The customer's balance is simply old due + sales - paid, so the payment may be anything up to that.
   */
  async create(dto: CreateSaleDto, key?: string): Promise<SaleDetailResponse> {
    const customerId = new Types.ObjectId(dto.customerId);
    const saleDate = dto.saleDate ? parseDateOnly(dto.saleDate) : this.clock.today();
    this.assertNotFuture(saleDate, 'Sale date');

    // Stored as entered (kg, rupees); compared in integer paise so the check is exact.
    const weight = dto.weight;
    const totalAmount = dto.totalAmount;
    const cashReceived = toPaise(dto.cashReceived ?? 0);
    const onlineReceived = toPaise(dto.onlineReceived ?? 0);
    const totalPaise = toPaise(totalAmount);

    const saleId = await this.tx.runOnce(key, dto, async (session) => {
      const customer = await this.customers.findById(customerId, session);
      if (!customer) throw new NotFoundException('Customer not found');
      await this.assertNotMoreThanOwed(cashReceived + onlineReceived, totalPaise, customerId, 0, session);
      const sale = await this.sales.create(
        {
          customerId,
          saleDate,
          weight,
          totalAmount,
          ...computeTotals(totalPaise, cashReceived, onlineReceived),
          notes: dto.notes ?? '',
        },
        session,
      );
      await this.payments.insertMany(
        [
          ...saleEntryPayment(sale, PaymentMode.CASH, cashReceived),
          ...saleEntryPayment(sale, PaymentMode.ONLINE, onlineReceived, dto.onlineReference),
        ],
        session,
      );
      return sale._id;
    });
    return this.get(saleId);
  }

  async get(id: Types.ObjectId): Promise<SaleDetailResponse> {
    const [sale, payments] = await Promise.all([this.sales.findByIdWithCustomer(id), this.payments.findBySale(id)]);
    if (!sale) throw new NotFoundException('Sale not found');
    return {
      ...toSaleResponse(sale),
      payments: payments.map(toPaymentResponse),
    };
  }

  /** A page of sales, with the full totals of each day on it (a day can run over several pages). */
  async list(query: ListSalesQueryDto): Promise<Paginated<SaleResponse> & { dayTotals: SaleDayTotal[] }> {
    const filter: QueryFilter<Sale> = {};

    if (query.customerId) filter.customerId = new Types.ObjectId(query.customerId);
    if (query.search?.trim()) {
      // Name/phone match, or the sale's total when the search reads as an amount; ANDed with customerId above.
      const ids = await this.customers.findIdsBySearch(query.search);
      const amount = searchAmount(query.search);
      filter.$or = [{ customerId: { $in: ids } }, ...(amount === null ? [] : [{ totalAmount: amount }])];
    }

    if (query.date) {
      const day = parseDateOnly(query.date);
      filter.saleDate = { $gte: day, $lt: addDays(day, 1) };
    } else if (query.from || query.to) {
      const range: { $gte?: Date; $lt?: Date } = {};
      if (query.from) range.$gte = parseDateOnly(query.from);
      if (query.to) range.$lt = addDays(parseDateOnly(query.to), 1);
      filter.saleDate = range;
    }

    if (query.status === 'PAID') filter.remaining = 0;
    if (query.status === 'UNPAID') Object.assign(filter, { totalPaid: 0, remaining: { $gt: 0 } });
    if (query.status === 'PARTIAL') Object.assign(filter, { totalPaid: { $gt: 0 }, remaining: { $gt: 0 } });

    const [items, total] = await this.sales.list(filter, query.page, query.limit);
    // Newest first, so the page's days run from its last item to its first.
    const days = items.length
      ? await this.sales.series({ from: items[items.length - 1].saleDate, toExclusive: addDays(items[0].saleDate, 1) }, '%Y-%m-%d', filter)
      : [];
    return {
      ...paginated(items.map(toSaleResponse), total, query.page, query.limit),
      dayTotals: days.map((d) => ({ date: d._id, count: d.count, weight: d.weight, totalAmount: paiseToRupees(d.totalAmountPaise) })),
    };
  }

  /**
   * Edits a sale and recalculates its balance.
   * - Changing customer moves all of the sale's payments to the new customer.
   * - Changing the date moves the "received at sale" payments with it; later
   *   collections must not end up dated before the sale.
   * - cashReceived / onlineReceived replace the amounts received at sale time;
   *   later collections are untouched.
   * Everything is validated before the first write.
   */
  async update(id: Types.ObjectId, dto: UpdateSaleDto): Promise<SaleDetailResponse> {
    await this.tx.run(async (session) => {
      const sale = await this.sales.findById(id, session);
      if (!sale) throw new NotFoundException('Sale not found');

      const customerId = dto.customerId ? new Types.ObjectId(dto.customerId) : sale.customerId;
      const customerChanged = !customerId.equals(sale.customerId);
      if (customerChanged && !(await this.customers.findById(customerId, session))) {
        throw new NotFoundException('Customer not found');
      }

      const saleDate = dto.saleDate ? parseDateOnly(dto.saleDate) : sale.saleDate;
      const dateChanged = saleDate.getTime() !== sale.saleDate.getTime();
      if (dateChanged) this.assertNotFuture(saleDate, 'Sale date');

      const weight = dto.weight ?? sale.weight;
      const totalAmount = dto.totalAmount ?? sale.totalAmount;

      const replace: Partial<Record<PaymentMode, number>> = {
        [PaymentMode.CASH]: dto.cashReceived !== undefined ? toPaise(dto.cashReceived) : undefined,
        [PaymentMode.ONLINE]: dto.onlineReceived !== undefined ? toPaise(dto.onlineReceived) : undefined,
      };

      const existing = await this.payments.findBySale(id, session);
      const early = existing.find((p) => p.source === PaymentSource.COLLECTION && p.paymentDate < saleDate);
      if (early) {
        throw new BadRequestException(
          `A payment dated ${formatDateOnly(early.paymentDate)} exists for this sale. ` +
            'The sale date cannot be after a payment date.',
        );
      }

      // Paid amount after the edit = kept payments + replaced sale-entry amounts.
      let paidAfter = 0;
      for (const p of existing) {
        const replaced = p.source === PaymentSource.SALE_ENTRY && replace[p.paymentMode] !== undefined;
        if (!replaced) paidAfter += toPaise(p.amount);
      }
      paidAfter += (replace.CASH ?? 0) + (replace.ONLINE ?? 0);
      // The customer's balance without this sale (it is replaced by the edited one).
      const paidBefore = existing.reduce((sum, p) => sum + toPaise(p.amount), 0);
      const thisSaleBalance = customerChanged ? 0 : toPaise(sale.totalAmount) - paidBefore;
      await this.assertNotMoreThanOwed(paidAfter, toPaise(totalAmount), customerId, thisSaleBalance, session);

      // --- validated, now write ---
      if (customerChanged) await this.payments.reassignCustomer(id, customerId, session);
      if (dateChanged) await this.payments.moveSaleEntryDate(id, saleDate, session);

      const updatedSale = { ...sale, customerId, saleDate };
      for (const mode of [PaymentMode.CASH, PaymentMode.ONLINE] as const) {
        const amount = replace[mode];
        if (amount === undefined) continue;
        const old = existing.find((p) => p.source === PaymentSource.SALE_ENTRY && p.paymentMode === mode);
        await this.payments.deleteSaleEntryPayments(id, mode, session);
        await this.payments.insertMany(saleEntryPayment(updatedSale, mode, amount, dto.onlineReference ?? old?.transactionReference), session);
      }

      await this.sales.updateById(
        id,
        {
          customerId,
          saleDate,
          weight,
          totalAmount,
          ...(dto.notes !== undefined && { notes: dto.notes }),
        },
        session,
      );
      await this.ledger.sync(id, totalAmount, session);
    });
    return this.get(id);
  }

  /** Deletes the sale together with all of its payment records, atomically. */
  async remove(id: Types.ObjectId): Promise<{ deleted: true; paymentsDeleted: number }> {
    return this.tx.run(async (session) => {
      const sale = await this.sales.findById(id, session);
      if (!sale) throw new NotFoundException('Sale not found');
      const paymentsDeleted = await this.payments.deleteBySale(id, session);
      await this.sales.deleteById(id, session);
      return { deleted: true as const, paymentsDeleted };
    });
  }

  /** Balance is old due + sales - paid; a payment may bring it to 0 but not below. */
  private async assertNotMoreThanOwed(
    paidPaise: number,
    totalPaise: number,
    customerId: Types.ObjectId,
    thisSaleBalancePaise: number,
    session?: ClientSession,
  ): Promise<void> {
    if (paidPaise <= totalPaise) return;
    const oldDue = (await this.paymentsService.customerBalance(customerId, session)) - thisSaleBalancePaise;
    if (paidPaise > oldDue + totalPaise) {
      throw new BadRequestException(
        `Payment (${formatInr(paidPaise)}) is more than the customer owes: ` +
          `old due ${formatInr(oldDue)} + this sale ${formatInr(totalPaise)} = ${formatInr(oldDue + totalPaise)}`,
      );
    }
  }

  private assertNotFuture(date: Date, label: string): void {
    if (this.clock.isFuture(date)) throw new BadRequestException(`${label} cannot be in the future`);
  }
}

function saleEntryPayment(
  sale: Pick<Sale, '_id' | 'customerId' | 'saleDate'>,
  mode: PaymentMode,
  amountPaise: number,
  reference?: string,
): Omit<Payment, '_id' | 'createdAt'>[] {
  if (amountPaise <= 0) return [];
  return [
    {
      saleId: sale._id,
      customerId: sale.customerId,
      amount: amountPaise / PAISE_PER_RUPEE,
      paymentMode: mode,
      paymentDate: sale.saleDate,
      transactionReference: mode === PaymentMode.ONLINE ? (reference ?? '') : '',
      source: PaymentSource.SALE_ENTRY,
      receiptId: new Types.ObjectId(),
    },
  ];
}

// For exact money math only (nothing is stored in paise). Inputs have at most 2 decimals and a capped size,
// so rounding the scaled float is exact; round() only removes float noise (1.15 * 100 = 114.999...).
const toPaise = (rupees: number) => Math.round(rupees * PAISE_PER_RUPEE);
