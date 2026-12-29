import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString('hex');

const { createApp } = await import('../app.js');
const { User, Category, Product, AuditLog } = await import('../models/index.js');
const { signAccessToken } = await import('../utils/tokens.js');

const app = createApp();

let users = [];
let categories = [];
let products = [];
let auditLogs = [];

function makeQueryable(val) {
  return {
    select: () => Promise.resolve(val),
    sort: () => makeQueryable(val),
    skip: () => makeQueryable(val),
    limit: () => makeQueryable(val),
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

beforeAll(() => {
  jest.spyOn(User, 'findById').mockImplementation((id) => {
    const found = users.find((u) => String(u._id) === String(id)) || null;
    return makeQueryable(found);
  });

  jest.spyOn(Category, 'find').mockImplementation((filter = {}) => {
    const matched = categories.filter((c) => (filter.isActive ? c.isActive === true : true));
    return makeQueryable(matched);
  });
  jest.spyOn(Category, 'findOne').mockImplementation((filter = {}) => {
    const found = categories.find(
      (c) =>
        (!filter.slug || c.slug === filter.slug) &&
        (filter.isActive === undefined || c.isActive === filter.isActive)
    );
    return makeQueryable(found || null);
  });
  jest.spyOn(Category, 'findById').mockImplementation((id) => {
    return makeQueryable(categories.find((c) => String(c._id) === String(id)) || null);
  });
  jest.spyOn(Category, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(categories, data);
    categories.push(doc);
    return doc;
  });

  jest.spyOn(Product, 'find').mockImplementation((filter = {}) => {
    const matched = products.filter((p) => {
      if (filter.isActive && !p.isActive) return false;
      if (filter.categorySlug && p.categorySlug !== filter.categorySlug) return false;
      if (filter.city && !filter.city.test(p.city)) return false;
      return true;
    });
    return makeQueryable(matched);
  });
  jest.spyOn(Product, 'countDocuments').mockImplementation(async (filter = {}) => {
    return products.filter((p) => {
      if (filter.isActive && !p.isActive) return false;
      if (filter.categorySlug && p.categorySlug !== filter.categorySlug) return false;
      return true;
    }).length;
  });
  jest.spyOn(Product, 'findOne').mockImplementation((filter = {}) => {
    const found = products.find((p) => {
      if (filter._id && String(p._id) !== String(filter._id)) return false;
      if (filter.slug && p.slug !== filter.slug) return false;
      if (filter.isActive !== undefined && p.isActive !== filter.isActive) return false;
      return true;
    });
    return makeQueryable(found || null);
  });
  jest.spyOn(Product, 'create').mockImplementation(async (data) => {
    const doc = makeDoc(products, data);
    products.push(doc);
    return doc;
  });

  jest.spyOn(AuditLog, 'create').mockImplementation(async (data) => {
    const entry = { _id: new mongoose.Types.ObjectId(), ...data };
    auditLogs.push(entry);
    return entry;
  });
});

beforeEach(() => {
  const admin = {
    _id: new mongoose.Types.ObjectId(),
    role: 'ADMIN',
    permissions: [],
    isActive: true,
  };
  const customer = {
    _id: new mongoose.Types.ObjectId(),
    role: 'CUSTOMER',
    permissions: [],
    isActive: true,
  };
  users = [admin, customer];
  adminToken = signAccessToken(admin);
  customerToken = signAccessToken(customer);

  categories = [
    makeDoc(categories, { slug: 'eyewear', name: 'Eyewear', fulfillmentMode: 'SHIPPING' }),
    makeDoc(categories, { slug: 'fashion', name: 'Fashion', fulfillmentMode: 'SHIPPING' }),
    makeDoc(categories, { slug: 'movies', name: 'Movies', fulfillmentMode: 'DIGITAL_TICKET' }),
  ];
  products = [];
  auditLogs = [];
});

describe('Phase 3 Multi-Category Catalog APIs', () => {
  test('blocks CUSTOMER from creating categories or products (backend RBAC)', async () => {
    const catRes = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ slug: 'electronics', name: 'Electronics' });
    expect(catRes.status).toBe(403);

    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ title: 'Unauthorized Item' });
    expect(prodRes.status).toBe(403);
  });

  test('enforces category-specific validation for eyewear, fashion, and movies', async () => {
    // Missing eyewearDetails
    const badEyewear = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Air Flex Frame',
        categorySlug: 'eyewear',
        brand: 'Lenskart Air',
        retailer: 'Lenskart',
        city: 'Hyderabad',
        pricePaise: 150000,
      });
    expect(badEyewear.status).toBe(400);

    // Floating-point pricePaise rejected
    const floatPrice = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Denim Jacket',
        categorySlug: 'fashion',
        brand: 'BrandY',
        retailer: 'StoreY',
        city: 'Bengaluru',
        pricePaise: 2499.5,
        fashionDetails: {
          productType: 'mens_clothing',
          size: 'L',
          color: 'Blue',
        },
      });
    expect(floatPrice.status).toBe(400);

    // Past movie bookingExpiresAt rejected
    const pastMovie = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Night Show Ticket',
        categorySlug: 'movies',
        brand: 'PVR',
        retailer: 'PVR Cinemas',
        city: 'Hyderabad',
        pricePaise: 35000,
        movieDetails: {
          movieTitle: 'Sample Movie',
          cinemaChain: 'PVR',
          theaterName: 'Screen 1',
          showDate: new Date(Date.now() + 86_400_000).toISOString(),
          showTime: '21:00',
          seatCategory: 'Gold',
          bookingExpiresAt: new Date(Date.now() - 60_000).toISOString(),
        },
      });
    expect(pastMovie.status).toBe(400);

    // Valid eyewear product succeeds and logs audit event
    const okEyewear = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Blue Cut Computer Glasses',
        categorySlug: 'eyewear',
        brand: 'Lenskart Air',
        retailer: 'Lenskart',
        mallOrVenue: 'Inorbit Mall',
        city: 'Hyderabad',
        pricePaise: 150000,
        stockQuantity: 12,
        eyewearDetails: {
          productType: 'computer_glasses',
          frameShape: 'Rectangle',
          frameMaterial: 'TR90',
          lensType: 'Blue Cut',
          onePlusOneEligible: true,
        },
      });
    expect(okEyewear.status).toBe(201);
    expect(okEyewear.body.data.product.pricePaise).toBe(150000);
    expect(auditLogs.some((l) => l.action === 'PRODUCT_CREATED')).toBe(true);
  });

  test('supports extensible future categories (e.g. restaurants) without schema changes', async () => {
    const newCat = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        slug: 'restaurants',
        name: 'Restaurants',
        fulfillmentMode: 'VOUCHER',
        attributeSchemaKey: 'restaurants',
      });
    expect(newCat.status).toBe(201);

    const voucher = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Buffet 1+1 Voucher',
        categorySlug: 'restaurants',
        brand: 'DiningClub',
        retailer: 'FineBistro',
        city: 'Mumbai',
        pricePaise: 120000,
        extensibleAttributes: { mealType: 'dinner', validWeekdaysOnly: true },
      });
    expect(voucher.status).toBe(201);
    expect(voucher.body.data.product.extensibleAttributes.mealType).toBe('dinner');
  });

  test('lists products with category filtering and pagination metadata', async () => {
    products.push(
      makeDoc(products, {
        title: 'Frame A',
        slug: 'frame-a',
        categorySlug: 'eyewear',
        city: 'Hyderabad',
        pricePaise: 120000,
      }),
      makeDoc(products, {
        title: 'Sneakers B',
        slug: 'sneakers-b',
        categorySlug: 'fashion',
        city: 'Mumbai',
        pricePaise: 320000,
      })
    );

    const res = await request(app).get('/api/v1/products?category=eyewear&page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.body.data.products).toHaveLength(1);
    expect(res.body.data.products[0].title).toBe('Frame A');
    expect(res.body.data.pagination.total).toBe(1);
  });
});
