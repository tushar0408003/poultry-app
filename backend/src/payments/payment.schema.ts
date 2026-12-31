import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Customer } from '../customers/customer.schema';
import { Sale } from '../sales/sale.schema';

export enum PaymentMode {
  CASH = 'CASH',
  ONLINE = 'ONLINE',
  /** Taken off the balance without money changing hands (discount, short weight…). Never counted as received or paid. */
  DEDUCTION = 'DEDUCTION',
}

/**
 * SALE_ENTRY  - money received while the sale was entered (cash/online fields
 *               on the Add Sale form). Its date always equals the sale date.
 * COLLECTION  - a later payment against an existing sale.
 */
export enum PaymentSource {
  SALE_ENTRY = 'SALE_ENTRY',
  COLLECTION = 'COLLECTION',
}

@Schema({ collection: 'payments', timestamps: { createdAt: true, updatedAt: false } })
export class Payment {
  _id: Types.ObjectId;

  /** null = paid against the customer's outstanding, not a sale. */
  @Prop({ type: Types.ObjectId, ref: Sale.name, default: null })
  saleId: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: Customer.name, required: true })
  customerId: Types.ObjectId;

  /** Rupees as entered (up to 2 decimals), always > 0. Summed via paiseOf() for exact totals. */
  @Prop({ required: true, min: 0.01 })
  amount: number;

  @Prop({ required: true, enum: PaymentMode, type: String })
  paymentMode: PaymentMode;

  /** Calendar date at 00:00 UTC. Collection reports are grouped by this date. */
  @Prop({ required: true })
  paymentDate: Date;

  @Prop({ trim: true, default: '', maxlength: 100 })
  transactionReference: string;

  @Prop({ required: true, enum: PaymentSource, type: String, default: PaymentSource.COLLECTION })
  source: PaymentSource;

  /**
   * Shared by every record written for one payment the user entered: one payment can be split over
   * old dues and several sales, and it is shown and deleted as one. null only on records from before
   * receipts existed (scripts/add-payment-receipts.js fills those in).
   */
  @Prop({ type: Types.ObjectId, default: null })
  receiptId: Types.ObjectId | null;

  createdAt: Date;
}

export type PaymentDocument = HydratedDocument<Payment>;
export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ saleId: 1 });
PaymentSchema.index({ receiptId: 1 });
PaymentSchema.index({ customerId: 1, paymentDate: -1 });
// Same fields as the list sort, _id included: without it MongoDB sorts every payment to show one page.
PaymentSchema.index({ paymentDate: -1, createdAt: -1, _id: -1 });
