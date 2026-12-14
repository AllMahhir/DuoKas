import React from 'react';
import { GradientTheme } from '../types';

interface DuoKasLogoProps {
  size?: number;
  theme: GradientTheme;
  className?: string;
}

/**
 * Geometric piggy-bank emblem with a gold coin dropping into the top coin slot.
 * Strictly zero text or letters inside the logo.
 */
export const DuoKasLogo: React.FC<DuoKasLogoProps> = ({
  size = 38,
  theme,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');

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
        <linearGradient
          id={`${uid}-pig`}
          x1="10"
          y1="16"
          x2="54"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={theme.from} />
          <stop offset="100%" stopColor={theme.to} />
        </linearGradient>
        <linearGradient
          id={`${uid}-pig-shade`}
          x1="14"
          y1="22"
          x2="50"
          y2="52"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={theme.to} />
          <stop offset="100%" stopColor={theme.from} />
        </linearGradient>
        <linearGradient
          id={`${uid}-gold`}
          x1="23"
          y1="6"
          x2="37"
          y2="24"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="48%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        {/* Clips the bottom of the coin cleanly right inside the top slot */}
        <clipPath id={`${uid}-coin-clip`}>
          <rect x="18" y="4" width="24" height="19.2" />
        </clipPath>
      </defs>

      {/* Subtle architectural backing plate */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill={`url(#${uid}-pig)`}
        fillOpacity="0.11"
      />

      {/* Curled geometric tail */}
      <path
        d="M12.5 34.5C7.8 34.2 7 28.5 10.6 27.6C12.9 27 14 29.4 11.8 30.8"
        stroke={`url(#${uid}-pig)`}
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Back ear */}
      <path
        d="M36 22.5L39.5 15.2C40.1 14 41.8 14.1 42.3 15.3L44.2 21.5"
        fill={`url(#${uid}-pig-shade)`}
      />

      {/* Piggy-bank legs */}
      <rect x="19" y="44" width="6.5" height="9" rx="3.25" fill={`url(#${uid}-pig-shade)`} />
      <rect x="36.5" y="44" width="6.5" height="9" rx="3.25" fill={`url(#${uid}-pig-shade)`} />

      {/* Main geometric piggy-bank body */}
      <rect
        x="11.5"
        y="21.5"
        width="38.5"
        height="27"
        rx="13.5"
        fill={`url(#${uid}-pig)`}
      />

      {/* Front ear */}
      <path
        d="M32.5 23L36.2 14.5C36.8 13.1 38.7 13.2 39.2 14.6L41.5 22.5"
        fill={`url(#${uid}-pig)`}
      />

      {/* Geometric snout */}
      <rect
        x="44.5"
        y="29"
        width="9.5"
        height="12"
        rx="4.75"
        fill={`url(#${uid}-pig-shade)`}
      />
      <circle cx="48.5" cy="33.2" r="1.25" fill="#0F1117" fillOpacity="0.45" />
      <circle cx="48.5" cy="37" r="1.25" fill="#0F1117" fillOpacity="0.45" />

      {/* Friendly minimal eye */}
      <circle cx="41" cy="29.5" r="2.1" fill="#FFFFFF" />
      <circle cx="41.4" cy="29.3" r="0.95" fill="#0F1117" />

      {/* Recessed piggy-bank coin slot */}
      <rect
        x="21.5"
        y="21.6"
        width="16"
        height="3.2"
        rx="1.6"
        fill="#0F1117"
        fillOpacity="0.55"
      />

      {/* Gold coin entering the coin slot */}
      <g clipPath={`url(#${uid}-coin-clip)`}>
        <circle cx="29.5" cy="17.2" r="7.4" fill={`url(#${uid}-gold)`} />
        <circle
          cx="29.5"
          cy="17.2"
          r="5.1"
          stroke="#FEF9C3"
          strokeOpacity="0.72"
          strokeWidth="1.2"
        />
        <rect
          x="28.6"
          y="13.8"
          width="1.8"
          height="6.8"
          rx="0.9"
          fill="#FEF9C3"
          fillOpacity="0.85"
        />
      </g>

      {/* Subtle highlight arc on piggy belly */}
      <path
        d="M17.5 39.5C19.5 42.5 23.5 44.2 28.5 44.2"
        stroke="#FFFFFF"
        strokeOpacity="0.28"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
};
