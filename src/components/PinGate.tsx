import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Delete, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { GradientTheme, MutationResult } from '../types';
import { SUPABASE_SCHEMA_SQL } from '../utils/schemaSql';
import { DuoKasLogo } from './DuoKasLogo';

interface PinGateProps {
  theme: GradientTheme;
  roomCode?: string;
  roomName?: string;
  hasExistingPin: boolean;
  syncError?: string | null;
  onRetrySync?: () => void;
  onLeaveRoom?: () => void;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onCreatePin: (pin: string) => Promise<MutationResult>;
  onUnlocked: () => void;
}

export const PinGate: React.FC<PinGateProps> = ({
  theme,
  roomCode,
  roomName,
  hasExistingPin,
  syncError,
  onRetrySync,
  onLeaveRoom,
  onVerifyPin,
  onCreatePin,
  onUnlocked,
}) => {
  const [step, setStep] = useState<'enter' | 'create' | 'confirm'>(
    hasExistingPin ? 'enter' : 'create'
  );
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    if (hasExistingPin && step === 'create' && !firstPin) {
      setStep('enter');
      setPin('');
    }
  }, [hasExistingPin, step, firstPin]);

  const handleSubmit = async (candidatePin: string) => {
    if (candidatePin.length < 4 || candidatePin.length > 6) {
      setError('Masukkan 4 hingga 6 digit angka.');
      return;
    }

    if (step === 'create') {
      setFirstPin(candidatePin);
      setPin('');
      setError(null);
      setStep('confirm');
      return;
    }

    if (step === 'confirm') {
      if (candidatePin !== firstPin) {
        setError('Konfirmasi PIN tidak cocok. Silakan ulangi.');
        setPin('');
        return;
      }
      setBusy(true);
      setError(null);
      const res = await onCreatePin(candidatePin);
      setBusy(false);
      if (!res.ok) {
        setError(res.error ?? 'Gagal menyimpan PIN.');
        return;
      }
      onUnlocked();
      return;
    }

    // Enter existing PIN
    setBusy(true);
    setError(null);
    const valid = await onVerifyPin(candidatePin);
    setBusy(false);
    if (!valid) {
      setError('PIN salah. Periksa kembali kode akses berdua.');
      setPin('');
      return;
    }
    onUnlocked();
  };

  const appendDigit = (digit: string) => {
    if (busy) return;
    setError(null);
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
    }
  };

  const removeDigit = () => {
    if (busy) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const latestRef = React.useRef({ pin, busy, appendDigit, removeDigit, handleSubmit });
  latestRef.current = { pin, busy, appendDigit, removeDigit, handleSubmit };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { pin: curPin, busy: isBusy, appendDigit: add, removeDigit: del, handleSubmit: submit } =
        latestRef.current;
      if (isBusy) return;
      if (e.key >= '0' && e.key <= '9') {
        add(e.key);
      } else if (e.key === 'Backspace') {
        del();
      } else if (e.key === 'Enter' && curPin.length >= 4) {
        submit(curPin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const title =
    step === 'enter'
      ? 'Masukkan PIN Bersama'
      : step === 'create'
      ? 'Buat PIN Akses Bersama'
      : 'Konfirmasi PIN Baru';

  const subtitle =
    step === 'enter'
      ? 'Perangkat ini memerlukan kode akses 4–6 digit untuk membuka catatan keuangan berdua.'
      : step === 'create'
      ? 'Atur PIN 4–6 digit yang akan dipakai bersama di semua perangkat Anda berdua.'
      : 'Masukkan ulang PIN 4–6 digit yang baru saja Anda buat.';

  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center p-3 sm:p-4 dk-bg pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-md dk-surface border rounded-3xl px-4 py-5 sm:p-8 shadow-sm"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5 mb-2.5 sm:mb-4">
            <DuoKasLogo size={34} theme={theme} />
            <span className="text-lg sm:text-xl font-extrabold tracking-tight">DuoKas</span>
          </div>

          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center border border-[var(--dk-border)] mb-2 sm:mb-3">
            {step === 'enter' ? (
              <Lock className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--dk-text-muted)]" />
            ) : (
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--dk-text-muted)]" />
            )}
          </div>

          <h1 className="text-base sm:text-xl font-bold tracking-tight text-balance">{title}</h1>
          {roomCode && (
            <p className="text-xs font-semibold text-[var(--dk-text-muted)] mt-1">
              {roomName || 'Room'} · Kode <span className="font-mono-num">{roomCode}</span>
            </p>
          )}
          <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] mt-1 max-w-xs leading-snug sm:leading-relaxed">
            {subtitle}
          </p>

          {/* PIN Dot Indicators */}
          <div className="flex items-center justify-center gap-3 my-3.5 sm:my-5" aria-label={`PIN terisi ${pin.length} digit`}>
            {[0, 1, 2, 3, 4, 5].map((idx) => {
              const filled = idx < pin.length;
              const activeOptional = idx >= 4 && !filled;
              return (
                <motion.div
                  key={idx}
                  animate={{
                    scale: filled ? 1.12 : 1,
                    opacity: activeOptional ? 0.38 : 1,
                  }}
                  transition={{ duration: 0.15 }}
                  className="w-4 h-4 rounded-full border-2 transition-colors"
                  style={{
                    borderColor: filled ? theme.from : 'var(--dk-border)',
                    background: filled ? theme.gradient : 'transparent',
                  }}
                />
              );
            })}
          </div>

          {(error || syncError) && (
            <div
              role="alert"
              className="w-full mb-3 sm:mb-4 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium space-y-2"
            >
              <p>{error || syncError}</p>
              {((error || syncError || '').toLowerCase().includes('permission') ||
                (error || syncError || '').toLowerCase().includes('relation') ||
                (error || syncError || '').toLowerCase().includes('does not exist') ||
                (error || syncError || '').toLowerCase().includes('schema cache') ||
                (error || syncError || '').toLowerCase().includes('could not find')) && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
                        setCopiedSql(true);
                        setTimeout(() => setCopiedSql(false), 2000);
                      } catch {
                        // ignore
                      }
                    }}
                    className="h-8 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'SQL Tersalin' : 'Salin SQL Perbaikan'}</span>
                  </button>
                  {onRetrySync && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        onRetrySync();
                      }}
                      className="h-8 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Muat Ulang</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5 w-full max-w-[276px]">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                disabled={busy}
                className="dk-tactile h-11 sm:h-14 rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-lg font-semibold font-mono-num flex items-center justify-center cursor-pointer"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                if (step === 'confirm') {
                  setStep('create');
                  setFirstPin('');
                  setPin('');
                  setError(null);
                } else {
                  setPin('');
                  setError(null);
                }
              }}
              disabled={busy}
              className="dk-tactile h-11 sm:h-14 rounded-2xl border border-[var(--dk-border)] text-xs font-semibold text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)] flex items-center justify-center cursor-pointer"
            >
              {step === 'confirm' ? 'Ulangi' : 'Reset'}
            </button>

            <button
              type="button"
              onClick={() => appendDigit('0')}
              disabled={busy}
              className="dk-tactile h-11 sm:h-14 rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-lg font-semibold font-mono-num flex items-center justify-center cursor-pointer"
            >
              0
            </button>

            <button
              type="button"
              onClick={removeDigit}
              disabled={busy}
              aria-label="Hapus digit"
              className="dk-tactile h-11 sm:h-14 rounded-2xl border border-[var(--dk-border)] text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)] flex items-center justify-center cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            disabled={busy || pin.length < 4}
            onClick={() => handleSubmit(pin)}
            className="dk-tactile mt-3.5 sm:mt-5 w-full max-w-[276px] h-12 rounded-2xl text-white font-semibold text-sm flex items-center justify-center disabled:opacity-45 cursor-pointer shadow-sm"
            style={{ background: theme.gradient }}
          >
            {busy
              ? 'Memeriksa...'
              : step === 'enter'
              ? 'Buka DuoKas'
              : step === 'create'
              ? 'Lanjut Konfirmasi'
              : 'Simpan & Masuk'}
          </button>

          {onLeaveRoom && (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="mt-3 text-xs font-semibold text-[var(--dk-text-subtle)] hover:text-[var(--dk-text)] underline underline-offset-4 cursor-pointer py-1.5"
            >
              Kembali ke Lobby / Ganti Room
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
