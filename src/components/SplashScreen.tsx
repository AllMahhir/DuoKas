import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { GradientTheme } from '../types';

interface SplashScreenProps {
  theme: GradientTheme;
  isDataReady: boolean;
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  theme,
  isDataReady,
  onComplete,
}) => {
  const [minElapsed, setMinElapsed] = useState(false);
  const [visible, setVisible] = useState(true);
  const gradId = useId().replace(/:/g, '');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Enforce deterministic minimum splash duration regardless of parent re-renders
  useEffect(() => {
    const minTimer = window.setTimeout(() => {
      setMinElapsed(true);
    }, 1280);

    // Safety cap in case network/DB hangs longer than 4s
    const maxCapTimer = window.setTimeout(() => {
      setVisible(false);
    }, 4000);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxCapTimer);
    };
  }, []);

  // Fade out only once BOTH minimum splash animation & initial data check finish
  useEffect(() => {
    if (!minElapsed || !isDataReady) return;
    setVisible(false);
  }, [minElapsed, isDataReady]);

  // Trigger onComplete cleanly after exit transition finishes
  useEffect(() => {
    if (visible) return;
    const doneTimer = window.setTimeout(() => {
      onCompleteRef.current();
    }, 320);
    return () => window.clearTimeout(doneTimer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="duokas-splash"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] },
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center dk-bg select-none overflow-hidden px-6"
        >
          {/* Ambient radial glow + expanding geometric pulse ring */}
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 0.22, scale: 1.15 }}
            transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-72 h-72 sm:w-80 sm:h-80 rounded-full blur-3xl pointer-events-none"
            style={{ background: theme.gradient }}
          />
          <motion.div
            initial={{ opacity: 0.4, scale: 0.6 }}
            animate={{ opacity: 0, scale: 1.7 }}
            transition={{ duration: 1.1, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-36 h-36 sm:w-44 sm:h-44 rounded-[32px] border-2 pointer-events-none"
            style={{ borderColor: theme.to }}
          />

          <div className="relative flex flex-col items-center">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center overflow-hidden rounded-[28px] sm:rounded-[32px] border border-[var(--dk-border)] dk-surface shadow-xl"
            >
              <svg
                width="74"
                height="74"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="sm:w-[84px] sm:h-[84px]"
              >
                <defs>
                  <linearGradient
                    id={`${gradId}-sp-left`}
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
                    id={`${gradId}-sp-right`}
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
                    id={`${gradId}-sp-coin`}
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

                {/* Backing plate */}
                <motion.rect
                  initial={{ opacity: 0, scale: 0.82 }}
                  animate={{ opacity: 0.12, scale: 1 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 32px' }}
                  x="4"
                  y="4"
                  width="56"
                  height="56"
                  rx="16"
                  fill={`url(#${gradId}-sp-left)`}
                />

                {/* Left interlocking vessel */}
                <motion.rect
                  initial={{ x: -16, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  x="10.5"
                  y="20.5"
                  width="27.5"
                  height="27.5"
                  rx="9.5"
                  fill={`url(#${gradId}-sp-left)`}
                  fillOpacity="0.15"
                  stroke={`url(#${gradId}-sp-left)`}
                  strokeWidth="4.2"
                />

                {/* Right interlocking vessel */}
                <motion.rect
                  initial={{ x: 16, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                  x="26"
                  y="20.5"
                  width="27.5"
                  height="27.5"
                  rx="9.5"
                  fill={`url(#${gradId}-sp-right)`}
                  fillOpacity="0.15"
                  stroke={`url(#${gradId}-sp-right)`}
                  strokeWidth="4.2"
                />

                {/* Top piggy-bank coin slot */}
                <motion.rect
                  initial={{ y: -10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.38, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  x="22"
                  y="11"
                  width="20"
                  height="4"
                  rx="2"
                  fill={`url(#${gradId}-sp-coin)`}
                />

                {/* Central faceted diamond coin */}
                <motion.g
                  initial={{ scale: 0.25, y: -10, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ duration: 0.44, delay: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 34.25px' }}
                >
                  <polygon
                    points="32,25 39,34.25 32,43.5 25,34.25"
                    fill={`url(#${gradId}-sp-coin)`}
                  />
                  <polygon
                    points="32,28.4 35.8,34.25 32,40.1 28.2,34.25"
                    fill="#FFFFFF"
                    fillOpacity="0.34"
                  />
                </motion.g>
              </svg>

              {/* Diagonal theme shimmer sweep */}
              <motion.div
                initial={{ x: '-140%' }}
                animate={{ x: '240%' }}
                transition={{ duration: 0.72, delay: 0.48, ease: [0.16, 1, 0.3, 1] }}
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
              transition={{ duration: 0.42, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 sm:mt-5 text-center"
            >
              <p className="text-xl sm:text-2xl font-extrabold tracking-tight">DuoKas</p>
              <p className="text-xs text-[var(--dk-text-subtle)] mt-1">
                Keuangan &amp; Tabungan Bersama
              </p>

              <div className="mt-4 w-32 h-1 rounded-full bg-[var(--dk-border)] mx-auto overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.05, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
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
