import { describe, expect, test } from '@jest/globals';
import mongoose from 'mongoose';
import { CATEGORY_SLUGS } from '@cobuy/shared';
import { Product, Pool } from '../models/index.js';

describe('Mongoose model category-specific validation', () => {
  const categoryId = new mongoose.Types.ObjectId();
  const creatorId = new mongoose.Types.ObjectId();
  const offerId = new mongoose.Types.ObjectId();

  test('rejects eyewear product missing eyewearDetails', async () => {
    const product = new Product({
      title: 'Test Sunglasses',
      slug: 'test-sunglasses-1',
      categoryId,
      categorySlug: CATEGORY_SLUGS.EYEWEAR,
      brand: 'BrandX',
      retailer: 'RetailerX',
      city: 'Hyderabad',
      pricePaise: 200000,
    });
    await expect(product.validate()).rejects.toThrow(/eyewearDetails/);
  });

  test('accepts valid movie ticket product with movieDetails', async () => {
    const product = new Product({
      title: 'Evening IMAX Ticket',
      slug: 'imax-ticket-1',
      categoryId,
      categorySlug: CATEGORY_SLUGS.MOVIES,
      brand: 'PVR',
      retailer: 'PVR Cinemas',
      mallOrVenue: 'Inorbit Mall',
      city: 'Hyderabad',
      pricePaise: 35000,
      movieDetails: {
        movieTitle: 'Sample Film',
        cinemaChain: 'PVR',
        theaterName: 'Screen 3',
        showDate: new Date(Date.now() + 86_400_000),
        showTime: '19:30',
        seatCategory: 'Recliner',
        bogoEligible: true,
        bookingExpiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    await expect(product.validate()).resolves.toBeUndefined();
  });

  test('rejects pool where maxParticipants < minParticipants', async () => {
    const pool = new Pool({
      shareCode: 'TEST01',
      title: 'Invalid Capacity Pool',
      creatorId,
      categoryId,
      categorySlug: CATEGORY_SLUGS.FASHION,
      offerId,
      retailer: 'FashionStore',
      city: 'Bengaluru',
      minParticipants: 3,
      maxParticipants: 2,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await expect(pool.validate()).rejects.toThrow(/maxParticipants/);
  });
});
