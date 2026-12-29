import { Router } from 'express';
import { getOverview, calculatePricingPreview } from './meta.controller.js';

const router = Router();

router.get('/overview', getOverview);
router.post('/pricing/preview', calculatePricingPreview);

export default router;
