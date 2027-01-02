import { Router } from 'express';
import { USER_ROLES } from '@cobuy/shared';
import { requireAuth, requireRoles } from '../../middleware/auth.js';
import {
  cancelPool,
  createPool,
  createRequirementPool,
  deleteOwnPool,
  getPoolCancellationEligibility,
  getPoolDetail,
  joinPool,
  leaveMatch,
  leavePool,
  listMyPools,
  listPools,
  lockPool,
} from './pool.controller.js';
import { listPoolMessages, sendPoolMessage } from './poolMessage.controller.js';

const router = Router();

// Public live feed search & shareable detail lookup
router.get('/', listPools);
router.get('/my', requireAuth, listMyPools);
router.get('/:idOrCode', getPoolDetail);

// Customer-only pooling actions (Admins can only view and remove splits)
router.post('/', requireAuth, requireRoles(USER_ROLES.CUSTOMER), createPool);
router.post('/requirement', requireAuth, requireRoles(USER_ROLES.CUSTOMER), createRequirementPool);
router.post('/:id/join', requireAuth, requireRoles(USER_ROLES.CUSTOMER), joinPool);
router.post('/:id/lock', requireAuth, requireRoles(USER_ROLES.CUSTOMER), lockPool);
router.post('/:id/leave-match', requireAuth, requireRoles(USER_ROLES.CUSTOMER), leaveMatch);
router.post('/:id/leave', requireAuth, requireRoles(USER_ROLES.CUSTOMER), leavePool);
router.get('/:id/cancellation-eligibility', requireAuth, getPoolCancellationEligibility);
router.post('/:id/cancel', requireAuth, cancelPool);
router.delete('/:id', requireAuth, requireRoles(USER_ROLES.CUSTOMER), deleteOwnPool);

// Private participant-only chat inside a shared pool
router.get('/:id/messages', requireAuth, listPoolMessages);
router.post('/:id/messages', requireAuth, sendPoolMessage);

export default router;
