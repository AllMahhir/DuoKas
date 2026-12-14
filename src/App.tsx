import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Copy, DoorOpen, RefreshCw, X } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { PinGate } from './components/PinGate';
import { RoleSelectGate } from './components/RoleSelectGate';
import { RoomLobby } from './components/RoomLobby';
import { SavingsView } from './components/SavingsView';
import { SettingsRecapView } from './components/SettingsRecapView';
import { SplashScreen } from './components/SplashScreen';
import { TopNavHeader } from './components/TopNavHeader';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { useDuoKasStore } from './hooks/useDuoKasStore';
import {
  GRADIENT_THEMES,
  NavSection,
  RoomConfig,
  ThemeId,
  Transaction,
  TransactionType,
  UserId,
} from './types';
import { normalizeRoomCode } from './utils/format';
import { SUPABASE_SCHEMA_SQL } from './utils/schemaSql';

const STORAGE_KEYS = {
  DARK_MODE: 'duokas_dark_mode',
  THEME_ID: 'duokas_theme_id',
  ACTIVE_ROOM_CODE: 'duokas_active_room_code',
  ROOM_USERS_MAP: 'duokas_room_users_v1',
  UNLOCKED_ROOMS_MAP: 'duokas_unlocked_rooms_v1',
};

function readInitialDarkMode(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.DARK_MODE);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // ignore
  }
  return false; // Warm Sand light mode default
}

function readInitialThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME_ID) as ThemeId | null;
    if (saved && GRADIENT_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'oceanic';
}

function readInitialRoomCode(): string | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROOM_CODE);
    const normalized = saved ? normalizeRoomCode(saved) : '';
    return normalized.length >= 4 ? normalized : null;
  } catch {
    return null;
  }
}

