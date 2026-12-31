import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { formatDateOnly } from '../common/dates';
import { formatInr, paiseToRupees, rupeesToPaise } from '../common/money';
import { TransactionService } from '../database/transaction.service';
import { PaymentMode, PaymentSource } from '../payments/payment.schema';
import { PaymentsRepository } from '../payments/payments.repository';
import { SalesRepository } from '../sales/sales.repository';
import { Customer } from './customer.schema';
import { oldDuesLeftPaise, toCustomerResponse } from './customer.mapper';
import { CustomersRepository } from './customers.repository';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import type { CustomerLedgerEntry, CustomerLedgerResponse, CustomerResponse } from './customers.interfaces';

const MODE_LABEL: Record<PaymentMode, string> = { [PaymentMode.CASH]: 'Cash', [PaymentMode.ONLINE]: 'Online', [PaymentMode.DEDUCTION]: 'Deduction' };

@Injectable()
export class CustomersService {
  constructor(
    private readonly customers: CustomersRepository,
    private readonly sales: SalesRepository,
    private readonly payments: PaymentsRepository,
    private readonly tx: TransactionService,
  ) {}

  async create(dto: CreateCustomerDto): Promise<CustomerResponse> {
    const created = await this.customers.create({
      ownerName: dto.ownerName,
      phone: dto.phone ?? '',
      address: dto.address ?? '',
      outstandingPaise: rupeesToPaise(dto.outstanding),
    });
    return toCustomerResponse(created);
  }

  /** All customers with their lifetime totals and current outstanding balance. */
  async list(search?: string): Promise<CustomerResponse[]> {
    const ids = search?.trim() ? await this.customers.findIdsBySearch(search) : undefined;
    const [customers, stats, payments] = await Promise.all([
      this.customers.list(search),
      this.sales.customerStats(ids),
      this.payments.customerPaymentStats(ids),
    ]);
    const salesById = new Map(stats.map((s) => [s.customerId.toString(), s]));
    const paymentsById = new Map(payments.map((p) => [p._id.toString(), p]));
    return customers.map((c) =>
      toCustomerResponse(c, salesById.get(c._id.toString()), paymentsById.get(c._id.toString())),
    );
  }

  async get(id: Types.ObjectId): Promise<CustomerResponse> {
    const customer = await this.customers.findById(id);
    if (!customer) throw new NotFoundException('Customer not found');
    return this.withStats(customer);
  }

  async update(id: Types.ObjectId, dto: UpdateCustomerDto): Promise<CustomerResponse> {
    const set: Record<string, string | number> = {};
    if (dto.ownerName !== undefined) set.ownerName = dto.ownerName;
    if (dto.phone !== undefined) set.phone = dto.phone;
    if (dto.address !== undefined) set.address = dto.address;
    if (dto.outstanding !== undefined) {
      const outstandingPaise = rupeesToPaise(dto.outstanding);
      const customer = await this.customers.findById(id);
      if (!customer) throw new NotFoundException('Customer not found');
      const [[stats], [paid]] = await Promise.all([this.sales.customerStats([id]), this.payments.customerPaymentStats([id])]);
      const current = customer.outstandingPaise ?? 0;
      const paidPaise = current - oldDuesLeftPaise(current, stats, paid);
      if (outstandingPaise < paidPaise) {
        throw new BadRequestException(
          `Outstanding cannot be less than what was already paid against it (${formatInr(paidPaise)})`,
        );
      }
      set.outstandingPaise = outstandingPaise;
    }

    const updated = await this.customers.updateById(id, set);
    if (!updated) throw new NotFoundException('Customer not found');
    return this.withStats(updated);
  }

  /**
   * Deletes the customer together with all of their sales and payments, atomically,
   * so nothing is left pointing at a missing customer.
   */
  async remove(id: Types.ObjectId): Promise<{ deleted: true; salesDeleted: number; paymentsDeleted: number }> {
    return this.tx.run(async (session) => {
      if (!(await this.customers.findById(id, session))) throw new NotFoundException('Customer not found');
      const paymentsDeleted = await this.payments.deleteByCustomer(id, session);
      const salesDeleted = await this.sales.deleteByCustomer(id, session);
      await this.customers.deleteById(id, session);
      return { deleted: true as const, salesDeleted, paymentsDeleted };
    });
  }

