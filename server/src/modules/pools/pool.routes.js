import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  cancelPool,
  createPool,
  createRequirementPool,
  getPoolDetail,
  joinPool,
  listMyPools,
  listPools,
  lockPool,
} from './pool.controller.js';

const router = Router();

// Public live feed search & shareable detail lookup
router.get('/', listPools);
router.get('/my', requireAuth, listMyPools);
router.get('/:idOrCode', getPoolDetail);

// Authenticated pooling actions
router.post('/', requireAuth, createPool);
router.post('/requirement', requireAuth, createRequirementPool);
router.post('/:id/join', requireAuth, joinPool);
router.post('/:id/lock', requireAuth, lockPool);
router.post('/:id/cancel', requireAuth, cancelPool);

export default router;
