import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  PiggyBank,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { FeedbackToastPayload, GradientTheme } from '../types';

interface FeedbackToastProps {
  toast: FeedbackToastPayload | null;
  theme: GradientTheme;
}

export const FeedbackToast: React.FC<FeedbackToastProps> = ({ toast, theme }) => {
  const getMeta = (kind: FeedbackToastPayload['kind']) => {
    switch (kind) {
      case 'income':
        return {
          icon: <ArrowDownLeft className="w-4 h-4 text-emerald-500" />,
          iconBg: 'bg-emerald-500/12 border-emerald-500/25',
          amountClass: 'text-emerald-600 dark:text-emerald-400',
        };
      case 'expense':
        return {
          icon: <ArrowUpRight className="w-4 h-4 text-rose-500" />,
          iconBg: 'bg-rose-500/12 border-rose-500/25',
          amountClass: 'text-rose-600 dark:text-rose-400',
        };
      case 'personal_withdraw':
        return {
          icon: <Wallet className="w-4 h-4 text-amber-500" />,
          iconBg: 'bg-amber-500/12 border-amber-500/25',
          amountClass: 'text-amber-600 dark:text-amber-400',
        };
      case 'goal_complete':
        return {
          icon: <Sparkles className="w-4 h-4 text-white" />,
          iconBg: 'border-transparent text-white',
          iconStyle: { background: theme.gradient },
          amountClass: 'text-emerald-600 dark:text-emerald-400',
        };
      case 'shared_deposit':
      case 'personal_deposit':
      default:
        return {
          icon: <PiggyBank className="w-4 h-4" style={{ color: theme.from }} />,
          iconBg: 'bg-[var(--dk-bg-alt)] border-[var(--dk-border)]',
          amountClass: 'text-[var(--dk-text)]',
        };
    }
  };

  return (
    <div
      aria-live="polite"
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 w-full max-w-sm flex justify-center"
    >
      <AnimatePresence mode="wait">
        {toast && (() => {
          const meta = getMeta(toast.kind);
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="dk-surface border border-[var(--dk-border)] shadow-lg rounded-2xl px-3.5 py-2.5 flex items-center gap-3 w-fit max-w-full"
            >
              <span
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${meta.iconBg}`}
                style={meta.iconStyle}
              >
                {meta.icon}
              </span>
              <div className="min-w-0 flex items-baseline gap-2.5">
                <span className="text-xs font-semibold text-[var(--dk-text)] truncate">
                  {toast.title}
                </span>
                <span
                  className={`text-xs font-bold font-mono-num whitespace-nowrap ${meta.amountClass}`}
                >
                  {toast.amountLabel}
                </span>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
};
