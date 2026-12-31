import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, QueryFilter, Types } from 'mongoose';
import type { DateRange } from '../common/dates';
import { paiseOf } from '../common/money';
import { Payment, PaymentMode, PaymentSource } from './payment.schema';
import type { CollectionBucket, CollectionTotals, CustomerPaymentStats, PaymentWithCustomer } from './payments.interfaces';

const byMode = (mode: PaymentMode) => ({ $sum: { $cond: [{ $eq: ['$paymentMode', mode] }, paiseOf('$amount'), 0] } });

/** Money that really came in, not deductions. */
const RECEIVED = { paymentMode: { $ne: PaymentMode.DEDUCTION } };

@Injectable()
export class PaymentsRepository {
  constructor(@InjectModel(Payment.name) private readonly model: Model<Payment>) {}

  async insertMany(docs: Omit<Payment, '_id' | 'createdAt'>[], session?: ClientSession): Promise<Payment[]> {
    if (docs.length === 0) return [];
    // `ordered` keeps insertion deterministic; validation runs per document.
    const created = await this.model.insertMany(docs, { session, ordered: true });
    return created.map((d) => d.toObject() as Payment);
  }

  findById(id: Types.ObjectId, session?: ClientSession): Promise<Payment | null> {
    return this.model.findById(id).session(session ?? null).lean<Payment>().exec();
  }

  findBySale(saleId: Types.ObjectId, session?: ClientSession): Promise<Payment[]> {
    return this.model
      .find({ saleId })
      .sort({ paymentDate: 1, createdAt: 1, _id: 1 })
      .session(session ?? null)
      .lean<Payment[]>()
      .exec();
  }

  /** Every payment of a customer, oldest first (for the balance sheet). */
  findByCustomer(customerId: Types.ObjectId): Promise<Payment[]> {
    return this.model.find({ customerId }).sort({ paymentDate: 1, createdAt: 1, _id: 1 }).lean<Payment[]>().exec();
  }

