import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import type { DateRange } from '../common/dates';
import { Expense } from './expense.schema';

const inRange = (range: DateRange) => ({ expenseDate: { $gte: range.from, $lt: range.toExclusive } });

@Injectable()
export class ExpensesRepository {
  constructor(@InjectModel(Expense.name) private readonly model: Model<Expense>) {}

  async create(data: Omit<Expense, '_id' | 'createdAt' | 'updatedAt'>, session?: ClientSession): Promise<Expense> {
    const [doc] = await this.model.create([data], { session });
    return doc.toObject();
  }

  findById(id: Types.ObjectId): Promise<Expense | null> {
    return this.model.findById(id).lean<Expense>().exec();
  }

  /** Newest first. */
  findInRange(range: DateRange): Promise<Expense[]> {
    return this.model.find(inRange(range)).sort({ expenseDate: -1, createdAt: -1, _id: -1 }).lean<Expense[]>().exec();
  }

  updateById(id: Types.ObjectId, set: Partial<Expense>): Promise<Expense | null> {
    return this.model.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after', runValidators: true }).lean<Expense>().exec();
  }

  async deleteById(id: Types.ObjectId): Promise<boolean> {
    const res = await this.model.deleteOne({ _id: id }).exec();
    return res.deletedCount === 1;
  }

  async totalsForRange(range: DateRange): Promise<{ count: number; totalPaise: number }> {
    const [row] = await this.model
      .aggregate<{ count: number; totalPaise: number }>([
        { $match: inRange(range) },
        { $group: { _id: null, count: { $sum: 1 }, totalPaise: { $sum: '$amountPaise' } } },
        { $project: { _id: 0 } },
      ])
      .exec();
    return row ?? { count: 0, totalPaise: 0 };
  }

  /** Per-day ("%Y-%m-%d") or per-month ("%Y-%m") expenses, for profit per bucket. */
  series(range: DateRange, format: '%Y-%m-%d' | '%Y-%m'): Promise<{ _id: string; totalPaise: number }[]> {
    return this.model
      .aggregate<{ _id: string; totalPaise: number }>([
        { $match: inRange(range) },
        { $group: { _id: { $dateToString: { date: '$expenseDate', format, timezone: 'UTC' } }, totalPaise: { $sum: '$amountPaise' } } },
      ])
      .exec();
  }
}
