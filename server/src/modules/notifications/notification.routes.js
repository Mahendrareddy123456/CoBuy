import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { listMyNotifications, markNotificationRead } from './notification.controller.js';

const router = Router();

router.get('/my', requireAuth, listMyNotifications);
router.patch('/:id/read', requireAuth, markNotificationRead);

export default router;