function readJsonMap<T extends string>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, T>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function writeJsonMap<T extends string>(key: string, map: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [isDark, setIsDark] = useState<boolean>(readInitialDarkMode);
  const [themeId, setThemeId] = useState<ThemeId>(readInitialThemeId);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(readInitialRoomCode);
  const [roomUsers, setRoomUsers] = useState<Record<string, UserId>>(() =>
    readJsonMap<UserId>(STORAGE_KEYS.ROOM_USERS_MAP)
  );
  const [unlockedRooms, setUnlockedRooms] = useState<Record<string, string>>(() =>
    readJsonMap<string>(STORAGE_KEYS.UNLOCKED_ROOMS_MAP)
  );
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [copiedRecoverySql, setCopiedRecoverySql] = useState(false);

  const store = useDuoKasStore(activeRoomCode);

  const activeTheme = useMemo(
    () => GRADIENT_THEMES.find((t) => t.id === themeId) ?? GRADIENT_THEMES[0],
    [themeId]
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.DARK_MODE, String(isDark));
    } catch {
      // ignore
    }
  }, [isDark]);

  // Sync CSS gradient variables on :root
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--dk-gradient', activeTheme.gradient);
    root.style.setProperty('--dk-accent-from', activeTheme.from);
    root.style.setProperty('--dk-accent-to', activeTheme.to);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME_ID, themeId);
    } catch {
      // ignore
    }
  }, [activeTheme, themeId]);

  const persistActiveRoomCode = useCallback((code: string | null) => {
    setActiveRoomCode(code);
    try {
      if (code) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_ROOM_CODE, code);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_ROOM_CODE);
      }
    } catch {
      // ignore
    }
  }, []);

  const activeUser: UserId | null = useMemo(() => {
    if (!activeRoomCode) return null;
    const locked = roomUsers[activeRoomCode];
    return locked === 'user_1' || locked === 'user_2' ? locked : null;
  }, [activeRoomCode, roomUsers]);

  const handleLockUser = useCallback(
    (uid: UserId) => {
      if (!activeRoomCode || activeUser !== null) return;
      const next = { ...roomUsers, [activeRoomCode]: uid };
      setRoomUsers(next);
      writeJsonMap(STORAGE_KEYS.ROOM_USERS_MAP, next);
    },
    [activeRoomCode, activeUser, roomUsers]
  );

  // Sync unlocked state against current activeRoom.pin_hash
  const isUnlocked = Boolean(
    activeRoomCode &&
      store.activeRoom?.pin_hash &&
      unlockedRooms[activeRoomCode] &&
      unlockedRooms[activeRoomCode] === store.activeRoom.pin_hash
  );

  const handleUnlocked = useCallback(
    async (pinHashOverride?: string) => {
      if (!activeRoomCode) return;
      const hashToStore = pinHashOverride ?? store.activeRoom?.pin_hash;
      if (hashToStore) {
        setUnlockedRooms((prev) => {
          const next = { ...prev, [activeRoomCode]: hashToStore };
          writeJsonMap(STORAGE_KEYS.UNLOCKED_ROOMS_MAP, next);
          return next;
        });
      }
    },
    [activeRoomCode, store.activeRoom?.pin_hash]
  );

  const handleEnterRoom = useCallback(
    (room: RoomConfig) => {
      setUnlockedRooms((prev) => {
        const next = { ...prev, [room.room_code]: room.pin_hash };
        writeJsonMap(STORAGE_KEYS.UNLOCKED_ROOMS_MAP, next);
        return next;
      });
      setActiveSection('dashboard');
      setLeaveConfirmOpen(false);
      persistActiveRoomCode(room.room_code);
    },
    [persistActiveRoomCode]
  );

  const handleLeaveRoom = useCallback(() => {
    if (activeRoomCode) {
      setUnlockedRooms((prev) => {
        const next = { ...prev };
        delete next[activeRoomCode];
        writeJsonMap(STORAGE_KEYS.UNLOCKED_ROOMS_MAP, next);
        return next;
      });
    }
    setLeaveConfirmOpen(false);
    setTxModalOpen(false);
    setEditingTx(null);
    setActiveSection('dashboard');
    persistActiveRoomCode(null);
  }, [activeRoomCode, persistActiveRoomCode]);

  const handleCreateOrUpdatePin = async (pin: string) => {
    const res = await store.setSharedPin(pin);
    if (res.ok) {
      const { hashPin } = await import('./utils/format');
      const nextHash = await hashPin(pin);
      await handleUnlocked(nextHash);
    }
    return res;
  };

  const handleSaveTransaction = async (
    payload: {
      user_id: UserId;
      type: TransactionType;
      category: string;
      amount: number;
      note: string;
      transaction_date: string;
    },
    editingId?: string
  ) => {
    if (editingId) {
      return store.updateTransaction(editingId, payload);
    }
    return store.addTransaction(payload);
  };

  const handleCopyRecoverySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedRecoverySql(true);
      setTimeout(() => setCopiedRecoverySql(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const showRoomLoadError = Boolean(activeRoomCode && !store.loading && !store.activeRoom);

  return (
    <div className="min-h-dvh dk-bg text-[var(--dk-text)] overflow-x-clip">
      {showSplash && (
        <SplashScreen
          theme={activeTheme}
          isDataReady={!store.loading}
          onComplete={handleSplashComplete}
        />
      )}

      {/* 1. Lobby when no room is active */}
      {!store.loading && !activeRoomCode && (
        <RoomLobby
          theme={activeTheme}
          onCreateRoom={store.createRoom}
          onJoinRoom={store.joinRoom}
          onEnterRoom={handleEnterRoom}
        />
      )}

      {/* 2. Recovery screen if activeRoomCode could not be loaded */}
      {showRoomLoadError && (
        <div className="min-h-dvh w-full flex flex-col items-center justify-center p-4 dk-bg pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md dk-surface border border-[var(--dk-border)] rounded-3xl p-6 space-y-4 shadow-sm text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/12 text-red-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold">Room Tidak Dapat Dimuat</h1>
              <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] leading-relaxed">
                {store.syncError ||
                  `Room dengan kode ${activeRoomCode} tidak ditemukan atau belum tersedia di database.`}
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={store.refreshSync}
                className="dk-tactile w-full h-11 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                style={{ background: activeTheme.gradient }}
              >
                <RefreshCw className="w-4 h-4" />
                <span>Muat Ulang Room</span>
              </button>

              {store.syncError && (
                <button
                  type="button"
                  onClick={handleCopyRecoverySql}
                  className="dk-tactile w-full h-11 rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedRecoverySql ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-500" />
                      <span>SQL Multi-Room Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Salin SQL Perbaikan Supabase</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="dk-tactile w-full h-11 rounded-2xl border border-[var(--dk-border)] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                <span>Kembali ke Lobby Room</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. PIN Gate for active room */}
      {!store.loading && activeRoomCode && store.activeRoom && !isUnlocked && (
        <PinGate
          theme={activeTheme}
          roomCode={activeRoomCode}
          roomName={store.activeRoom.room_name}
          hasExistingPin={Boolean(store.activeRoom.pin_hash)}
          syncError={store.syncError}
          onRetrySync={store.refreshSync}
          onLeaveRoom={handleLeaveRoom}
          onVerifyPin={store.verifySharedPin}
          onCreatePin={handleCreateOrUpdatePin}
          onUnlocked={handleUnlocked}
        />
      )}

      {/* 4. Role Select Gate per room */}
      {!store.loading &&
        activeRoomCode &&
        store.activeRoom &&
        isUnlocked &&
        activeUser === null && (
          <RoleSelectGate
            theme={activeTheme}
            roomCode={activeRoomCode}
            roomName={store.activeRoom.room_name}
            profiles={store.profiles}
            onLockUser={handleLockUser}
            onLeaveRoom={handleLeaveRoom}
          />
        )}

      {/* 5. Main Authenticated Room Workspace */}
      {!store.loading &&
        activeRoomCode &&
        store.activeRoom &&
        isUnlocked &&
        activeUser !== null && (
          <>
            <TopNavHeader
              activeSection={activeSection}
              onSelectSection={setActiveSection}
              theme={activeTheme}
              syncStatus={store.syncStatus}
              onRefreshSync={store.refreshSync}
              activeUser={activeUser}
              profiles={store.profiles}
              roomCode={activeRoomCode}
              roomName={store.activeRoom.room_name}
              onRequestLeaveRoom={() => setLeaveConfirmOpen(true)}
            />

            <main className="max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-[max(2.75rem,env(safe-area-inset-bottom))]">
              {/* Real-time error / disconnect alert */}
              <AnimatePresence>
                {store.syncError && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    role="alert"
                    className="mb-5 px-4 py-3 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-between gap-3 text-sm text-red-600 dark:text-red-400"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <p className="text-xs sm:text-sm font-medium">{store.syncError}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={store.refreshSync}
                        className="dk-tactile h-8 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Coba Lagi</span>
                      </button>
                      <button
                        type="button"
                        onClick={store.clearSyncError}
                        aria-label="Tutup pesan error"
                        className="w-8 h-8 rounded-lg hover:bg-red-500/15 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeSection}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeSection === 'dashboard' && (
                    <DashboardView
                      theme={activeTheme}
                      activeUser={activeUser}
                      profiles={store.profiles}
                      transactions={store.transactions}
                      goals={store.goals}
                      contributions={store.contributions}
                      onOpenNewTransaction={() => {
                        setEditingTx(null);
                        setTxModalOpen(true);
                      }}
                      onNavigate={setActiveSection}
                    />
                  )}

                  {activeSection === 'transactions' && (
                    <TransactionsView
                      theme={activeTheme}
                      activeUser={activeUser}
                      profiles={store.profiles}
                      transactions={store.transactions}
                      onOpenNew={() => {
                        setEditingTx(null);
                        setTxModalOpen(true);
                      }}
                      onEdit={(tx) => {
                        setEditingTx(tx);
                        setTxModalOpen(true);
                      }}
                      onDelete={store.deleteTransaction}
                    />
                  )}

                  {activeSection === 'savings' && (
                    <SavingsView
                      theme={activeTheme}
                      activeUser={activeUser}
                      profiles={store.profiles}
                      transactions={store.transactions}
                      goals={store.goals}
                      contributions={store.contributions}
                      onAddGoal={store.addSavingsGoal}
                      onUpdateGoal={store.updateSavingsGoal}
                      onDeleteGoal={store.deleteSavingsGoal}
                      onAddContribution={store.addContribution}
                      onUpdateContribution={store.updateContribution}
                      onDeleteContribution={store.deleteContribution}
                    />
                  )}

                  {activeSection === 'settings' && (
                    <SettingsRecapView
                      theme={activeTheme}
                      themeId={themeId}
                      onSelectTheme={setThemeId}
                      isDark={isDark}
                      onToggleDark={() => setIsDark((prev) => !prev)}
                      roomCode={activeRoomCode}
                      roomName={store.activeRoom.room_name}
                      onUpdateRoomName={store.updateRoomName}
                      onRequestLeaveRoom={() => setLeaveConfirmOpen(true)}
                      activeUser={activeUser}
                      profiles={store.profiles}
                      onUpdateProfileName={store.updateUserProfile}
                      onUpdatePin={handleCreateOrUpdatePin}
                      transactions={store.transactions}
                      goals={store.goals}
                      contributions={store.contributions}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>

            <TransactionModal
              open={txModalOpen}
              onClose={() => {
                setTxModalOpen(false);
                setEditingTx(null);
              }}
              theme={activeTheme}
              activeUser={activeUser}
              profiles={store.profiles}
              editingTransaction={editingTx}
              onSave={handleSaveTransaction}
            />

            {/* Short confirmation modal for leaving / switching Room without deleting data */}
            <AnimatePresence>
              {leaveConfirmOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setLeaveConfirmOpen(false)}
                    className="absolute inset-0 bg-black/55 backdrop-blur-xs"
                  />
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 12 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Konfirmasi Keluar Room"
                    className="relative w-full max-w-sm dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                          style={{ background: activeTheme.gradient }}
                        >
                          <DoorOpen className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="text-base font-bold leading-tight">
                            Keluar atau Ganti Room?
                          </h2>
                          <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5">
                            Kode aktif: <span className="font-mono-num font-bold">{activeRoomCode}</span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLeaveConfirmOpen(false)}
                        aria-label="Batal keluar room"
                        className="w-8 h-8 rounded-lg hover:bg-[var(--dk-surface-hover)] flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs sm:text-sm text-[var(--dk-text-subtle)] leading-relaxed">
                      Data keuangan di Room{' '}
                      <strong className="text-[var(--dk-text)]">
                        {store.activeRoom.room_name}
                      </strong>{' '}
                      tetap tersimpan aman. Anda bisa kembali masuk kapan saja menggunakan Kode Room dan PIN.
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setLeaveConfirmOpen(false)}
                        className="dk-tactile h-11 rounded-2xl border border-[var(--dk-border)] text-xs font-semibold cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleLeaveRoom}
                        className="dk-tactile h-11 rounded-2xl text-white text-xs font-semibold cursor-pointer shadow-sm"
                        style={{ background: activeTheme.gradient }}
                      >
                        Ke Lobby Room
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </>
        )}
    </div>
  );
}
