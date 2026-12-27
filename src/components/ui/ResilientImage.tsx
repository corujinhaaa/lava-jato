import { useState } from 'react';
import { Car } from 'lucide-react';

interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
}

export function ResilientImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
  fallbackSubtitle,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 text-white p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Car className="w-8 h-8 text-sky-300 mb-2 opacity-90" strokeWidth={1.5} />
        {fallbackTitle && (
          <p className="font-display text-base font-semibold tracking-tight">{fallbackTitle}</p>
        )}
        {fallbackSubtitle && (
          <p className="text-xs text-slate-300 mt-1">{fallbackSubtitle}</p>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
