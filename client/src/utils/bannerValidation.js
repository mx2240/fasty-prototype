const DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidBannerImage(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return true;
  if (trimmed.startsWith('data:')) return DATA_IMAGE_RE.test(trimmed) && trimmed.length <= 400_000;
  try {
    const url = new URL(trimmed);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export function isValidBannerDestination(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const url = new URL(trimmed);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export const isValidHeroDestination = (value) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return /^#[A-Za-z][A-Za-z0-9_-]*$/.test(trimmed);
  try {
    const url = new URL(trimmed);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
};

export function resolveHeroLink(destination) {
  const trimmed = typeof destination === 'string' ? destination.trim() : '';
  if (!trimmed) return null;
  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('#')) {
    return { kind: 'internal', href: trimmed };
  }
  try {
    const url = new URL(trimmed);
    if (['http:', 'https:'].includes(url.protocol)) return { kind: 'external', href: url.toString() };
  } catch {
    // Ignore malformed destinations.
  }
  return null;
}

/** Returns { kind: 'internal' | 'external' | null, href } for safe banner navigation. */
export function resolveBannerLink(destination) {
  const trimmed = typeof destination === 'string' ? destination.trim() : '';
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return { kind: 'internal', href: trimmed };
  }
  try {
    const url = new URL(trimmed);
    if (['http:', 'https:'].includes(url.protocol)) {
      return { kind: 'external', href: url.toString() };
    }
  } catch {
    // Ignore malformed destinations.
  }
  return null;
}

/** Validates the admin banner form before sending a create/update request. */
export function validateBannerForm(form, imageStatus = 'idle') {
  const nextErrors = {};
  if (!form.title.trim()) nextErrors.title = 'Enter a banner title.';
  if (!form.startDate) nextErrors.startDate = 'Choose a start date.';
  if (!form.endDate) nextErrors.endDate = 'Choose an end date.';
  if (form.startDate && form.endDate && form.endDate < form.startDate) {
    nextErrors.endDate = 'End date must be on or after the start date.';
  }
  if (!isValidBannerImage(form.image)) {
    nextErrors.image = 'Enter an http(s) image URL or upload a PNG, JPEG or WebP image.';
  } else if (imageStatus === 'error') {
    nextErrors.image = 'This image could not be loaded. Check the URL or upload an image.';
  }
  if (!isValidBannerDestination(form.destination)) {
    nextErrors.destination = 'Use an internal path (/shop) or an http(s) URL.';
  }
  return nextErrors;
}
