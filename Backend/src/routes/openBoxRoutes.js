import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import * as c from '../controllers/openBoxController.js';

const router = express.Router();
const admin = protect('admin', 'super_admin');

// Admin
router.get('/admin/settings', admin, c.getSettings);
router.put('/admin/settings', admin, c.updateSettings);
router.get('/admin/returns', admin, c.adminList);
router.post('/admin/returns/:id/action', admin, c.adminAct);

// Captain
router.get('/captain/:orderId', protect('captain'), c.getForCaptain);
router.post('/captain/:orderId/reached', protect('captain'), c.reached);
router.post('/captain/:orderId/collect', protect('captain'), c.collect);
router.post('/captain/:orderId/complete', protect('captain'), c.complete);
router.post('/captain/:orderId/dispute', protect('captain'), c.dispute);

// Customer
router.get('/user/:orderId', protect('user'), c.getForCustomer);
router.post('/user/:orderId/accept', protect('user'), c.accept);
router.post('/user/:orderId/return', protect('user'), c.requestReturn);

export default router;
