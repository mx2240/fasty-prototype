export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PRODUCT_IMAGE_LENGTH = 500_000;
export const PRODUCT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function isValidProductImage(value = '') {
  if (!value) return true;
  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(value)) return value.length <= MAX_PRODUCT_IMAGE_LENGTH;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function validateProductImage(value, imageStatus = 'idle') {
  if (!isValidProductImage(value)) return 'Enter a valid HTTP(S) image URL or use a PNG, JPEG or WebP upload.';
  if (value && imageStatus === 'error') return 'The image could not be loaded. Check the URL or choose another image.';
  if (value && imageStatus === 'loading') return 'Wait for the image preview to finish loading.';
  return '';
}

export function readProductImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('The selected file is not a valid image.'));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width || 1, image.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) return reject(new Error('Image processing is not available in this browser.'));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > MAX_PRODUCT_IMAGE_LENGTH) {
          return reject(new Error('Processed image is too large. Try a smaller image or use an image URL.'));
        }
        resolve(dataUrl);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
