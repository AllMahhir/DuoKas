import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export type ParticleBurstVariant =
  | 'income'
  | 'expense'
  | 'deposit'
  | 'withdraw'
  | 'goal_complete';

interface ParticleBurstProps {
  triggerKey: number | null;
  variant: ParticleBurstVariant;
  accentFrom?: string;
  accentTo?: string;
  className?: string;
}

interface Vector {
  x: number;
  y: number;
  rotate: number;
  size: number;
  round?: boolean;
  delay?: number;
}

const UPWARD_SPARKS: Vector[] = [
  { x: -62, y: -44, rotate: 25, size: 6, round: true, delay: 0 },
  { x: -34, y: -64, rotate: 60, size: 5, round: true, delay: 0.03 },
  { x: -8, y: -74, rotate: 15, size: 7, round: false, delay: 0.01 },
  { x: 18, y: -68, rotate: 48, size: 5, round: true, delay: 0.04 },
  { x: 46, y: -56, rotate: 95, size: 6, round: false, delay: 0.02 },
  { x: 68, y: -36, rotate: 35, size: 5, round: true, delay: 0.05 },
  { x: -24, y: -38, rotate: 80, size: 4, round: true, delay: 0.06 },
  { x: 30, y: -34, rotate: 120, size: 4, round: true, delay: 0.05 },
];

const DOWNWARD_RIPPLES: Vector[] = [
  { x: -58, y: 26, rotate: -20, size: 5, round: true, delay: 0 },
  { x: -32, y: 44, rotate: 35, size: 6, round: true, delay: 0.03 },
  { x: -8, y: 52, rotate: -15, size: 5, round: true, delay: 0.02 },
  { x: 18, y: 48, rotate: 42, size: 6, round: true, delay: 0.04 },
  { x: 44, y: 36, rotate: -30, size: 5, round: true, delay: 0.01 },
  { x: 64, y: 22, rotate: 25, size: 4, round: true, delay: 0.05 },
  { x: -20, y: 20, rotate: 10, size: 4, round: true, delay: 0.06 },
  { x: 24, y: 22, rotate: -18, size: 4, round: true, delay: 0.05 },
];

const CELEBRATION_VECTORS: Vector[] = [
  { x: -112, y: -68, rotate: 45, size: 9, delay: 0 },
  { x: -78, y: -102, rotate: 120, size: 7, round: true, delay: 0.02 },
  { x: -26, y: -118, rotate: 20, size: 10, delay: 0.01 },
  { x: 24, y: -114, rotate: 75, size: 8, round: true, delay: 0.03 },
  { x: 84, y: -92, rotate: 140, size: 9, delay: 0.01 },
  { x: 118, y: -48, rotate: 50, size: 7, round: true, delay: 0.04 },
  { x: -122, y: 12, rotate: 95, size: 8, delay: 0.02 },
  { x: 124, y: 18, rotate: 160, size: 9, delay: 0.03 },
  { x: -86, y: 72, rotate: 30, size: 7, round: true, delay: 0.04 },
  { x: 86, y: 68, rotate: 110, size: 8, delay: 0.02 },
  { x: -32, y: 92, rotate: 65, size: 6, round: true, delay: 0.05 },
  { x: 38, y: 88, rotate: 15, size: 7, delay: 0.04 },
];

export const ParticleBurst: React.FC<ParticleBurstProps> = ({
  triggerKey,
  variant,
  accentFrom = '#1D4ED8',
  accentTo = '#06B6D4',
  className = '',
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced || !triggerKey) return null;

  const isCelebration = variant === 'goal_complete';
  const isDown = variant === 'expense' || variant === 'withdraw';
  const vectors = isCelebration
    ? CELEBRATION_VECTORS
    : isDown
    ? DOWNWARD_RIPPLES
    : UPWARD_SPARKS;

  const getColors = (idx: number): string => {
    switch (variant) {
      case 'income':
        return idx % 3 === 0 ? '#10B981' : idx % 3 === 1 ? '#34D399' : '#6EE7B7';
      case 'expense':
        return idx % 3 === 0 ? '#F43F5E' : idx % 3 === 1 ? '#FB7185' : '#FDA4AF';
      case 'withdraw':
        return idx % 3 === 0 ? '#F59E0B' : idx % 3 === 1 ? '#FBBF24' : '#FCD34D';
      case 'deposit':
      case 'goal_complete':
      default:
        return idx % 2 === 0 ? accentFrom : accentTo;
    }
  };

  return (
    <AnimatePresence>
      <div
        key={triggerKey}
        aria-hidden="true"
        className={`pointer-events-none absolute flex items-center justify-center z-20 ${className}`}
      >
        {vectors.map((vec, idx) => (
          <motion.span
            key={idx}
            initial={{ x: 0, y: 0, scale: 0.35, opacity: 0.95, rotate: 0 }}
            animate={{
              x: vec.x,
              y: vec.y,
              scale: isCelebration ? [0.55, 1.15, 0] : [0.5, 1, 0],
              opacity: [0.95, 0.85, 0],
              rotate: vec.rotate,
            }}
            transition={{
              duration: isCelebration ? 1.12 : 0.86,
              delay: vec.delay ?? 0,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`absolute ${vec.round ? 'rounded-full' : 'rounded-[3px]'}`}
            style={{
              width: vec.size,
              height: vec.size,
              backgroundColor: getColors(idx),
            }}
          />
        ))}
      </div>
    </AnimatePresence>
  );
};
