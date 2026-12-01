import SplashSetting from '../models/SplashSetting.model.js';

const FILTER = { key: 'default' };

const toPayload = (doc) => ({
  heroImage: doc?.heroImage || '',
  updatedAt: doc?.updatedAt || null,
});

// GET /api/splash-settings (public: shown before login)
export const getSplashSettings = async (req, res, next) => {
  try {
    const settings = await SplashSetting.findOne(FILTER).lean();
    res.status(200).json({ success: true, settings: toPayload(settings) });
  } catch (error) {
    next(error);
  }
};

// PUT /api/splash-settings (admin). An empty heroImage restores the default image.
export const updateSplashSettings = async (req, res, next) => {
  try {
    const { heroImage } = req.body || {};
    if (typeof heroImage !== 'string') {
      return res.status(400).json({ success: false, message: 'heroImage is required' });
    }

    const value = heroImage.trim();
    const isAllowed = value === '' || /^https?:\/\//.test(value) || value.startsWith('/uploads/');
    if (!isAllowed || value.length > 2000) {
      return res.status(400).json({ success: false, message: 'Please upload a valid image' });
    }

    const settings = await SplashSetting.findOneAndUpdate(
      FILTER,
      { $set: { heroImage: value, updatedBy: String(req.user?.id || '') } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
    ).lean();

    res.status(200).json({
      success: true,
      message: value ? 'Splash screen image updated' : 'Splash screen image reset to default',
      settings: toPayload(settings),
    });
  } catch (error) {
    next(error);
  }
};
