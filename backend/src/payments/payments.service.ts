import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { oldDuesLeftPaise } from '../customers/customer.mapper';
import { ClientSession, QueryFilter, Types } from 'mongoose';
import { BusinessClock } from '../common/business-clock.service';
import { addDays, formatDateOnly, parseDateOnly } from '../common/dates';
import { formatInr, paiseToRupees, rupeesToPaise, searchAmount } from '../common/money';
import { paginated, Paginated, PaginationQueryDto } from '../common/pagination.dto';
import { CustomersRepository } from '../customers/customers.repository';
import { TransactionService } from '../database/transaction.service';
import { SaleLedger } from '../sales/sale-ledger.service';
import { toSaleResponse } from '../sales/sale.mapper';
import type { Sale } from '../sales/sale.schema';
import { SalesRepository } from '../sales/sales.repository';
import { AllocatePaymentDto, CreatePaymentDto, ListPaymentsQueryDto, PaymentFieldsDto, UpdatePaymentDto } from './dto/payment.dto';
import { toPaymentResponse } from './payment.mapper';
import { Payment, PaymentSource } from './payment.schema';
import { PaymentsRepository } from './payments.repository';
import type { SaleResponse } from '../sales/sales.interfaces';
import type { PaymentResponse } from './payments.interfaces';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly payments: PaymentsRepository,
    private readonly sales: SalesRepository,
    private readonly customers: CustomersRepository,
    private readonly ledger: SaleLedger,
    private readonly tx: TransactionService,
    private readonly clock: BusinessClock,
  ) {}

  /**
   * Records a payment received against a sale. Previous payments are never changed; the sale's
   * paid/remaining amounts are recalculated from all its payments. Anything above what this sale still
   * owes goes, in the same receipt, to the customer's other debts: old dues first, then the oldest sales.
   */
  async create(dto: CreatePaymentDto): Promise<{ payment: PaymentResponse; sale: SaleResponse }> {
    const saleId = new Types.ObjectId(dto.saleId);
    const amountPaise = rupeesToPaise(dto.amount);
    const paymentDate = this.paymentDate(dto.paymentDate);

    const paymentId = await this.tx.run((session) => this.recordForSale(saleId, amountPaise, paymentDate, dto, session));
    return this.paymentWithSale(paymentId);
  }

  private async recordForSale(
    saleId: Types.ObjectId,
    amountPaise: number,
    paymentDate: Date,
    dto: PaymentFieldsDto,
    session?: ClientSession,
    receiptId: Types.ObjectId = new Types.ObjectId(),
  ): Promise<Types.ObjectId> {
    const sale = await this.sales.findById(saleId, session);
    if (!sale) throw new NotFoundException('Sale not found');
    if (paymentDate < sale.saleDate) {
      throw new BadRequestException(`Payment date cannot be before the sale date (${formatDateOnly(sale.saleDate)})`);
    }
    const salePaise = rupeesToPaise(sale.remaining);
    if (salePaise <= 0) throw new BadRequestException('This sale is already fully paid');
    if (amountPaise > salePaise) {
      // Includes this sale, since it is dated on or before the payment.
      const due = await this.customerDue(sale.customerId, paymentDate, session);
      if (amountPaise > due) {
        throw new BadRequestException(
          `Amount (${formatInr(amountPaise)}) is more than the customer's total balance due (${formatInr(due)})`,
        );
      }
    }
    const toSale = Math.min(amountPaise, salePaise);
    const [payment] = await this.payments.insertMany(
      [this.newPayment(dto, sale._id, sale.customerId, toSale, paymentDate, receiptId)],
      session,
    );
    await this.ledger.sync(sale._id, sale.totalAmount, session);
    // This sale is paid off now, so the rest only reaches the other debts.
    if (amountPaise > toSale) {
      await this.allocateIn(sale.customerId, amountPaise - toSale, paymentDate, dto, session, receiptId);
    }
    return payment._id;
  }

  /** Splits a lump-sum payment across the customer's oldest unpaid sales. */
  async allocate(dto: AllocatePaymentDto): Promise<{ payments: PaymentResponse[]; totalAllocated: number }> {
    const customerId = new Types.ObjectId(dto.customerId);
    const amountPaise = rupeesToPaise(dto.amount);
    const paymentDate = this.paymentDate(dto.paymentDate);

    const ids = await this.tx.run((session) => this.recordAllocation(customerId, amountPaise, paymentDate, dto, session));

    const payments = await Promise.all(ids.map((id) => this.payments.findById(id)));
    return {
      payments: payments.filter((p): p is Payment => p !== null).map(toPaymentResponse),
      totalAllocated: paiseToRupees(amountPaise),
    };
  }

  private async recordAllocation(
    customerId: Types.ObjectId,
    amountPaise: number,
    paymentDate: Date,
    dto: PaymentFieldsDto,
    session?: ClientSession,
    receiptId?: Types.ObjectId,
  ): Promise<Types.ObjectId[]> {
    const due = await this.customerDue(customerId, paymentDate, session);
    if (due === 0) throw new BadRequestException('This customer has no balance due on or before this date');
    if (amountPaise > due) {
      throw new BadRequestException(`Amount (${formatInr(amountPaise)}) is more than the balance due (${formatInr(due)})`);
    }
    return this.allocateIn(customerId, amountPaise, paymentDate, dto, session, receiptId);
  }

  /** One payment as the user entered it: all its records added together. */
  async getReceipt(id: Types.ObjectId): Promise<PaymentResponse> {
    const payment = await this.payments.findById(id);
    if (!payment) throw new NotFoundException('Payment not found');
    const parts = await this.receiptParts(payment);
    const amountPaise = parts.reduce((sum, p) => sum + rupeesToPaise(p.amount), 0);
    return { ...toPaymentResponse(payment), amount: paiseToRupees(amountPaise) };
  }

  /**
   * Changes a payment the user entered (all its records at once): it is removed and recorded again with
   * the new values, the way it was first recorded (against its sale, or spread over the oldest debts).
   * Money received with a sale is changed by editing the sale.
   */
  async update(id: Types.ObjectId, dto: UpdatePaymentDto): Promise<PaymentResponse> {
    const amountPaise = rupeesToPaise(dto.amount);
    const paymentDate = this.paymentDate(dto.paymentDate);
    const firstId = await this.tx.run(async (session) => {
      const payment = await this.payments.findById(id, session);
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.source === PaymentSource.SALE_ENTRY) {
        throw new BadRequestException('This money was received with the sale. Change it with "Edit sale".');
      }
      const parts = (await this.receiptParts(payment, session)).sort((a, b) => a._id.toString().localeCompare(b._id.toString()));
      if (parts.some((p) => p.source === PaymentSource.SALE_ENTRY)) {
        throw new BadRequestException('This money was received with the sale. Change it with "Edit sale".');
      }
      const saleIds = new Map(parts.filter((p) => p.saleId).map((p) => [p.saleId!.toString(), p.saleId!]));
      const partSales = new Map<string, Sale>();
      for (const [key, sid] of saleIds) {
        const s = await this.sales.findById(sid, session);
        if (s) partSales.set(key, s);
      }
      // The first record written shows how it was entered: against a sale, or as a lump sum (old dues first).
      const sale = parts[0].saleId ? (partSales.get(parts[0].saleId.toString()) ?? null) : null;

      // Check everything before the first write: without transactions (standalone MongoDB) a refused
      // edit must not have removed the old payment already.
      if (sale && paymentDate < sale.saleDate) {
        throw new BadRequestException(`Payment date cannot be before the sale date (${formatDateOnly(sale.saleDate)})`);
      }
      // Removing the old payment gives back the debts it paid (those dated on or before the new date).
      const freed = parts
        .filter((p) => !p.saleId || (partSales.get(p.saleId.toString())?.saleDate ?? paymentDate) <= paymentDate)
        .reduce((sum, p) => sum + rupeesToPaise(p.amount), 0);
      const dueAfter = (await this.customerDue(payment.customerId, paymentDate, session)) + freed;
      if (amountPaise > dueAfter) {
        throw new BadRequestException(`Amount (${formatInr(amountPaise)}) is more than the balance due (${formatInr(dueAfter)})`);
      }

      await this.payments.deleteByIds(
        parts.map((p) => p._id),
        session,
      );
      for (const s of partSales.values()) await this.ledger.sync(s._id, s.totalAmount, session);
      const receiptId = payment.receiptId ?? new Types.ObjectId();
      if (sale) return this.recordForSale(sale._id, amountPaise, paymentDate, dto, session, receiptId);
      const [first] = await this.recordAllocation(payment.customerId, amountPaise, paymentDate, dto, session, receiptId);
      return first;
    });
    return this.getReceipt(firstId);
  }

  private async receiptParts(payment: Payment, session?: ClientSession): Promise<Payment[]> {
    if (!payment.receiptId) return [payment];
    // Same customer only: editing a sale's customer moves its part of a receipt but not the old-dues part.
    return (await this.payments.findByReceipt(payment.receiptId, session)).filter((p) => p.customerId.equals(payment.customerId));
  }

  /** What the customer owes (opening outstanding + sales dated on or before `date`), in paise. */
  async customerDue(customerId: Types.ObjectId, date: Date, session?: ClientSession): Promise<number> {
    const { outstandingDue, open } = await this.openDebts(customerId, date, session);
    return outstandingDue + open.reduce((sum, s) => sum + rupeesToPaise(s.remaining), 0);
  }

  /**
   * Writes a lump-sum payment over the customer's debts, oldest first, one record per debt, all under
   * one receipt. The caller checks the amount against customerDue() first; anything above the due is
   * silently not recorded.
   */
  async allocateIn(
    customerId: Types.ObjectId,
    amountPaise: number,
    paymentDate: Date,
    fields: Pick<CreatePaymentDto, 'paymentMode' | 'transactionReference'>,
    session?: ClientSession,
    receiptId: Types.ObjectId = new Types.ObjectId(),
  ): Promise<Types.ObjectId[]> {
    const { outstandingDue, open } = await this.openDebts(customerId, paymentDate, session);
    const docs: Omit<Payment, '_id' | 'createdAt'>[] = [];
    let left = amountPaise;
    // Outstanding is the oldest debt, so it is paid first.
    // shortcut: no document is written for it, so two simultaneous collections could both pay it; add a
    // paid-amount cache on the customer (like sales have) if concurrent collection becomes real.
    if (outstandingDue > 0) {
      const part = Math.min(left, outstandingDue);
      docs.push(this.newPayment(fields, null, customerId, part, paymentDate, receiptId));
      left -= part;
    }
    for (const sale of open) {
      if (left === 0) break;
      const part = Math.min(left, rupeesToPaise(sale.remaining));
      docs.push(this.newPayment(fields, sale._id, customerId, part, paymentDate, receiptId));
      left -= part;
    }
    const created = await this.payments.insertMany(docs, session);
    for (const sale of open.filter((s) => docs.some((d) => d.saleId?.equals(s._id)))) {
      await this.ledger.sync(sale._id, sale.totalAmount, session);
    }
    return created.map((p) => p._id);
  }

  private async openDebts(customerId: Types.ObjectId, date: Date, session?: ClientSession) {
    const customer = await this.customers.findById(customerId, session);
    if (!customer) throw new NotFoundException('Customer not found');
    // Only sales made on or before the payment date can receive it.
    const open = (await this.sales.findOutstandingForCustomer(customerId, session)).filter((s) => s.saleDate <= date);
    const outstandingDue = await this.oldDuesLeft(customerId, session, customer.outstandingPaise ?? 0);
    return { outstandingDue, open };
  }

  /** What the customer owes now, in paise: old due + sales - everything paid. */
  async customerBalance(customerId: Types.ObjectId, session?: ClientSession): Promise<number> {
    const customer = await this.customers.findById(customerId, session);
    if (!customer) throw new NotFoundException('Customer not found');
    const [[stats], [paid]] = await Promise.all([
      this.sales.customerStats([customerId], session),
      this.payments.customerPaymentStats([customerId], session),
    ]);
    return oldDuesLeftPaise(customer.outstandingPaise ?? 0, stats, paid) + (stats?.remaining ?? 0);
  }

  /** The customer's old dues still unpaid, in paise. */
  async oldDuesLeft(customerId: Types.ObjectId, session?: ClientSession, outstandingPaise?: number): Promise<number> {
    if (outstandingPaise === undefined) {
      const customer = await this.customers.findById(customerId, session);
      if (!customer) throw new NotFoundException('Customer not found');
      outstandingPaise = customer.outstandingPaise ?? 0;
    }
    const [[stats], [paid]] = await Promise.all([
      this.sales.customerStats([customerId], session),
      this.payments.customerPaymentStats([customerId], session),
    ]);
    return oldDuesLeftPaise(outstandingPaise, stats, paid);
  }

  /**
   * Removes a wrongly entered payment and restores the balances it paid. The whole receipt goes:
   * every part of the payment, whether it paid old dues or other sales.
   */
  async remove(id: Types.ObjectId): Promise<{ deleted: true; sale: SaleResponse | null }> {
    const saleId = await this.tx.run(async (session: ClientSession | undefined) => {
      const payment = await this.payments.findById(id, session);
      if (!payment) throw new NotFoundException('Payment not found');
      const parts = await this.receiptParts(payment, session);
      await this.payments.deleteByIds(
        parts.map((p) => p._id),
        session,
      );
      const saleIds = new Map(parts.filter((p) => p.saleId).map((p) => [p.saleId!.toString(), p.saleId!]));
      for (const sid of saleIds.values()) {
        const sale = await this.sales.findById(sid, session);
        if (sale) await this.ledger.sync(sale._id, sale.totalAmount, session);
      }
      return payment.saleId ?? [...saleIds.values()][0] ?? null;
    });
    if (!saleId) return { deleted: true, sale: null };
    const sale = await this.sales.findByIdWithCustomer(saleId);
    if (!sale) throw new NotFoundException('Sale not found');
    return { deleted: true, sale: toSaleResponse(sale) };
  }

  async list(query: ListPaymentsQueryDto): Promise<Paginated<PaymentResponse>> {
    const filter: QueryFilter<Payment> = {};
    if (query.customerId) filter.customerId = new Types.ObjectId(query.customerId);
    if (query.paymentMode) filter.paymentMode = query.paymentMode;
    if (query.search?.trim()) {
      // Same as the sales search: customer name/phone, or the payment's amount.
      // shortcut: matches each stored part, so a lump sum split across sales is found by its parts' amounts, not its total.
      const ids = await this.customers.findIdsBySearch(query.search);
      const amount = searchAmount(query.search);
      filter.$or = [{ customerId: { $in: ids } }, ...(amount === null ? [] : [{ amount }])];
    }
    if (query.date) {
      const day = parseDateOnly(query.date);
      filter.paymentDate = { $gte: day, $lt: addDays(day, 1) };
    } else if (query.from || query.to) {
      const range: { $gte?: Date; $lt?: Date } = {};
      if (query.from) range.$gte = parseDateOnly(query.from);
      if (query.to) range.$lt = addDays(parseDateOnly(query.to), 1);
      filter.paymentDate = range;
    }
    const [items, total] = await this.payments.list(filter, query.page, query.limit);
    return paginated(items.map(toPaymentResponse), total, query.page, query.limit);
  }

  async listBySale(saleId: Types.ObjectId): Promise<PaymentResponse[]> {
    if (!(await this.sales.findById(saleId))) throw new NotFoundException('Sale not found');
    return (await this.payments.findBySale(saleId)).map(toPaymentResponse);
  }

  async listByCustomer(customerId: Types.ObjectId, page: PaginationQueryDto): Promise<Paginated<PaymentResponse>> {
    if (!(await this.customers.findById(customerId))) throw new NotFoundException('Customer not found');
    const [items, total] = await this.payments.list({ customerId }, page.page, page.limit);
    return paginated(items.map(toPaymentResponse), total, page.page, page.limit);
  }

  private paymentDate(value?: string): Date {
    const date = value ? parseDateOnly(value) : this.clock.today();
    if (this.clock.isFuture(date)) throw new BadRequestException('Payment date cannot be in the future');
    return date;
  }

  private newPayment(
    dto: Pick<CreatePaymentDto, 'paymentMode' | 'transactionReference'>,
    saleId: Types.ObjectId | null,
    customerId: Types.ObjectId,
    amountPaise: number,
    paymentDate: Date,
    receiptId: Types.ObjectId,
  ): Omit<Payment, '_id' | 'createdAt'> {
    return {
      saleId,
      customerId,
      amount: paiseToRupees(amountPaise),
      paymentMode: dto.paymentMode,
      paymentDate,
      transactionReference: dto.transactionReference ?? '',
      source: PaymentSource.COLLECTION,
      receiptId,
    };
  }

  private async paymentWithSale(paymentId: Types.ObjectId): Promise<{ payment: PaymentResponse; sale: SaleResponse }> {
    const payment = await this.payments.findById(paymentId);
    if (!payment) throw new NotFoundException('Payment not found');
    const sale = payment.saleId ? await this.sales.findByIdWithCustomer(payment.saleId) : null;
    if (!sale) throw new NotFoundException('Sale not found');
    return { payment: toPaymentResponse(payment), sale: toSaleResponse(sale) };
  }
}
