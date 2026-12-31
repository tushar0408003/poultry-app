import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import type { DateRange } from '../common/dates';
import { PaymentMode } from '../payments/payment.schema';
import { SupplierPayment } from './supplier-payment.schema';

export interface SupplierPaymentTotals {
  _id: Types.ObjectId;
  /** Payments only, not deductions. */
  count: number;
  /** Everything that lowers the balance: payments + deductions. */
  totalPaise: number;
  deductionPaise: number;
}

@Injectable()
export class SupplierPaymentsRepository {
  constructor(@InjectModel(SupplierPayment.name) private readonly model: Model<SupplierPayment>) {}

  async create(data: Omit<SupplierPayment, '_id' | 'createdAt' | 'updatedAt'>, session?: ClientSession): Promise<SupplierPayment> {
    const [doc] = await this.model.create([data], { session });
    return doc.toObject();
  }

  findById(id: Types.ObjectId, session?: ClientSession): Promise<SupplierPayment | null> {
    return this.model.findById(id).session(session ?? null).lean<SupplierPayment>().exec();
  }

  /** Newest first. */
  findBySupplier(supplierId: Types.ObjectId): Promise<SupplierPayment[]> {
    return this.model.find({ supplierId }).sort({ paymentDate: -1, createdAt: -1 }).lean<SupplierPayment[]>().exec();
  }

  updateById(id: Types.ObjectId, set: Partial<SupplierPayment>, session?: ClientSession): Promise<SupplierPayment | null> {
    return this.model
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after', runValidators: true, session })
      .lean<SupplierPayment>()
      .exec();
  }

  async deleteById(id: Types.ObjectId): Promise<boolean> {
    const res = await this.model.deleteOne({ _id: id }).exec();
    return res.deletedCount === 1;
  }

  async deleteBySupplier(supplierId: Types.ObjectId, session?: ClientSession): Promise<number> {
    const res = await this.model.deleteMany({ supplierId }, { session }).exec();
    return res.deletedCount;
  }

  /** Deductions per day ("%Y-%m-%d") or month ("%Y-%m"), for profit per bucket. */
  deductionSeries(range: DateRange, format: '%Y-%m-%d' | '%Y-%m'): Promise<{ _id: string; totalPaise: number }[]> {
    return this.model
      .aggregate<{ _id: string; totalPaise: number }>([
        { $match: { paymentMode: PaymentMode.DEDUCTION, paymentDate: { $gte: range.from, $lt: range.toExclusive } } },
        { $group: { _id: { $dateToString: { date: '$paymentDate', format, timezone: 'UTC' } }, totalPaise: { $sum: '$amountPaise' } } },
      ])
      .exec();
  }

  totals(supplierIds: Types.ObjectId[], session?: ClientSession): Promise<SupplierPaymentTotals[]> {
    return this.model
      .aggregate<SupplierPaymentTotals>([
        { $match: { supplierId: { $in: supplierIds } } },
        {
          $group: {
            _id: '$supplierId',
            count: { $sum: { $cond: [{ $ne: ['$paymentMode', PaymentMode.DEDUCTION] }, 1, 0] } },
            totalPaise: { $sum: '$amountPaise' },
            deductionPaise: { $sum: { $cond: [{ $eq: ['$paymentMode', PaymentMode.DEDUCTION] }, '$amountPaise', 0] } },
          },
        },
      ])
      .session(session ?? null)
      .exec();
  }
}
