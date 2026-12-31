import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum ExpenseCategory {
  FEED = 'FEED',
  TRANSPORT = 'TRANSPORT',
  WAGES = 'WAGES',
  OTHER = 'OTHER',
}

/** Money spent on running the business, other than buying stock (that is a purchase). */
@Schema({ collection: 'expenses', timestamps: true })
export class Expense {
  _id: Types.ObjectId;

  /** Calendar date at 00:00 UTC (see common/dates.ts). */
  @Prop({ required: true, index: true })
  expenseDate: Date;

  @Prop({ required: true, min: 1, validate: { validator: Number.isSafeInteger } })
  amountPaise: number;

  @Prop({ required: true, enum: ExpenseCategory, type: String })
  category: ExpenseCategory;

  @Prop({ trim: true, default: '', maxlength: 500 })
  notes: string;

  createdAt: Date;
  updatedAt: Date;
}

export type ExpenseDocument = HydratedDocument<Expense>;
export const ExpenseSchema = SchemaFactory.createForClass(Expense);
