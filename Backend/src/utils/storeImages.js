export const MAX_STORE_IMAGES = 4;

// Keeps only already-uploaded image URLs (never base64), without duplicates, up to the limit.
export const sanitizeStoreImages = (images) => {
  if (!Array.isArray(images)) return [];
  const urls = images
    .filter((url) => typeof url === 'string')
    .map((url) => url.trim())
    .filter((url) => url.length <= 2000 && (/^https?:\/\//i.test(url) || url.startsWith('/uploads/')));
  return [...new Set(urls)].slice(0, MAX_STORE_IMAGES);
};
