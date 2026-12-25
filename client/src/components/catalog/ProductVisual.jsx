import { useState } from 'react';
import { PRODUCT_IMAGE_MAP } from '../../config/storefront.js';

const SIZES = {
  sm: { emoji: 'text-3xl', badge: 'h-12 w-12 rounded-xl' },
  md: { emoji: 'text-6xl', badge: 'h-20 w-20 rounded-2xl' },
  lg: { emoji: 'text-8xl sm:text-9xl', badge: 'h-36 w-36 rounded-3xl' }
};

/**
 * Local product photography with the original thematic artwork as a resilient
 * fallback when an image is missing or cannot be decoded.
 */
export function ProductVisual({ product, size = 'md', className = '' }) {
  const accent = product?.accent || '#FCE7F3';
  const sizes = SIZES[size] || SIZES.md;
  const imageSrc = product?.image || product?.imageSrc || PRODUCT_IMAGE_MAP[product?.slug];
  const [imageFailed, setImageFailed] = useState(false);
  const showPhoto = Boolean(imageSrc) && !imageFailed;

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{
        background: `radial-gradient(circle at 32% 26%, ${accent} 0%, rgb(255 255 255 / 0.95) 78%)`
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full border border-brand/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-8 h-28 w-28 rounded-full bg-brand/10 blur-xl"
      />
      {showPhoto ? (
        <img
          src={imageSrc}
          alt={product?.name || 'Grocery product'}
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="relative h-full w-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className={`relative flex items-center justify-center bg-white/55 shadow-soft ring-1 ring-white/80 backdrop-blur-sm ${sizes.badge}`}
        >
          <span className={`${sizes.emoji} leading-none drop-shadow-sm`}>
            {product?.emoji || '🛒'}
          </span>
        </span>
      )}
    </div>
  );
}
