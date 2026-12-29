import mongoose from 'mongoose';
import { FULFILLMENT_MODES } from '@cobuy/shared';

const categorySchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9-]+$/,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    icon: { type: String, default: 'tag' },
    subcategories: { type: [String], default: [] },
    fulfillmentMode: {
      type: String,
      enum: Object.values(FULFILLMENT_MODES),
      required: true,
      default: FULFILLMENT_MODES.SHIPPING,
    },
    attributeSchemaKey: {
      type: String,
      required: true,
      default: 'generic',
    },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

categorySchema.index({ isActive: 1, displayOrder: 1 });

export const Category = mongoose.models.Category || mongoose.model('Category', categorySchema);
