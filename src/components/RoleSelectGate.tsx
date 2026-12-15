import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ArrowLeft, Check, Lock, UserCheck } from 'lucide-react';
import { GradientTheme, MutationResult, UserId, UserProfile } from '../types';
import { DuoKasLogo } from './DuoKasLogo';

interface RoleSelectGateProps {
  theme: GradientTheme;
  roomCode?: string;
  roomName?: string;
  profiles: UserProfile[];
  onLockUser: (userId: UserId) => Promise<MutationResult>;
  onLeaveRoom?: () => void;
}

export const RoleSelectGate: React.FC<RoleSelectGateProps> = ({
  theme,
  roomCode,
  roomName,
  profiles,
  onLockUser,
  onLeaveRoom,
}) => {
  const [selected, setSelected] = useState<UserId | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const user1Name = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2Name = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';

  const selectedName = selected === 'user_1' ? user1Name : user2Name;

  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center p-3 sm:p-4 dk-bg pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-md dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-8 shadow-sm"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5 mb-3">
            <DuoKasLogo size={38} theme={theme} />
            <span className="text-xl font-extrabold tracking-tight">DuoKas</span>
          </div>

          {roomCode && (
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)] mb-4">
              {roomName || 'Room DuoKas'} · Kode{' '}
              <span className="font-mono-num font-bold text-[var(--dk-text)]">{roomCode}</span>
            </p>
          )}

          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white mb-3 shadow-sm"
            style={{ background: theme.gradient }}
          >
            <UserCheck className="w-5 h-5" />
          </div>

          <h1 className="text-xl font-bold tracking-tight text-balance">
            Pilih Identitas Anda
          </h1>
          <p className="text-sm text-[var(--dk-text-subtle)] mt-1.5 leading-relaxed">
            Pilih siapa Anda di perangkat ini untuk room ini. Pilihan bersifat{' '}
            <strong className="text-[var(--dk-text)]">permanen</strong> agar tidak
            terjadi kesalahan pencatatan.
          </p>
        </div>

        <div className="mt-6 space-y-3">
          {(
            [
              {
                id: 'user_1' as UserId,
                name: user1Name,
                subtitle: 'Pengguna Pertama (User 1)',
                color: theme.from,
              },
              {
                id: 'user_2' as UserId,
                name: user2Name,
                subtitle: 'Pengguna Kedua (User 2)',
                color: theme.to,
              },
            ]
          ).map((item) => {
            const isChosen = selected === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelected(item.id);
                  setConfirming(false);
                }}
                className={`dk-tactile w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                  isChosen
                    ? 'border-transparent text-white shadow-md'
                    : 'border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)]'
                }`}
                style={isChosen ? { background: theme.gradient } : undefined}
              >
                <div className="min-w-0">
                  <p className="text-base font-bold truncate">{item.name}</p>
                  <p
                    className={`text-xs mt-0.5 ${
                      isChosen ? 'text-white/80' : 'text-[var(--dk-text-subtle)]'
                    }`}
                  >
                    {item.subtitle}
                  </p>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                    isChosen
                      ? 'bg-white text-slate-900 border-white'
                      : 'border-[var(--dk-border)]'
                  }`}
                >
                  {isChosen && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Setelah dikunci, Anda tidak dapat berpindah ke pengguna lain dari perangkat ini.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium"
          >
            {error}
          </div>
        )}

        {!confirming ? (
          <button
            type="button"
            disabled={!selected || busy}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            className="dk-tactile mt-5 w-full h-12 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer shadow-sm"
            style={{ background: theme.gradient }}
          >
            <Lock className="w-4 h-4" />
            <span>Kunci Sebagai {selected ? selectedName : 'Pengguna'}</span>
          </button>
        ) : (
          <div className="mt-5 space-y-2.5">
            <p className="text-xs font-semibold text-center text-[var(--dk-text)]">
              Yakin mengunci sesi ini sebagai <strong>{selectedName}</strong>?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="dk-tactile h-11 rounded-xl border border-[var(--dk-border)] text-xs font-semibold cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!selected) return;
                  setBusy(true);
                  setError(null);
                  const res = await onLockUser(selected);
                  setBusy(false);
                  if (!res.ok) {
                    setError(res.error ?? 'Gagal mengunci identitas pengguna.');
                  }
                }}
                className="dk-tactile h-11 rounded-xl text-white text-xs font-semibold cursor-pointer shadow-sm disabled:opacity-50"
                style={{ background: theme.gradient }}
              >
                {busy ? 'Menyimpan...' : 'Ya, Kunci Identitas'}
              </button>
            </div>
          </div>
        )}

        {onLeaveRoom && (
          <button
            type="button"
            onClick={onLeaveRoom}
            className="dk-tactile mt-4 w-full h-10 rounded-xl text-xs font-semibold text-[var(--dk-text-subtle)] hover:text-[var(--dk-text)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Lobby Room</span>
          </button>
        )}
      </motion.div>
    </div>
  );
};
