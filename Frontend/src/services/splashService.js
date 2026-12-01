import API from './api';

const CACHE_KEY = 'sathiseller_splash_image';
export const DEFAULT_SPLASH_IMAGE = '/shopping_cart_illustration.png';

// Last known image, or null when this browser has never loaded the settings
export const getCachedSplashImage = () => {
  try {
    return localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
};

const cacheSplashImage = (url) => {
  try {
    localStorage.setItem(CACHE_KEY, url || '');
  } catch {
    // storage unavailable
  }
};

export const splashService = {
  getSettings: async () => {
    const { data } = await API.get('/splash-settings');
    if (data?.success) cacheSplashImage(data.settings?.heroImage);
    return data;
  },

  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);
    const { data } = await API.post('/upload?folder=banners', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    // Local uploads are stored as a relative path so they work on any domain
    return data?.filePath || data?.imageUrl || '';
  },

  updateHeroImage: async (heroImage) => {
    const { data } = await API.put('/splash-settings', { heroImage });
    if (data?.success) cacheSplashImage(data.settings?.heroImage);
    return data;
  },
};

export default splashService;
