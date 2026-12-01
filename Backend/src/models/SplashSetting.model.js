import mongoose from 'mongoose';

// Single document holding the user app splash screen settings.
const splashSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    // Empty = the app shows its built-in illustration
    heroImage: { type: String, default: '', trim: true },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

const SplashSetting = mongoose.model('SplashSetting', splashSettingSchema);
export default SplashSetting;
