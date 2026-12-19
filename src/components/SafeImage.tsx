import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#141921] via-[#0c0f14] to-[#080a0d] text-[#d4af37]/70 ${className}`}
        aria-label={alt}
      >
        <Landmark className="w-6 h-6 mb-1" />
        {fallbackLabel && <span className="text-[11px] text-[#9aa5b5] truncate px-2">{fallbackLabel}</span>}
      </div>
    );
  }

  const base = import.meta.env.BASE_URL || '/';
  const alreadyPrefixed = base !== '/' && src.startsWith(base);
  const resolvedSrc =
    !alreadyPrefixed && (src.startsWith('/src/assets/') || src.startsWith('/assets/'))
      ? `${base}${src.slice(1)}`
      : src;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
