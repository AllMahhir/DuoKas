import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { GradientTheme } from '../types';

interface SplashScreenProps {
  theme: GradientTheme;
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ theme, onComplete }) => {
  const [visible, setVisible] = useState(true);
  const gradId = useId().replace(/:/g, '');

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setVisible(false);
    }, 1250);
    const doneTimer = setTimeout(() => {
      onComplete();
    }, 1560);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="duokas-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] } }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center dk-bg select-none overflow-hidden"
        >
          {/* Ambient radial glow + expanding geometric pulse ring */}
          <motion.div
            initial={{ opacity: 0, scale: 0.65 }}
            animate={{ opacity: 0.24, scale: 1.15 }}
            transition={{ duration: 1.0, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-80 h-80 rounded-full blur-3xl pointer-events-none"
            style={{ background: theme.gradient }}
          />
          <motion.div
            initial={{ opacity: 0.45, scale: 0.55 }}
            animate={{ opacity: 0, scale: 1.75 }}
            transition={{ duration: 1.15, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-44 h-44 rounded-[36px] border-2 pointer-events-none"
            style={{ borderColor: theme.to }}
          />

          <div className="relative flex flex-col items-center">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-28 h-28 flex items-center justify-center overflow-hidden rounded-[32px] border border-[var(--dk-border)] dk-surface shadow-xl"
            >
              <svg
                width="84"
                height="84"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={`${gradId}-sp-1`} x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor={theme.from} />
                    <stop offset="100%" stopColor={theme.to} />
                  </linearGradient>
                  <linearGradient id={`${gradId}-sp-2`} x1="58" y1="12" x2="10" y2="54" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor={theme.to} />
                    <stop offset="100%" stopColor={theme.from} stopOpacity="0.82" />
                  </linearGradient>
                </defs>

                {/* Backing plate fade-in */}
                <motion.rect
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 0.12, scale: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 32px' }}
                  x="4"
                  y="4"
                  width="56"
                  height="56"
                  rx="16"
                  fill={`url(#${gradId}-sp-1)`}
                />

                {/* Left vessel sliding smoothly from left */}
                <motion.path
                  initial={{ x: -18, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                  d="M11 26C11 20.4772 15.4772 16 21 16H31.5C34.5376 16 37 18.4624 37 21.5V39.5C37 44.1944 33.1944 48 28.5 48H19C14.5817 48 11 44.4183 11 40V26Z"
                  fill={`url(#${gradId}-sp-1)`}
                  fillOpacity="0.14"
                  stroke={`url(#${gradId}-sp-1)`}
                  strokeWidth="3.8"
                  strokeLinejoin="round"
                />

                {/* Right vessel sliding smoothly from right */}
                <motion.path
                  initial={{ x: 18, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.52, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                  d="M53 38C53 43.5228 48.5228 48 43 48H32.5C29.4624 48 27 45.5376 27 42.5V24.5C27 19.8056 30.8056 16 35.5 16H45C49.4183 16 53 19.5817 53 24V38Z"
                  fill={`url(#${gradId}-sp-2)`}
                  fillOpacity="0.14"
                  stroke={`url(#${gradId}-sp-2)`}
                  strokeWidth="3.8"
                  strokeLinejoin="round"
                />

                {/* Geometric ear accent */}
                <motion.path
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.25 }}
                  d="M17.5 16L20.5 11.8C21.1 11 22.3 11.2 22.6 12.2L23.5 16"
                  stroke={`url(#${gradId}-sp-1)`}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Coin slot dropping from top */}
                <motion.rect
                  initial={{ y: -12, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.42, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  x="23"
                  y="9.5"
                  width="18"
                  height="3.6"
                  rx="1.8"
                  fill={`url(#${gradId}-sp-1)`}
                />

                {/* Central faceted coin diamond snapping into lock */}
                <motion.g
                  initial={{ scale: 0.2, y: -12, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ duration: 0.46, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 32px' }}
                >
                  <polygon
                    points="32,22.5 39.5,32 32,41.5 24.5,32"
                    fill={`url(#${gradId}-sp-1)`}
                  />
                  <polygon
                    points="32,26 36.2,32 32,38 27.8,32"
                    fill="#FFFFFF"
                    fillOpacity="0.32"
                  />
                </motion.g>
              </svg>

              {/* Diagonal theme shimmer sweep */}
              <motion.div
                initial={{ x: '-140%' }}
                animate={{ x: '240%' }}
                transition={{ duration: 0.72, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-y-0 w-12 skew-x-[-22deg] pointer-events-none"
                style={{
                  background:
                    'linear-gradient(90deg, transparent, rgba(255,255,255,0.65), transparent)',
                }}
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 text-center"
            >
              <p className="text-2xl font-extrabold tracking-tight">DuoKas</p>
              <p className="text-xs text-[var(--dk-text-subtle)] mt-1">
                Keuangan &amp; Tabungan Bersama
              </p>

              {/* Sleek loading progress bar */}
              <div className="mt-4 w-32 h-1 rounded-full bg-[var(--dk-border)] mx-auto overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.05, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left', background: theme.gradient }}
                  className="h-full w-full rounded-full"
                />
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