  async list(filter: QueryFilter<Payment>, page: number, limit: number): Promise<[PaymentWithCustomer[], number]> {
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort({ paymentDate: -1, createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('customerId', 'ownerName phone')
        .lean<PaymentWithCustomer[]>()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return [items, total];
  }

  /** Recomputes cash/online/deduction totals of a sale from its payment records. */
  async totalsForSale(saleId: Types.ObjectId, session?: ClientSession): Promise<{ cashPaise: number; onlinePaise: number; deductionPaise: number }> {
    const [row] = await this.model
      .aggregate<{ cashPaise: number; onlinePaise: number; deductionPaise: number }>([
        { $match: { saleId } },
        { $group: { _id: null, cashPaise: byMode(PaymentMode.CASH), onlinePaise: byMode(PaymentMode.ONLINE), deductionPaise: byMode(PaymentMode.DEDUCTION) } },
      ])
      .session(session ?? null)
      .exec();
    return { cashPaise: row?.cashPaise ?? 0, onlinePaise: row?.onlinePaise ?? 0, deductionPaise: row?.deductionPaise ?? 0 };
  }

  /** Per customer: payments against outstanding (no sale) by mode, and the latest payment date. No ids = everyone. */
  customerPaymentStats(customerIds?: Types.ObjectId[], session?: ClientSession): Promise<CustomerPaymentStats[]> {
    const againstOutstanding = (mode: PaymentMode) => ({
      $sum: { $cond: [{ $and: [{ $eq: ['$saleId', null] }, { $eq: ['$paymentMode', mode] }] }, paiseOf('$amount'), 0] },
    });
    return this.model
      .aggregate<CustomerPaymentStats>([
        ...(customerIds ? [{ $match: { customerId: { $in: customerIds } } }] : []),
        {
          $group: {
            _id: '$customerId',
            cashPaise: againstOutstanding(PaymentMode.CASH),
            onlinePaise: againstOutstanding(PaymentMode.ONLINE),
            deductionPaise: againstOutstanding(PaymentMode.DEDUCTION),
            lastPaymentDate: { $max: { $cond: [{ $ne: ['$paymentMode', PaymentMode.DEDUCTION] }, '$paymentDate', null] } },
          },
        },
      ])
      .session(session ?? null)
      .exec();
  }


  findByReceipt(receiptId: Types.ObjectId, session?: ClientSession): Promise<Payment[]> {
    return this.model.find({ receiptId }).session(session ?? null).lean<Payment[]>().exec();
  }

  async deleteByIds(ids: Types.ObjectId[], session?: ClientSession): Promise<void> {
    await this.model.deleteMany({ _id: { $in: ids } }, { session }).exec();
  }

  /** Every payment of the customer: sale payments and those against old outstanding. */
  async deleteByCustomer(customerId: Types.ObjectId, session?: ClientSession): Promise<number> {
    const res = await this.model.deleteMany({ customerId }, { session }).exec();
    return res.deletedCount;
  }

  async deleteBySale(saleId: Types.ObjectId, session?: ClientSession): Promise<number> {
    const res = await this.model.deleteMany({ saleId }, { session }).exec();
    return res.deletedCount;
  }

  async deleteSaleEntryPayments(saleId: Types.ObjectId, mode: PaymentMode, session?: ClientSession): Promise<void> {
    await this.model.deleteMany({ saleId, source: PaymentSource.SALE_ENTRY, paymentMode: mode }, { session }).exec();
  }

  async reassignCustomer(saleId: Types.ObjectId, customerId: Types.ObjectId, session?: ClientSession): Promise<void> {
    await this.model.updateMany({ saleId }, { $set: { customerId } }, { session }).exec();
  }

  async moveSaleEntryDate(saleId: Types.ObjectId, paymentDate: Date, session?: ClientSession): Promise<void> {
    await this.model
      .updateMany({ saleId, source: PaymentSource.SALE_ENTRY }, { $set: { paymentDate } }, { session })
      .exec();
  }

  /** Money collected (and deductions given) in the range, by payment date (not sale date). */
  async totalsForRange(range: DateRange): Promise<CollectionTotals> {
    const [row] = await this.model
      .aggregate<CollectionTotals>([
        { $match: { paymentDate: { $gte: range.from, $lt: range.toExclusive } } },
        {
          $group: {
            _id: null,
            count: { $sum: { $cond: [{ $ne: ['$paymentMode', PaymentMode.DEDUCTION] }, 1, 0] } },
            cashPaise: byMode(PaymentMode.CASH),
            onlinePaise: byMode(PaymentMode.ONLINE),
            deductionPaise: byMode(PaymentMode.DEDUCTION),
          },
        },
        { $project: { _id: 0 } },
      ])
      .exec();
    return row ?? { count: 0, cashPaise: 0, onlinePaise: 0, deductionPaise: 0 };
  }

  series(range: DateRange, format: '%Y-%m-%d' | '%Y-%m', filter: QueryFilter<Payment> = {}): Promise<CollectionBucket[]> {
    return this.model
      .aggregate<CollectionBucket>([
        { $match: { $and: [filter, { paymentDate: { $gte: range.from, $lt: range.toExclusive } }] } },
        {
          $group: {
            _id: { $dateToString: { date: '$paymentDate', format, timezone: 'UTC' } },
            cashPaise: byMode(PaymentMode.CASH),
            onlinePaise: byMode(PaymentMode.ONLINE),
            deductionPaise: byMode(PaymentMode.DEDUCTION),
          },
        },
      ])
      .exec();
  }

  recent(onOrBefore: Date, limit: number): Promise<PaymentWithCustomer[]> {
    return this.model
      .find({ paymentDate: { $lte: onOrBefore }, ...RECEIVED })
      .sort({ paymentDate: -1, createdAt: -1, _id: -1 })
      .limit(limit)
      .populate('customerId', 'ownerName phone')
      .lean<PaymentWithCustomer[]>()
      .exec();
  }
}
