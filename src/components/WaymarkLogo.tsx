import React from 'react';

interface WaymarkLogoProps {
  size?: 'sm' | 'lg';
  className?: string;
}

/**
 * Glassmorphic Waymark flight emblem with luminous cyan trajectory arc
 * and crisp airplane silhouette.
 */
export const WaymarkLogo: React.FC<WaymarkLogoProps> = ({
  size = 'sm',
  className = '',
}) => {
  const isLarge = size === 'lg';
  const boxClasses = isLarge ? 'w-16 h-16 rounded-2xl' : 'w-8 h-8 rounded-xl';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center bg-gradient-to-br from-cyan-500/90 to-sky-700/90 text-white border border-white/35 shadow-[0_6px_20px_rgba(6,182,212,0.32)] backdrop-blur-md shrink-0 relative overflow-hidden ${boxClasses} ${className}`}
    >
      <span className="pointer-events-none absolute top-0 inset-x-1.5 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent" />
      <svg
        width={isLarge ? 36 : 19}
        height={isLarge ? 36 : 19}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5.5 26.5C10.5 24.5 15 19.5 19.5 15"
          stroke="#CFFAFE"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="2.2 3.2"
        />
        <circle cx="5.5" cy="26.5" r="2.1" fill="#A5F3FC" />
        <path
          d="M29.4 7.4C28.7 6.7 27.3 7 25.9 8.1L21.3 11.7L11.6 9.3L9.4 11.1L16.7 15.6L13.1 19.2L9.5 18.7L7.9 20.1L11.6 22.3L13.8 26L15.2 24.4L14.7 20.8L18.3 17.2L22.8 24.5L24.6 22.3L22.2 12.6L28.7 10C29.9 9.2 30.1 8.1 29.4 7.4Z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
};
