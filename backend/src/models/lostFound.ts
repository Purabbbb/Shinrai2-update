import mongoose, { Schema } from 'mongoose';

export const LF_CATEGORIES = ['ID_CARD', 'WALLET', 'PHONE', 'KEYS', 'BOTTLE', 'BOOKS', 'BAG', 'ELECTRONICS', 'OTHER'] as const;
export const LF_STATUSES = ['OPEN', 'MATCHED', 'CLAIMED', 'RETURNED', 'CLOSED'] as const;

const claimSchema = new Schema({
  claimantId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  claimantName: { type: String, required: true },
  proofDetails: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  createdAt: { type: Date, default: Date.now },
  reviewedAt: { type: Date, default: null },
});

const lostFoundSchema = new Schema({
  kind: { type: String, enum: ['LOST', 'FOUND'], required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  category: { type: String, enum: LF_CATEGORIES, required: true },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  photo: {
    type: new Schema({
      storageKey: { type: String, required: true },
      originalName: { type: String, required: true },
      mimeType: { type: String, required: true },
      size: { type: Number, required: true },
    }, { _id: false }),
    default: null,
  },
  blockId: { type: Schema.Types.ObjectId, ref: 'CampusBlock', default: null },
  blockName: { type: String, default: 'Campus' },
  placeDetail: { type: String, default: '', maxlength: 160 },
  itemDate: { type: Date, required: true, default: Date.now },
  contactPreference: { type: String, enum: ['IN_APP_ONLY'], default: 'IN_APP_ONLY' },
  depositedAtSecurity: { type: Boolean, default: false },
  depositLocation: { type: String, default: '', maxlength: 160 },
  status: { type: String, enum: LF_STATUSES, default: 'OPEN' },
  postedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  matchedItemIds: { type: [Schema.Types.ObjectId], ref: 'LostFoundItem', default: [] },
  claims: { type: [claimSchema], default: [] },
  expiresAt: { type: Date, required: true },
  isSample: { type: Boolean, default: false },
}, { timestamps: true, collection: 'lost_found_items' });

lostFoundSchema.index({ kind: 1, category: 1, status: 1, createdAt: -1 });
lostFoundSchema.index({ expiresAt: 1 });

export const LostFoundItem = mongoose.model('LostFoundItem', lostFoundSchema);
export type LostFoundDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof lostFoundSchema>>;
