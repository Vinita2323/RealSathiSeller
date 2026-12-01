import express from 'express';
import { getSplashSettings, updateSplashSettings } from '../controllers/splashSettingController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', getSplashSettings);
router.put('/', protect('admin', 'super_admin'), updateSplashSettings);

export default router;
