import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

const { createApp } = await import('../app.js');
const { User, Category, Offer, AuditLog } = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let categories = [];
let offers = [];
let auditLogs = [];

function queryable(val) {
  return {
    select: () => Promise.resolve(val),
    sort: () => queryable(val),
    skip: () => queryable(val),
    limit: () => queryable(val),
    lean: () => Promise.resolve(val),
    then: (resolve, reject) => Promise.resolve(val).then(resolve, reject),
  };
}

function makeDoc(arr, data) {
  const doc = {
    _id: data._id || new mongoose.Types.ObjectId(),
    isActive: data.isActive !== false,
    createdAt: new Date(),
    ...data,
    async save() {
      const idx = arr.findIndex((x) => String(x._id) === String(this._id));
      if (idx === -1) arr.push(this);
      else arr[idx] = this;
      return this;
    },
  };
  return doc;
}

let adminToken;
let customerToken;
let customerUser;

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) =>
    queryable(users.find((u) => String(u._id) === String(id)) || null)
  );
  jest.spyOn(Category, 'findOne').mockImplementation((filter = {}) =>
    queryable(
      categories.find((c) => c.slug === filter.slug && c.isActive === true) || null
    )
  );
  jest.spyOn(Offer, 'find').mockImplementation((filter = {}) => {
    const matched = offers.filter((o) => {
      if (filter.isActive !== undefined && o.isActive !== filter.isActive) return false;
      if (filter.verificationStatus && o.verificationStatus !== filter.verificationStatus) {
        return false;
      }
      if (filter.validUntil?.$gt && o.validUntil <= filter.validUntil.$gt) return false;
      if (filter.categorySlug && o.categorySlug !== filter.categorySlug) return false;
      return true;
    });
    return queryable(matched);
  });
  jest.spyOn(Offer, 'countDocuments').mockImplementation(async (filter = {}) => {
    return offers.filter((o) => {
      if (filter.isActive !== undefined && o.isActive !== filter.isActive) return false;
      if (filter.verificationStatus && o.verificationStatus !== filter.verificationStatus) {
        return false;
      }
      if (filter.validUntil?.$gt && o.validUntil <= filter.validUntil.$gt) return false;
      return true;
    }).length;
  });
  jest.spyOn(Offer, 'findById').mockImplementation((id) =>
    queryable(offers.find((o) => String(o._id) === String(id)) || null)
  );
  jest.spyOn(Offer, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(offers, data);
    offers.push(doc);
    return doc;
  });
  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    const entry = { _id: new mongoose.Types.ObjectId(), ...data };
    auditLogs.push(entry);
    return entry;
  });
});

beforeEach(() => {
  const admin = { _id: new mongoose.Types.ObjectId(), role: 'ADMIN', permissions: [], isActive: true };
  customerUser = { _id: new mongoose.Types.ObjectId(), role: 'CUSTOMER', permissions: [], isActive: true };
  users = [admin, customerUser];
  adminToken = signAccessToken(admin);
  customerToken = signAccessToken(customerUser);
  categories = [makeDoc(categories, { slug: 'eyewear', name: 'Eyewear', isActive: true })];
  offers = [];
  auditLogs = [];
});

describe('Phase 4 Offer Management & Verification', () => {
  test('customer-submitted offer always enters PENDING_REVIEW ignoring spoofed verificationStatus', async () => {
    const res = await request(app)
      .post('/api/v1/offers')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        title: 'Lenskart 1+1 Offer',
        offerType: '1+1',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        city: 'Hyderabad',
        verificationStatus: 'VERIFIED',
        validFrom: new Date().toISOString(),
        validUntil: new Date(Date.now() + 86_400_000).toISOString(),
      });

    expect(res.status).toBe(201);
    expect(res.body.data.offer.verificationStatus).toBe('PENDING_REVIEW');
    expect(res.body.data.offer.verifiedBy).toBeNull();
  });

  test('public GET /offers hides PENDING_REVIEW and REJECTED offers', async () => {
    offers.push(
      makeDoc(offers, {
        title: 'Pending Offer',
        categorySlug: 'eyewear',
        verificationStatus: 'PENDING_REVIEW',
        validUntil: new Date(Date.now() + 86_400_000),
      }),
      makeDoc(offers, {
        title: 'Verified Offer',
        categorySlug: 'eyewear',
        verificationStatus: 'VERIFIED',
        validUntil: new Date(Date.now() + 86_400_000),
      })
    );

    const pubRes = await request(app).get('/api/v1/offers');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.offers).toHaveLength(1);
    expect(pubRes.body.data.offers[0].title).toBe('Verified Offer');
  });

  test('blocks CUSTOMER from verifying offers and allows ADMIN with AuditLog', async () => {
    const created = makeDoc(offers, {
      title: 'Store Promo',
      categorySlug: 'eyewear',
      verificationStatus: 'PENDING_REVIEW',
      validUntil: new Date(Date.now() + 86_400_000),
    });
    offers.push(created);

    const custAttempt = await request(app)
      .patch(`/api/v1/offers/${created._id}/verify`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ status: 'VERIFIED' });
    expect(custAttempt.status).toBe(403);

    const adminVerify = await request(app)
      .patch(`/api/v1/offers/${created._id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'VERIFIED', note: 'Checked store terms' });
    expect(adminVerify.status).toBe(200);
    expect(adminVerify.body.data.offer.verificationStatus).toBe('VERIFIED');
    expect(adminVerify.body.data.offer.verifiedBy).toBeTruthy();
    expect(auditLogs.some((l) => l.action === 'OFFER_VERIFIED')).toBe(true);
  });

  test('rejects invalid percentage, floating paise, and inverted validity dates', async () => {
    const badPct = await request(app)
      .post('/api/v1/offers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Zero Percent Deal',
        offerType: 'PERCENTAGE',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        discountPercent: 0,
        validFrom: new Date().toISOString(),
        validUntil: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(badPct.status).toBe(400);

    const badFlat = await request(app)
      .post('/api/v1/offers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Float Discount',
        offerType: 'FLAT',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        flatDiscountPaise: 99.5,
        validFrom: new Date().toISOString(),
        validUntil: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(badFlat.status).toBe(400);

    const badDates = await request(app)
      .post('/api/v1/offers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Inverted Dates',
        offerType: '1+1',
        categorySlug: 'eyewear',
        retailer: 'Lenskart',
        validFrom: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        validUntil: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(badDates.status).toBe(400);
  });
});
