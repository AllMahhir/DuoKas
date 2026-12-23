import React from 'react';

interface NexaLogoProps {
  size?: number;
  className?: string;
}

/**
 * Refined abstract orbital-nexus emblem for Nexa.
 * Uses a fixed signature palette (deep slate plate, luminous sky-indigo & teal arcs,
 * pearl core) that stays completely independent of the app's dynamic theme color.
 */
export const NexaLogo: React.FC<NexaLogoProps> = ({
  size = 38,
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
      aria-label="Logo Nexa"
      className={className}
    >
      <defs>
        <linearGradient
          id={`${uid}-bg`}
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0C1322" />
          <stop offset="100%" stopColor="#17233B" />
        </linearGradient>

        <radialGradient
          id={`${uid}-glow`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(32 32) rotate(90) scale(22)"
        >
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>

        <linearGradient
          id={`${uid}-arc-a`}
          x1="17"
          y1="29"
          x2="44"
          y2="21"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>

        <linearGradient
          id={`${uid}-arc-b`}
          x1="47"
          y1="35"
          x2="20"
          y2="43"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#5EEAD4" />
          <stop offset="55%" stopColor="#2DD4BF" />
          <stop offset="100%" stopColor="#818CF8" />
        </linearGradient>

        <radialGradient
          id={`${uid}-core`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(30.6 30.6) rotate(45) scale(7.2)"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </radialGradient>
      </defs>

      {/* Fixed deep-slate architectural plate */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill={`url(#${uid}-bg)`}
      />
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="16"
        fill={`url(#${uid}-glow)`}
      />
      <rect
        x="4.5"
        y="4.5"
        width="55"
        height="55"
        rx="15.5"
        stroke="#FFFFFF"
        strokeOpacity="0.13"
        strokeWidth="1"
      />

      {/* Precision hairline aperture ring */}
      <circle
        cx="32"
        cy="32"
        r="8.8"
        stroke="#E2E8F0"
        strokeOpacity="0.18"
        strokeWidth="1"
      />

      {/* Upper-left flowing abstract arc (190° -> 320°, r=15) */}
      <path
        d="M17.23 29.40 A15 15 0 0 1 43.49 22.36"
        stroke={`url(#${uid}-arc-a)`}
        strokeWidth="6.4"
        strokeLinecap="round"
      />

      {/* Lower-right symmetrical counter-arc (10° -> 140°, r=15) */}
      <path
        d="M46.77 34.60 A15 15 0 0 1 20.51 41.64"
        stroke={`url(#${uid}-arc-b)`}
        strokeWidth="6.4"
        strokeLinecap="round"
      />

      {/* Luminous center nexus node */}
      <circle cx="32" cy="32" r="4.6" fill={`url(#${uid}-core)`} />
    </svg>
  );
};
