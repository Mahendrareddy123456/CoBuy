import { Router } from 'express';
import healthRoutes from '../modules/health/health.routes.js';
import metaRoutes from '../modules/meta/meta.routes.js';
import authRoutes from '../modules/auth/auth.routes.js';
import categoryRoutes from '../modules/catalog/category.routes.js';
import productRoutes from '../modules/catalog/product.routes.js';
import offerRoutes from '../modules/offers/offer.routes.js';
import poolRoutes from '../modules/pools/pool.routes.js';
import paymentRoutes from '../modules/payments/payment.routes.js';
import orderRoutes from '../modules/orders/order.routes.js';
import notificationRoutes from '../modules/notifications/notification.routes.js';
import adminRoutes from '../modules/admin/admin.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/meta', metaRoutes);
router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/offers', offerRoutes);
router.use('/pools', poolRoutes);
router.use('/payments', paymentRoutes);
router.use('/orders', orderRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin', adminRoutes);

export default router;
