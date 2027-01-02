import { describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../app.js';

const app = createApp();

describe('Phase 1 API endpoints', () => {
  test('GET /api/v1/health returns service status and dependency flags', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.phase).toBe('number');
    expect(res.body.phase).toBeGreaterThanOrEqual(11);
    expect(res.body.dependencies).toHaveProperty('mongodb');
    expect(res.body.dependencies).toHaveProperty('redis');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  test('GET /api/v1/meta/overview returns honest non-fabricated stats when DB is offline', async () => {
    const res = await request(app).get('/api/v1/meta/overview');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.stats.livePoolCount).toBe(0);
    expect(res.body.data.stats.verifiedSavingsPaise).toBe(0);
    expect(res.body.data.categories.map((c) => c.slug)).toEqual(['eyewear', 'fashion', 'movies', 'others']);
  });

  test('POST /api/v1/meta/pricing/preview calculates exact proportional breakdown', async () => {
    const res = await request(app)
      .post('/api/v1/meta/pricing/preview')
      .send({
        offerType: '1+1',
        items: [
          { label: 'User A', originalValuePaise: 300000 },
          { label: 'User B', originalValuePaise: 100000 },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.data.totalOriginalPaise).toBe(400000);
    expect(res.body.data.totalDiscountPaise).toBe(100000);
    expect(res.body.data.poolPayablePaise).toBe(300000);
    expect(res.body.data.breakdown[0].payablePaise).toBe(225000);
    expect(res.body.data.breakdown[1].payablePaise).toBe(75000);
  });

  test('POST /api/v1/meta/pricing/preview rejects floating-point paise payloads', async () => {
    const res = await request(app)
      .post('/api/v1/meta/pricing/preview')
      .send({
        offerType: '1+1',
        items: [{ label: 'Bad', originalValuePaise: 199.5 }],
      });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('unknown routes return structured 404 JSON', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
