import mongoose from 'mongoose';
import { USER_ROLES } from '@cobuy/shared';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: { type: String, trim: true, sparse: true, index: true },
    authProvider: {
      type: String,
      enum: ['LOCAL', 'GOOGLE'],
      default: 'LOCAL',
    },
    googleId: { type: String, sparse: true, unique: true, default: undefined },
    passwordHash: {
      type: String,
      required: function requirePasswordForLocal() {
        return this.authProvider !== 'GOOGLE';
      },
      select: false,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.CUSTOMER,
      required: true,
      index: true,
    },
    permissions: { type: [String], default: [] },
    isEmailVerified: { type: Boolean, default: false },
    isOfferHolderVerified: { type: Boolean, default: false, index: true },
    offerVerificationMeta: {
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      verifiedAt: { type: Date, default: null },
      notes: { type: String, default: '' },
    },
    avatarUrl: { type: String, default: '' },
    defaultCity: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    emailVerificationTokenHash: { type: String, select: false, default: null },
    emailVerificationExpiresAt: { type: Date, select: false, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpiresAt: { type: Date, select: false, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