  /**
   * Every money movement with the customer, oldest first, with a running balance:
   * old dues, then sales (debit; money received with the sale is credited on the
   * same line) and later payments (credit). Same-day sales come before payments.
   */
  async ledger(id: Types.ObjectId): Promise<CustomerLedgerResponse> {
    const customer = await this.customers.findById(id);
    if (!customer) throw new NotFoundException('Customer not found');
    const [sales, payments] = await Promise.all([this.sales.findAllByCustomer(id), this.payments.findByCustomer(id)]);

    // One line per payment the user entered: records that share a receipt (one amount split over old
    // dues and several sales) are added back together. Money received with a sale goes on that sale's line.
    type Receipt = (typeof payments)[number];
    const receipts = new Map<string, { first: Receipt; paise: number; withSale: string | null; oldDues: boolean; bySale: Map<string, number> }>();
    for (const p of payments) {
      const key = (p.receiptId ?? p._id).toString();
      const r = receipts.get(key) ?? { first: p, paise: 0, withSale: null, oldDues: false, bySale: new Map<string, number>() };
      r.paise += rupeesToPaise(p.amount);
      if (p.source === PaymentSource.SALE_ENTRY && p.saleId) r.withSale = p.saleId.toString();
      if (p.saleId) r.bySale.set(p.saleId.toString(), (r.bySale.get(p.saleId.toString()) ?? 0) + rupeesToPaise(p.amount));
      else r.oldDues = true;
      receipts.set(key, r);
    }

    const paidWithSale = new Map<string, { paise: number; onlinePaise: number; modes: Set<PaymentMode> }>();
    const later: { id: string; first: Receipt; paise: number; covers: string }[] = [];
    for (const [key, r] of receipts) {
      if (r.withSale) {
        const e = paidWithSale.get(r.withSale) ?? { paise: 0, onlinePaise: 0, modes: new Set<PaymentMode>() };
        e.paise += r.paise;
        if (r.first.paymentMode === PaymentMode.ONLINE) e.onlinePaise += r.paise;
        e.modes.add(r.first.paymentMode);
        paidWithSale.set(r.withSale, e);
        continue;
      }
      const n = r.bySale.size;
      const parts = (r.oldDues ? 1 : 0) + n;
      const salesText = n ? `${n} sale${n === 1 ? '' : 's'}` : '';
      const covers = parts > 1 ? [r.oldDues ? 'old dues' : '', salesText].filter(Boolean).join(' + ') : '';
      later.push({ id: key, first: r.first, paise: r.paise, covers });
    }

    type Line = Omit<CustomerLedgerEntry, 'balance' | 'debit' | 'credit' | 'cash' | 'online' | 'deduction'> & { at: Date; order: number; debitPaise: number; creditPaise: number; onlinePaise: number; deductionPaise: number };
    const lines: Line[] = [
      ...sales.map((s) => {
        const paid = paidWithSale.get(s._id.toString());
        const how = paid ? [...paid.modes].map((m) => MODE_LABEL[m].toLowerCase()).join(' + ') : '';
        return {
          id: s._id.toString(),
          type: 'SALE' as const,
          date: formatDateOnly(s.saleDate),
          description: paid ? `Sale (received ${how})` : 'Sale',
          weight: s.weight,
          at: s.saleDate,
          order: 0,
          debitPaise: rupeesToPaise(s.totalAmount),
          creditPaise: paid?.paise ?? 0,
          onlinePaise: paid?.onlinePaise ?? 0,
          deductionPaise: 0, // a deduction is always its own line
        };
      }),
      ...later.map(({ id, first: p, paise, covers }) => ({
        id,
        type: 'PAYMENT' as const,
        date: formatDateOnly(p.paymentDate),
        description:
          `${p.paymentMode === PaymentMode.DEDUCTION ? '' : 'Payment, '}${MODE_LABEL[p.paymentMode]}${p.transactionReference ? ` (${p.transactionReference})` : ''}` +
          (covers ? ` for ${covers}` : ''),
        weight: null,
        at: p.paymentDate,
        order: 1,
        debitPaise: 0,
        creditPaise: paise,
        onlinePaise: p.paymentMode === PaymentMode.ONLINE ? paise : 0,
        deductionPaise: p.paymentMode === PaymentMode.DEDUCTION ? paise : 0,
      })),
    ];
    lines.sort((a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order);

    const openingPaise = customer.outstandingPaise ?? 0;
    let balancePaise = openingPaise;
    let salesPaise = 0;
    let receivedPaise = 0;
    let deductionsPaise = 0;
    const entries: CustomerLedgerEntry[] = [
      {
        id: 'opening',
        type: 'OPENING',
        date: null,
        description: 'Old dues (before the app)',
        weight: null,
        debit: paiseToRupees(openingPaise),
        credit: 0,
        cash: 0,
        online: 0,
        deduction: 0,
        balance: paiseToRupees(openingPaise),
      },
    ];
    for (const { at: _at, order: _order, debitPaise, creditPaise, onlinePaise, deductionPaise, ...line } of lines) {
      balancePaise += debitPaise - creditPaise;
      salesPaise += debitPaise;
      receivedPaise += creditPaise - deductionPaise;
      deductionsPaise += deductionPaise;
      entries.push({ ...line, debit: paiseToRupees(debitPaise), credit: paiseToRupees(creditPaise), cash: paiseToRupees(creditPaise - onlinePaise - deductionPaise), online: paiseToRupees(onlinePaise), deduction: paiseToRupees(deductionPaise), balance: paiseToRupees(balancePaise) });
    }

    return {
      customerId: customer._id.toString(),
      ownerName: customer.ownerName,
      openingBalance: paiseToRupees(openingPaise),
      totalSales: paiseToRupees(salesPaise),
      totalReceived: paiseToRupees(receivedPaise),
      totalDeductions: paiseToRupees(deductionsPaise),
      closingBalance: paiseToRupees(balancePaise),
      entries,
    };
  }

  private async withStats(customer: Customer): Promise<CustomerResponse> {
    const [[stats], [payments]] = await Promise.all([
      this.sales.customerStats([customer._id]),
      this.payments.customerPaymentStats([customer._id]),
    ]);
    return toCustomerResponse(customer, stats, payments);
  }
}
