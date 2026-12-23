import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface SplashScreenProps {
  isDataReady: boolean;
  onComplete: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SplashScreen: React.FC<SplashScreenProps> = ({
  isDataReady,
  onComplete,
}) => {
  const [minElapsed, setMinElapsed] = useState(false);
  const [visible, setVisible] = useState(true);
  const prefersReduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const minTimer = window.setTimeout(() => {
      setMinElapsed(true);
    }, prefersReduced ? 650 : 1650);

    const maxCapTimer = window.setTimeout(() => {
      setVisible(false);
    }, 4200);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxCapTimer);
    };
  }, [prefersReduced]);

  useEffect(() => {
    if (!minElapsed || !isDataReady) return;
    setVisible(false);
  }, [minElapsed, isDataReady]);

  useEffect(() => {
    if (visible) return;
    const doneTimer = window.setTimeout(() => {
      onCompleteRef.current();
    }, 420);
    return () => window.clearTimeout(doneTimer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="nexa-splash"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: prefersReduced ? 1 : 1.025,
            transition: { duration: 0.4, ease: EASE_OUT_EXPO },
          }}
          className="fixed inset-0 w-screen h-[100dvh] z-50 flex flex-col items-center justify-center select-none overflow-hidden"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, #152238 0%, #0B1220 55%, #070B14 100%)',
          }}
        >
          {/* Ambient fixed-palette halos (independent of app theme) */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{
              opacity: prefersReduced ? 0.22 : [0, 0.28, 0.2],
              scale: prefersReduced ? 1 : [0.72, 1.08, 1],
            }}
            transition={{ duration: 1.5, ease: EASE_OUT_EXPO }}
            className="absolute w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full blur-3xl pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(99,102,241,0.18) 46%, transparent 72%)',
            }}
          />

          {/* Subtle expanding concentric pulse rings */}
          {!prefersReduced && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0.45, scale: 0.55 }}
                animate={{ opacity: 0, scale: 2.15 }}
                transition={{ duration: 1.55, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="absolute w-32 h-32 sm:w-40 sm:h-40 rounded-full border border-sky-400/35 pointer-events-none"
              />
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0.35, scale: 0.6 }}
                animate={{ opacity: 0, scale: 1.85 }}
                transition={{ duration: 1.4, delay: 0.42, ease: EASE_OUT_EXPO }}
                className="absolute w-32 h-32 sm:w-40 sm:h-40 rounded-full border border-teal-300/30 pointer-events-none"
              />
            </>
          )}

          {/* Centered Emblem + Wordmark Stack */}
          <div className="relative flex flex-col items-center justify-center px-6">
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.84 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
              className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center rounded-[32px] sm:rounded-[36px] overflow-hidden shadow-[0_24px_64px_-16px_rgba(14,165,233,0.28)]"
            >
              <svg
                width="100%"
                height="100%"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-label="Logo Nexa"
              >
                <defs>
                  <linearGradient
                    id={`${uid}-sp-bg`}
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
                    id={`${uid}-sp-glow`}
                    cx="0"
                    cy="0"
                    r="1"
                    gradientUnits="userSpaceOnUse"
                    gradientTransform="translate(32 32) rotate(90) scale(24)"
                  >
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                  </radialGradient>

                  <linearGradient
                    id={`${uid}-sp-arc-a`}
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
                    id={`${uid}-sp-arc-b`}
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
                    id={`${uid}-sp-core`}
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

                {/* Plate */}
                <rect
                  x="0"
                  y="0"
                  width="64"
                  height="64"
                  rx="18"
                  fill={`url(#${uid}-sp-bg)`}
                />
                <rect
                  x="0"
                  y="0"
                  width="64"
                  height="64"
                  rx="18"
                  fill={`url(#${uid}-sp-glow)`}
                />
                <rect
                  x="0.75"
                  y="0.75"
                  width="62.5"
                  height="62.5"
                  rx="17.25"
                  stroke="#FFFFFF"
                  strokeOpacity="0.14"
                  strokeWidth="1"
                />

                {/* Inner precision aperture ring */}
                <motion.circle
                  cx="32"
                  cy="32"
                  r="8.8"
                  stroke="#E2E8F0"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                  initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.72 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.6, delay: 0.2, ease: EASE_OUT_EXPO }}
                  style={{ transformOrigin: '32px 32px' }}
                />

                {/* Slow smooth rotation container for the twin orbital arcs */}
                <motion.g
                  initial={prefersReduced ? { rotate: 0 } : { rotate: -38 }}
                  animate={{ rotate: 0 }}
                  transition={{ duration: 1.05, delay: 0.08, ease: EASE_OUT_EXPO }}
                  style={{ transformOrigin: '32px 32px' }}
                >
                  {/* Upper-left abstract arc */}
                  <motion.path
                    d="M17.23 29.40 A15 15 0 0 1 43.49 22.36"
                    stroke={`url(#${uid}-sp-arc-a)`}
                    strokeWidth="6.4"
                    strokeLinecap="round"
                    initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0, opacity: 0.3 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 0.85, delay: 0.14, ease: EASE_OUT_EXPO }}
                  />

                  {/* Lower-right symmetrical counter-arc */}
                  <motion.path
                    d="M46.77 34.60 A15 15 0 0 1 20.51 41.64"
                    stroke={`url(#${uid}-sp-arc-b)`}
                    strokeWidth="6.4"
                    strokeLinecap="round"
                    initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0, opacity: 0.3 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 0.85, delay: 0.24, ease: EASE_OUT_EXPO }}
                  />
                </motion.g>

                {/* Central luminous pearl node */}
                <motion.circle
                  cx="32"
                  cy="32"
                  r="4.6"
                  fill={`url(#${uid}-sp-core)`}
                  initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    type: 'spring',
                    stiffness: 260,
                    damping: 22,
                    delay: 0.42,
                  }}
                  style={{ transformOrigin: '32px 32px' }}
                />
              </svg>

              {/* Single silky diagonal sheen sweep */}
              {!prefersReduced && (
                <motion.div
                  aria-hidden="true"
                  initial={{ x: '-160%' }}
                  animate={{ x: '260%' }}
                  transition={{ duration: 0.88, delay: 0.72, ease: EASE_OUT_EXPO }}
                  className="absolute inset-y-0 w-14 skew-x-[-22deg] pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent)',
                  }}
                />
              )}
            </motion.div>

            {/* Brand Wordmark & Calm Progress Hairline */}
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.44, ease: EASE_OUT_EXPO }}
              className="mt-6 text-center"
            >
              <p className="text-3xl sm:text-[34px] font-bold tracking-[0.14em] text-slate-50 leading-none pl-[0.14em]">
                NEXA
              </p>
              <p className="text-xs sm:text-[13px] font-medium tracking-[0.04em] text-slate-400 mt-2.5">
                Keuangan &amp; Tabungan Bersama
              </p>

              <div className="mt-6 w-28 sm:w-32 h-[2px] rounded-full bg-white/10 mx-auto overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{
                    duration: prefersReduced ? 0.4 : 1.25,
                    delay: 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  style={{
                    transformOrigin: 'left',
                    background: 'linear-gradient(90deg, #38BDF8, #2DD4BF, #6366F1)',
                  }}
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
