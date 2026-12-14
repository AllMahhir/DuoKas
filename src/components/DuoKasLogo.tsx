import React from 'react';
import { GradientTheme } from '../types';

interface DuoKasLogoProps {
  size?: number;
  theme: GradientTheme;
  className?: string;
}

/**
 * Refined pure geometric SVG logo for DuoKas.
 * Two precision-beveled interlocking vessels symbolizing 2 users,
 * unified by a geometric piggy-bank vault silhouette & coin-slot accent.
 * Strictly zero text or letters inside the emblem.
 */
export const DuoKasLogo: React.FC<DuoKasLogoProps> = ({
  size = 38,
  theme,
  className = '',
}) => {
  const gradId = React.useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Logo DuoKas"
      className={className}
    >
      <defs>
        <linearGradient id={`${gradId}-primary`} x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={theme.from} />
          <stop offset="100%" stopColor={theme.to} />
        </linearGradient>
        <linearGradient id={`${gradId}-secondary`} x1="58" y1="12" x2="10" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={theme.to} />
          <stop offset="100%" stopColor={theme.from} stopOpacity="0.82" />
        </linearGradient>
        <linearGradient id={`${gradId}-coin`} x1="26" y1="8" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={theme.to} />
          <stop offset="100%" stopColor={theme.from} />
        </linearGradient>
      </defs>

      {/* Subtle architectural backing plate */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill={`url(#${gradId}-primary)`}
        fillOpacity="0.1"
      />

      {/* Geometric piggy-bank top coin-slot */}
      <rect
        x="23"
        y="9.5"
        width="18"
        height="3.6"
        rx="1.8"
        fill={`url(#${gradId}-primary)`}
      />

      {/* Left geometric interlocking module (User 1) */}
      <path
        d="M11 26C11 20.4772 15.4772 16 21 16H31.5C34.5376 16 37 18.4624 37 21.5V39.5C37 44.1944 33.1944 48 28.5 48H19C14.5817 48 11 44.4183 11 40V26Z"
        fill={`url(#${gradId}-primary)`}
        fillOpacity="0.14"
        stroke={`url(#${gradId}-primary)`}
        strokeWidth="3.8"
        strokeLinejoin="round"
      />

      {/* Right geometric interlocking module (User 2) + subtle geometric piggy snout bevel */}
      <path
        d="M53 38C53 43.5228 48.5228 48 43 48H32.5C29.4624 48 27 45.5376 27 42.5V24.5C27 19.8056 30.8056 16 35.5 16H45C49.4183 16 53 19.5817 53 24V38Z"
        fill={`url(#${gradId}-secondary)`}
        fillOpacity="0.14"
        stroke={`url(#${gradId}-secondary)`}
        strokeWidth="3.8"
        strokeLinejoin="round"
      />

      {/* Geometric ear/notch accent on upper-left & coin-slot drop */}
      <path
        d="M17.5 16L20.5 11.8C21.1 11 22.3 11.2 22.6 12.2L23.5 16"
        stroke={`url(#${gradId}-primary)`}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Central faceted coin diamond locking both vessels together */}
      <polygon
        points="32,22.5 39.5,32 32,41.5 24.5,32"
        fill={`url(#${gradId}-coin)`}
      />
      <polygon
        points="32,26 36.2,32 32,38 27.8,32"
        fill="#FFFFFF"
        fillOpacity="0.32"
      />
    </svg>
  );
};
