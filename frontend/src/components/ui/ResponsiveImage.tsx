import { useState } from 'react';

interface ResponsiveImageProps {
  src?: string;
  alt: string;
  aspectClass?: string;
  fallbackText?: string;
  className?: string;
}

export function ResponsiveImage({
  src,
  alt,
  aspectClass = 'aspect-video',
  fallbackText = 'Krikbuzz Live',
  className = '',
}: ResponsiveImageProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${aspectClass} w-full rounded-xl bg-bg-surface border border-border-subtle flex items-center justify-center text-text-muted text-xs font-medium select-none ${className}`}
      >
        {fallbackText}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setHasError(true)}
      className={`${aspectClass} w-full rounded-xl object-cover bg-bg-surface ${className}`}
    />
  );
}
