/** Validates the admin promotion form before sending a create/update request. */
export function validatePromotionForm(form) {
  const nextErrors = {};
  if (!form.title.trim()) nextErrors.title = 'Enter a promotion title.';
  if (!form.code.trim() && form.discountType === 'coupon') {
    nextErrors.code = 'Coupon promotions require a code.';
  }
  const value = Number(form.value);
  if (form.value.trim() === '' || !Number.isFinite(value) || value < 0) {
    nextErrors.value = 'Enter a valid value (0 or more).';
  } else if (form.discountType === 'percentage' && value > 100) {
    nextErrors.value = 'Percentage value must be 100 or less.';
  }
  const minOrder = Number(form.minOrderValueGhs);
  if (form.minOrderValueGhs.trim() !== '' && (!Number.isFinite(minOrder) || minOrder < 0)) {
    nextErrors.minOrderValueGhs = 'Enter a valid minimum order value.';
  }
  if (!form.startDate) nextErrors.startDate = 'Choose a start date.';
  if (!form.endDate) nextErrors.endDate = 'Choose an end date.';
  if (form.startDate && form.endDate && form.endDate < form.startDate) {
    nextErrors.endDate = 'End date must be on or after the start date.';
  }
  if (form.code.trim() && !/^[A-Z0-9_-]+$/.test(form.code.trim().toUpperCase())) {
    nextErrors.code = 'Code may only contain A-Z, 0-9, _ and -.';
  }
  if (form.usageLimit.trim() !== '' && (!Number.isInteger(Number(form.usageLimit)) || Number(form.usageLimit) < 1)) {
    nextErrors.usageLimit = 'Usage limit must be a whole number of 1 or more.';
  }
  return nextErrors;
}

/** Builds the API payload, normalizing the promo code and optional fields. */
export function buildPromotionPayload(form, isEdit = false) {
  return {
    code: form.code.trim().toUpperCase() || undefined,
    title: form.title.trim(),
    description: form.description,
    discountType: form.discountType,
    value: Number(form.value),
    minOrderValueGhs: form.minOrderValueGhs.trim() === '' ? 0 : Number(form.minOrderValueGhs),
    usageLimit: form.usageLimit.trim() === '' ? (isEdit ? null : undefined) : Number(form.usageLimit),
    categories: form.categories.split(',').map((item) => item.trim()).filter(Boolean),
    productIds: form.productIds.split(',').map((item) => item.trim()).filter(Boolean),
    startDate: form.startDate || undefined,
    endDate: form.endDate || undefined,
    isActive: form.isActive
  };
}
