import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  DoorOpen,
  History,
  KeyRound,
  LogOut,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { CreateRoomWithSessionResult, RoomSessionTicket } from '../hooks/useDuoKasStore';
import { GradientTheme, RoomConfig, SavedRoomLink } from '../types';
import { formatNumberInput, normalizeRoomCode, parseNumberInput } from '../utils/format';
import { DuoKasLogo } from './DuoKasLogo';

interface RoomLobbyProps {
  theme: GradientTheme;
  userEmail?: string | null;
  savedRooms?: SavedRoomLink[];
  onOpenSavedRoom?: (roomCode: string) => Promise<CreateRoomWithSessionResult>;
  onSignOutGoogle?: () => Promise<void>;
  onCreateRoom: (input: {
    room_name: string;
    user_1_name: string;
    user_2_name: string;
    pin: string;
    initial_goal_title?: string;
    initial_goal_target?: number;
  }) => Promise<CreateRoomWithSessionResult>;
  onJoinRoom: (input: { room_code: string; pin: string }) => Promise<CreateRoomWithSessionResult>;
  onEnterRoom: (ticket: RoomSessionTicket) => Promise<void> | void;
}

export const RoomLobby: React.FC<RoomLobbyProps> = ({
  theme,
  userEmail,
  savedRooms = [],
  onOpenSavedRoom,
  onSignOutGoogle,
  onCreateRoom,
  onJoinRoom,
  onEnterRoom,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>('create');

  // Create form state
  const [roomName, setRoomName] = useState('');
  const [user1Name, setUser1Name] = useState('');
  const [user2Name, setUser2Name] = useState('');
  const [createPin, setCreatePin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTargetInput, setGoalTargetInput] = useState('');

  // Created room confirmation state (shows generated code + Copy before entering)
  const [createdSession, setCreatedSession] = useState<RoomSessionTicket | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Join form state
  const [joinCode, setJoinCode] = useState('');
  const [joinPin, setJoinPin] = useState('');

  // Shared status
  const [busy, setBusy] = useState(false);
  const [openingSavedCode, setOpeningSavedCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const createdRoom: RoomConfig | null = createdSession?.room ?? null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!user1Name.trim() || !user2Name.trim()) {
      setError('Isi nama Pengguna 1 dan Pengguna 2 terlebih dahulu.');
      return;
    }
    if (!/^\d{4,6}$/.test(createPin.trim())) {
      setError('PIN akses harus 4 hingga 6 digit angka.');
      return;
    }
    if (createPin.trim() !== confirmPin.trim()) {
      setError('Konfirmasi PIN tidak cocok.');
      return;
    }

    const parsedTarget = parseNumberInput(goalTargetInput);

    setBusy(true);
    const res = await onCreateRoom({
      room_name: roomName.trim() || 'Kas Berdua',
      user_1_name: user1Name.trim(),
      user_2_name: user2Name.trim(),
      pin: createPin.trim(),
      initial_goal_title: goalTitle.trim() || 'Tabungan Bersama',
      initial_goal_target: parsedTarget > 0 ? parsedTarget : undefined,
    });
    setBusy(false);

    if (!res.ok || !res.room || !res.sessionToken) {
      setError(res.error ?? 'Gagal membuat Room baru.');
      return;
    }

    setCreatedSession({
      room: res.room,
      sessionToken: res.sessionToken,
      initialRole: res.initialRole ?? null,
    });
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = normalizeRoomCode(joinCode);
    if (normalized.length !== 6) {
      setError('Masukkan Kode Room 6 karakter (contoh: DK8492).');
      return;
    }
    if (!/^\d{4,6}$/.test(joinPin.trim())) {
      setError('Masukkan PIN Room 4 hingga 6 digit angka.');
      return;
    }

    setBusy(true);
    const res = await onJoinRoom({
      room_code: normalized,
      pin: joinPin.trim(),
    });
    setBusy(false);

    if (!res.ok || !res.room || !res.sessionToken) {
      setError(res.error ?? 'Gagal masuk ke Room.');
      return;
    }

    await onEnterRoom({
      room: res.room,
      sessionToken: res.sessionToken,
      initialRole: res.initialRole ?? null,
    });
  };

  const handleSavedRoomClick = async (roomCode: string) => {
    if (!onOpenSavedRoom || busy || openingSavedCode) return;
    setError(null);
    setOpeningSavedCode(roomCode);
    const res = await onOpenSavedRoom(roomCode);
    setOpeningSavedCode(null);

    if (res.ok && res.room && res.sessionToken) {
      await onEnterRoom({
        room: res.room,
        sessionToken: res.sessionToken,
        initialRole: res.initialRole ?? null,
      });
      return;
    }

    if (res.needsPin) {
      setMode('join');
      setJoinCode(roomCode);
      setJoinPin('');
      setError(res.error ?? 'Masukkan PIN Room untuk masuk kembali.');
      return;
    }

    setError(res.error ?? 'Gagal membuka Room tersimpan.');
  };

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (createdRoom) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center p-3 sm:p-4 dk-bg pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="my-auto w-full max-w-md dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-8 shadow-sm text-center"
        >
          <div className="flex items-center justify-center gap-2.5 mb-4">
            <DuoKasLogo size={38} theme={theme} />
            <span className="text-xl font-extrabold tracking-tight">DuoKas</span>
          </div>

          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-white mb-3 shadow-sm"
            style={{ background: theme.gradient }}
          >
            <Sparkles className="w-5 h-5" />
          </div>

          <h1 className="text-xl font-bold tracking-tight">Room Berhasil Dibuat!</h1>
          <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] mt-1.5 leading-relaxed">
            Bagikan <strong>Kode Room</strong> &amp; PIN ini ke pasangan Anda agar catatan dan tabungan tersinkron otomatis.
          </p>

          <div className="mt-5 p-4 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] space-y-2">
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)]">
              {createdRoom.room_name}
            </p>
            <p className="text-3xl font-extrabold font-mono-num tracking-[0.2em] select-all">
              {createdRoom.room_code}
            </p>
            <p className="text-xs text-[var(--dk-text-subtle)]">
              {createdRoom.user_1_name} &amp; {createdRoom.user_2_name}
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleCopyRoomCode(createdRoom.room_code)}
            className="dk-tactile mt-3.5 w-full h-11 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedCode ? (
              <>
                <Check className="w-4 h-4 text-emerald-500" />
                <span>Kode Room Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Salin Kode Room ({createdRoom.room_code})</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => createdSession && onEnterRoom(createdSession)}
            className="dk-tactile mt-3 w-full h-12 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            style={{ background: theme.gradient }}
          >
            <span>Masuk &amp; Pilih Identitas</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center p-3 sm:p-4 dk-bg pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="my-auto w-full max-w-lg dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-7 shadow-sm"
      >
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-5">
          <div className="flex items-center gap-2.5 mb-2">
            <DuoKasLogo size={40} theme={theme} />
            <span className="text-2xl font-extrabold tracking-tight">DuoKas</span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] max-w-sm leading-relaxed">
            Lobby Multi-Room — buat room baru untuk mulai dari awal, atau gabung menggunakan Kode Room &amp; PIN yang sudah ada.
          </p>
        </div>

        {/* Saved rooms quick list (non-PII bookmarks from /users/{uid}/room_links) */}
        {savedRooms.length > 0 && onOpenSavedRoom && (
          <div className="mb-5 p-3 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--dk-text-subtle)]">
              <History className="w-3.5 h-3.5" />
              <span>Room yang Pernah Anda Ikuti</span>
            </div>
            <div className="space-y-1.5">
              {savedRooms.slice(0, 3).map((item) => (
                <button
                  key={item.room_code}
                  type="button"
                  disabled={Boolean(openingSavedCode)}
                  onClick={() => handleSavedRoomClick(item.room_code)}
                  className="dk-tactile w-full px-3 py-2.5 rounded-xl border border-[var(--dk-border)] dk-surface hover:bg-[var(--dk-surface-hover)] flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{item.room_name}</p>
                    <p className="text-[11px] font-mono-num text-[var(--dk-text-subtle)]">
                      Kode: {item.room_code}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold shrink-0" style={{ color: theme.from }}>
                    {openingSavedCode === item.room_code ? 'Membuka...' : 'Buka'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mode Switcher: Buat Room Baru vs Gabung / Buka Room */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`dk-tactile h-11 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'create'
                ? 'text-white shadow-sm'
                : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
            }`}
            style={mode === 'create' ? { background: theme.gradient } : undefined}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Buat Room Baru</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError(null);
            }}
            className={`dk-tactile h-11 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'join'
                ? 'text-white shadow-sm'
                : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
            }`}
            style={mode === 'join' ? { background: theme.gradient } : undefined}
          >
            <DoorOpen className="w-4 h-4 shrink-0" />
            <span>Gabung / Buka Room</span>
          </button>
        </div>

        {mode === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                Nama Room / Label (Opsional)
              </label>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Contoh: Kas Rumah Tangga"
                maxLength={50}
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  Nama Pengguna 1
                </label>
                <input
                  type="text"
                  value={user1Name}
                  onChange={(e) => setUser1Name(e.target.value)}
                  placeholder="Contoh: Rina"
                  maxLength={40}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  Nama Pengguna 2
                </label>
                <input
                  type="text"
                  value={user2Name}
                  onChange={(e) => setUser2Name(e.target.value)}
                  placeholder="Contoh: Budi"
                  maxLength={40}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  PIN Room (4–6 angka)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={createPin}
                  onChange={(e) => setCreatePin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  Konfirmasi PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <div className="pt-1 border-t border-[var(--dk-border)] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  Target Tabungan Awal (Opsional)
                </label>
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Contoh: Dana Darurat"
                  maxLength={60}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                  Nominal Target (Opsional)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--dk-text-subtle)]">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={goalTargetInput}
                    onChange={(e) => setGoalTargetInput(formatNumberInput(e.target.value))}
                    placeholder="10.000.000"
                    className="w-full h-11 pl-9 pr-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium"
              >
                <p>{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="dk-tactile w-full h-12 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
              style={{ background: theme.gradient }}
            >
              <Users className="w-4 h-4" />
              <span>{busy ? 'Membuat Room...' : 'Buat Room & Dapatkan Kode'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                Kode Room (6 Karakter)
              </label>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                placeholder="DK8492"
                maxLength={6}
                autoCapitalize="characters"
                className="w-full h-12 px-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-lg font-extrabold font-mono-num tracking-[0.2em] uppercase text-center focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1">
                PIN Akses Room (4–6 angka)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--dk-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-12 pl-10 pr-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-base font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <p className="text-xs text-[var(--dk-text-subtle)] leading-relaxed">
              Masukkan Kode Room dan PIN untuk membuka kembali catatan keuangan &amp; tabungan room Anda sebelumnya.
            </p>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium"
              >
                <p>{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="dk-tactile w-full h-12 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
              style={{ background: theme.gradient }}
            >
              <DoorOpen className="w-4 h-4" />
              <span>{busy ? 'Memeriksa Room...' : 'Masuk ke Room'}</span>
            </button>
          </form>
        )}

        {/* Signed-in Google Account Footer */}
        {(userEmail || onSignOutGoogle) && (
          <div className="mt-5 pt-4 border-t border-[var(--dk-border)] flex items-center justify-between gap-2 text-xs text-[var(--dk-text-subtle)]">
            <span className="truncate">
              Akun: <strong className="text-[var(--dk-text)]">{userEmail || 'Google'}</strong>
            </span>
            {onSignOutGoogle && (
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="dk-tactile h-8 px-2.5 rounded-lg border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <LogOut className="w-3 h-3" />
                <span>Ganti Akun</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
