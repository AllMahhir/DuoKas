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
  const uid = useId().replace(/:/g, '');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const minTimer = window.setTimeout(() => {
      setMinElapsed(true);
    }, 1300);

    const maxCapTimer = window.setTimeout(() => {
      setVisible(false);
    }, 4000);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxCapTimer);
    };
  }, []);

  useEffect(() => {
    if (!minElapsed || !isDataReady) return;
    setVisible(false);
  }, [minElapsed, isDataReady]);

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
            animate={{ opacity: 0.24, scale: 1.15 }}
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
                    id={`${uid}-sp-pig`}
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
                    id={`${uid}-sp-shade`}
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
                    id={`${uid}-sp-gold`}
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
                  <clipPath id={`${uid}-sp-coin-clip`}>
                    <rect x="18" y="4" width="24" height="19.2" />
                  </clipPath>
                </defs>

                {/* Backing plate */}
                <motion.rect
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 0.11, scale: 1 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 32px' }}
                  x="4"
                  y="4"
                  width="56"
                  height="56"
                  rx="16"
                  fill={`url(#${uid}-sp-pig)`}
                />

                {/* Piggy bank body assembling */}
                <motion.g
                  initial={{ scale: 0.84, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: '32px 36px' }}
                >
                  <path
                    d="M12.5 34.5C7.8 34.2 7 28.5 10.6 27.6C12.9 27 14 29.4 11.8 30.8"
                    stroke={`url(#${uid}-sp-pig)`}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M36 22.5L39.5 15.2C40.1 14 41.8 14.1 42.3 15.3L44.2 21.5"
                    fill={`url(#${uid}-sp-shade)`}
                  />
                  <rect x="19" y="44" width="6.5" height="9" rx="3.25" fill={`url(#${uid}-sp-shade)`} />
                  <rect x="36.5" y="44" width="6.5" height="9" rx="3.25" fill={`url(#${uid}-sp-shade)`} />
                  <rect x="11.5" y="21.5" width="38.5" height="27" rx="13.5" fill={`url(#${uid}-sp-pig)`} />
                  <path
                    d="M32.5 23L36.2 14.5C36.8 13.1 38.7 13.2 39.2 14.6L41.5 22.5"
                    fill={`url(#${uid}-sp-pig)`}
                  />
                  <rect x="44.5" y="29" width="9.5" height="12" rx="4.75" fill={`url(#${uid}-sp-shade)`} />
                  <circle cx="48.5" cy="33.2" r="1.25" fill="#0F1117" fillOpacity="0.45" />
                  <circle cx="48.5" cy="37" r="1.25" fill="#0F1117" fillOpacity="0.45" />
                  <circle cx="41" cy="29.5" r="2.1" fill="#FFFFFF" />
                  <circle cx="41.4" cy="29.3" r="0.95" fill="#0F1117" />
                  <rect x="21.5" y="21.6" width="16" height="3.2" rx="1.6" fill="#0F1117" fillOpacity="0.55" />
                  <path
                    d="M17.5 39.5C19.5 42.5 23.5 44.2 28.5 44.2"
                    stroke="#FFFFFF"
                    strokeOpacity="0.28"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </motion.g>

                {/* Gold coin sliding smoothly down into the piggy-bank slot */}
                <g clipPath={`url(#${uid}-sp-coin-clip)`}>
                  <motion.g
                    initial={{ y: -15, opacity: 0, scale: 0.8 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    transition={{ duration: 0.54, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    style={{ transformOrigin: '29.5px 17.2px' }}
                  >
                    <circle cx="29.5" cy="17.2" r="7.4" fill={`url(#${uid}-sp-gold)`} />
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
                  </motion.g>
                </g>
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
