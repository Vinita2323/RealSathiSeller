import API from './api';
import { uploadRegistrationImage as uploadImage } from '../utils/uploadRegistrationImage';

export const OPEN_BOX_REASONS = {
  WRONG_PRODUCT: 'Wrong product delivered',
  DAMAGED: 'Product damaged',
  EXPIRED: 'Product expired',
  MISSING: 'Product missing',
  QUALITY_ISSUE: 'Product quality issue',
  OTHER: 'Other reason',
};

export const OPEN_BOX_STATUS_LABELS = {
  AWAITING_CUSTOMER: 'Waiting for customer',
  ACCEPTED: 'Accepted',
  RETURN_REQUESTED: 'Return requested',
  COLLECTED: 'Picked up / Return initiated',
  COMPLETED: 'Completed',
};

export const REFUND_LABELS = {
  NOT_REQUIRED: 'No refund needed',
  PENDING: 'Refund Pending',
  PROCESSING: 'Refund Processing',
  COMPLETED: 'Refund Completed',
  FAILED: 'Refund Failed',
};

export const CLAIM_LABELS = { PENDING: 'Waiting for admin approval', APPROVED: 'Claim approved', REJECTED: 'Claim rejected' };

export const money = (n) => `₹${Number(n || 0).toFixed(2)}`;
export const errorMessage = (err) => err?.response?.data?.message || err?.message || 'Something went wrong. Please try again.';
export const uploadOpenBoxImage = (file) => uploadImage(file, 'misc');

const data = (promise) => promise.then((res) => res.data);
const role = (name) => ({
  get: (orderId) => data(API.get(`/open-box/${name}/${orderId}`)),
  post: (orderId, action, body) => data(API.post(`/open-box/${name}/${orderId}/${action}`, body)),
});

export const openBoxService = {
  user: role('user'),
  captain: role('captain'),
  admin: {
    list: (params) => data(API.get('/open-box/admin/returns', { params })),
    act: (id, action, note) => data(API.post(`/open-box/admin/returns/${id}/action`, { action, note })),
    getSettings: () => data(API.get('/open-box/admin/settings')),
    saveSettings: (settings) => data(API.put('/open-box/admin/settings', settings)),
  },
};

export default openBoxService;
