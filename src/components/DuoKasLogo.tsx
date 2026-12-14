import React from 'react';
import { GradientTheme } from '../types';

interface DuoKasLogoProps {
  size?: number;
  theme: GradientTheme;
  className?: string;
}

/**
 * Pure geometric SVG logo for DuoKas.
 * Two balanced interlocking geometric capsules representing 2 partners,
 * unified around a central faceted coin and top piggy-bank coin slot.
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
        <linearGradient
          id={`${gradId}-left`}
          x1="8"
          y1="14"
          x2="56"
          y2="52"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={theme.from} />
          <stop offset="100%" stopColor={theme.to} />
        </linearGradient>
        <linearGradient
          id={`${gradId}-right`}
          x1="56"
          y1="14"
          x2="8"
          y2="52"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={theme.to} />
          <stop offset="100%" stopColor={theme.from} stopOpacity="0.88" />
        </linearGradient>
        <linearGradient
          id={`${gradId}-coin`}
          x1="24"
          y1="10"
          x2="40"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={theme.to} />
          <stop offset="100%" stopColor={theme.from} />
        </linearGradient>
      </defs>

      {/* Architectural squircle backing plate */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill={`url(#${gradId}-left)`}
        fillOpacity="0.12"
      />

      {/* Piggy-bank top coin slot (centered, balanced clearance) */}
      <rect
        x="22"
        y="11"
        width="20"
        height="4"
        rx="2"
        fill={`url(#${gradId}-coin)`}
      />

      {/* Left interlocking geometric vessel (User 1) */}
      <rect
        x="10.5"
        y="20.5"
        width="27.5"
        height="27.5"
        rx="9.5"
        fill={`url(#${gradId}-left)`}
        fillOpacity="0.15"
        stroke={`url(#${gradId}-left)`}
        strokeWidth="4.2"
      />

      {/* Right interlocking geometric vessel (User 2) */}
      <rect
        x="26"
        y="20.5"
        width="27.5"
        height="27.5"
        rx="9.5"
        fill={`url(#${gradId}-right)`}
        fillOpacity="0.15"
        stroke={`url(#${gradId}-right)`}
        strokeWidth="4.2"
      />

      {/* Central faceted coin locking both vessels together */}
      <polygon
        points="32,25 39,34.25 32,43.5 25,34.25"
        fill={`url(#${gradId}-coin)`}
      />
      <polygon
        points="32,28.4 35.8,34.25 32,40.1 28.2,34.25"
        fill="#FFFFFF"
        fillOpacity="0.34"
      />
    </svg>
  );
};
