import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';

/** One save the app sent, kept for a week so that sending it again (reply lost on a weak network) does not record it twice. */
@Schema({ collection: 'savedRequests', timestamps: { createdAt: true, updatedAt: false } })
export class SavedRequest {
  /** The app's Idempotency-Key. */
  @Prop({ type: String, required: true })
  _id: string;

  /** What was sent, as JSON: the same key with other values is not a repeat. */
  @Prop({ required: true })
  payload: string;

  /** What the save returned, given back to a repeat. */
  @Prop({ type: MongooseSchema.Types.Mixed })
  result: unknown;

  createdAt: Date;
}

export const SavedRequestSchema = SchemaFactory.createForClass(SavedRequest);
SavedRequestSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });
