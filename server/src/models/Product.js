import mongoose from 'mongoose';
import { CATEGORY_SLUGS } from '@cobuy/shared';

const eyewearDetailsSchema = new mongoose.Schema(
  {
    productType: {
      type: String,
      enum: ['eyeglasses', 'sunglasses', 'computer_glasses', 'frames', 'lens'],
      required: true,
    },
    frameShape: { type: String, trim: true, required: true },
    frameMaterial: { type: String, trim: true, default: '' },
    frameSize: { type: String, trim: true, default: '' },
    lensType: { type: String, trim: true, default: '' },
    lensPowerSupported: { type: Boolean, default: true },
    onePlusOneEligible: { type: Boolean, default: false },
  },
  { _id: false }
);

const fashionDetailsSchema = new mongoose.Schema(
  {
    productType: {
      type: String,
      enum: ['mens_clothing', 'womens_clothing', 'shoes', 'bags', 'accessories'],
      required: true,
    },
    size: { type: String, trim: true, required: true },
    color: { type: String, trim: true, required: true },
    material: { type: String, trim: true, default: '' },
    gender: { type: String, enum: ['men', 'women', 'unisex'], default: 'unisex' },
    sku: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const movieDetailsSchema = new mongoose.Schema(
  {
    movieTitle: { type: String, trim: true, required: true },
    cinemaChain: { type: String, trim: true, required: true },
    theaterName: { type: String, trim: true, required: true },
    screen: { type: String, trim: true, default: '' },
    showDate: { type: Date, required: true },
    showTime: { type: String, trim: true, required: true },
    seatCategory: { type: String, trim: true, required: true },
    language: { type: String, trim: true, default: '' },
    format: { type: String, trim: true, default: '2D' },
    bogoEligible: { type: Boolean, default: false },
    bookingExpiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true, default: '' },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
      index: true,
    },
    categorySlug: { type: String, required: true, lowercase: true, trim: true, index: true },
    brand: { type: String, required: true, trim: true, index: true },
    retailer: { type: String, required: true, trim: true, index: true },
    mallOrVenue: { type: String, trim: true, default: '', index: true },
    city: { type: String, required: true, trim: true, index: true },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'pricePaise must be an integer in paise',
      },
    },
    stockQuantity: { type: Number, required: true, min: 0, default: 1 },
    images: {
      type: [
        {
          url: { type: String, required: true },
          publicId: { type: String, default: '' },
          alt: { type: String, default: '' },
        },
      ],
      default: [],
    },
    variants: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // Category-specific validated subdocuments
    eyewearDetails: { type: eyewearDetailsSchema, default: undefined },
    fashionDetails: { type: fashionDetailsSchema, default: undefined },
    movieDetails: { type: movieDetailsSchema, default: undefined },
    // Extensible attributes for future categories (restaurants, electronics, travel, entertainment)
    extensibleAttributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

productSchema.pre('validate', function validateCategoryDetails(next) {
  if (this.categorySlug === CATEGORY_SLUGS.EYEWEAR && !this.eyewearDetails) {
    return next(new Error('eyewearDetails is required for eyewear products'));
  }
  if (this.categorySlug === CATEGORY_SLUGS.FASHION && !this.fashionDetails) {
    return next(new Error('fashionDetails is required for fashion products'));
  }
  if (this.categorySlug === CATEGORY_SLUGS.MOVIES && !this.movieDetails) {
    return next(new Error('movieDetails is required for movie ticket products'));
  }
  return next();
});

productSchema.index({
  title: 'text',
  brand: 'text',
  retailer: 'text',
  mallOrVenue: 'text',
});
productSchema.index({ categorySlug: 1, city: 1, isActive: 1, pricePaise: 1 });

export const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
