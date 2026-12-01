import mongoose from 'mongoose';

// Single document. Off until an admin enables it, so existing delivery behaviour is unchanged by default.
// How "product missing" claims are decided. Anything unknown is treated as ADMIN_APPROVAL.
// To automate later, switch the setting to AUTO or add a new mode here and handle it in openBoxService.
export const MISSING_CLAIM_MODES = ['ADMIN_APPROVAL', 'AUTO'];
export const needsMissingApproval = (mode) => mode !== 'AUTO';

const openBoxSettingSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    enabled: { type: Boolean, default: false },
    // Categories whose products cannot be rejected at the door
    excludedCategories: { type: [String], default: [] },
    // Delivery and COD fee are given back only when every item in the order is rejected
    refundFeesOnFullReturn: { type: Boolean, default: true },
    missingClaimMode: { type: String, enum: MISSING_CLAIM_MODES, default: 'ADMIN_APPROVAL' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

openBoxSettingSchema.statics.getSettings = async function () {
  return (await this.findOne({ key: 'default' }).lean()) || { enabled: false, excludedCategories: [], refundFeesOnFullReturn: true, missingClaimMode: 'ADMIN_APPROVAL' };
};

export default mongoose.model('OpenBoxSetting', openBoxSettingSchema);
