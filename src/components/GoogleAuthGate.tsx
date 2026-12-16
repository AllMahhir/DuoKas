import React, { useState } from 'react';
import { motion } from 'motion/react';
import { LogIn, ShieldCheck } from 'lucide-react';
import { GradientTheme, MutationResult } from '../types';
import { DuoKasLogo } from './DuoKasLogo';

interface GoogleAuthGateProps {
  theme: GradientTheme;
  onSignIn: () => Promise<MutationResult>;
  errorMessage?: string | null;
}

export const GoogleAuthGate: React.FC<GoogleAuthGateProps> = ({
  theme,
  onSignIn,
  errorMessage,
}) => {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = localError || errorMessage;

  const handleClick = async () => {
    setBusy(true);
    setLocalError(null);
    const res = await onSignIn();
    setBusy(false);
    if (!res.ok) {
      setLocalError(res.error ?? 'Gagal masuk dengan akun Google.');
    }
  };

  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center p-3 sm:p-4 dk-bg pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-md dk-surface border border-[var(--dk-border)] rounded-3xl p-6 sm:p-8 shadow-sm text-center"
      >
        <div className="flex items-center justify-center gap-2.5 mb-4">
          <DuoKasLogo size={42} theme={theme} />
          <span className="text-2xl font-extrabold tracking-tight">DuoKas</span>
        </div>

        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white mb-4 shadow-sm"
          style={{ background: theme.gradient }}
        >
          <ShieldCheck className="w-5 h-5" />
        </div>

        <h1 className="text-xl font-bold tracking-tight">
          Masuk untuk Sinkronisasi Cloud
        </h1>
        <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] mt-2 leading-relaxed">
          Gunakan akun Google Anda untuk mengakses Room DuoKas, mencatat pemasukan &amp; pengeluaran, serta menyinkronkan tabungan bersama secara real-time.
        </p>

        {displayError && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium text-left"
          >
            {displayError}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleClick}
          className="dk-tactile mt-6 w-full h-12 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-50"
          style={{ background: theme.gradient }}
        >
          <LogIn className="w-4 h-4" />
          <span>{busy ? 'Membuka Login Google...' : 'Masuk dengan Google'}</span>
        </button>

        <p className="mt-4 text-[11px] text-[var(--dk-text-subtle)] leading-relaxed">
          Setelah masuk, Anda bisa membuat Room baru atau bergabung ke Room pasangan dengan Kode Room &amp; PIN.
        </p>
      </motion.div>
    </div>
  );
};
