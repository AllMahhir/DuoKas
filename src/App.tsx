import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, DoorOpen, RefreshCw, X } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { FeedbackToast } from './components/FeedbackToast';
import { GoogleAuthGate } from './components/GoogleAuthGate';
import { RoleSelectGate } from './components/RoleSelectGate';
import { RoomLobby } from './components/RoomLobby';
import { SavingsView } from './components/SavingsView';
import { SettingsRecapView } from './components/SettingsRecapView';
import { SplashScreen } from './components/SplashScreen';
import { TopNavHeader } from './components/TopNavHeader';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { RoomSessionTicket, useDuoKasStore } from './hooks/useDuoKasStore';
import {
  FeedbackToastKind,
  FeedbackToastPayload,
  GRADIENT_THEMES,
  NavSection,
  ThemeId,
  Transaction,
  TransactionType,
  UserId,
  WalletBurstEffect,
} from './types';
import { formatRupiah } from './utils/format';

// Only non-sensitive UI visual preferences are persisted in localStorage.
// Authentication sessions, room access, and PIN checks are strictly server-verified in memory.
const UI_PREF_KEYS = {
  DARK_MODE: 'duokas_dark_mode',
  THEME_ID: 'duokas_theme_id',
};

function readInitialDarkMode(): boolean {
  try {
    const saved = localStorage.getItem(UI_PREF_KEYS.DARK_MODE);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // ignore
  }
  return false; // Warm Sand light mode default
}

function readInitialThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(UI_PREF_KEYS.THEME_ID) as ThemeId | null;
    if (saved && GRADIENT_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'oceanic';
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [isDark, setIsDark] = useState<boolean>(readInitialDarkMode);
  const [themeId, setThemeId] = useState<ThemeId>(readInitialThemeId);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [walletBurst, setWalletBurst] = useState<WalletBurstEffect | null>(null);
  const [toast, setToast] = useState<FeedbackToastPayload | null>(null);

  const store = useDuoKasStore();

  useEffect(() => {
    if (!walletBurst) return;
    const timer = setTimeout(() => {
      setWalletBurst(null);
    }, 2000);
    return () => clearTimeout(timer);
  }, [walletBurst]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  const showFeedbackToast = useCallback(
    (kind: FeedbackToastKind, title: string, amountLabel: string) => {
      setToast({ id: Date.now(), kind, title, amountLabel });
    },
    []
  );

  const activeTheme = useMemo(
    () => GRADIENT_THEMES.find((t) => t.id === themeId) ?? GRADIENT_THEMES[0],
    [themeId]
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(UI_PREF_KEYS.DARK_MODE, String(isDark));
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
      localStorage.setItem(UI_PREF_KEYS.THEME_ID, themeId);
    } catch {
      // ignore
    }
  }, [activeTheme, themeId]);

  const handleEnterRoom = useCallback(
    async (ticket: RoomSessionTicket) => {
      setActiveSection('dashboard');
      setLeaveConfirmOpen(false);
      await store.activateSession(ticket);
    },
    [store]
  );

  const handleLeaveRoom = useCallback(async () => {
    setLeaveConfirmOpen(false);
    setTxModalOpen(false);
    setEditingTx(null);
    setActiveSection('dashboard');
    await store.logout();
  }, [store]);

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

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const activeRoom = store.activeRoom;
  const activeUser = store.memberRole;

  return (
    <div className="min-h-dvh dk-bg text-[var(--dk-text)] overflow-x-clip">
      {showSplash && (
        <SplashScreen
          theme={activeTheme}
          isDataReady={!store.loading}
          onComplete={handleSplashComplete}
        />
      )}

      {/* 0.5 Loading active room session if splash finished first */}
      {!showSplash && store.loading && (
        <div className="min-h-dvh w-full flex flex-col items-center justify-center p-6 dk-bg">
          <div
            className="w-10 h-10 rounded-2xl animate-pulse mb-3 shadow-sm"
            style={{ background: activeTheme.gradient }}
          />
          <p className="text-xs font-semibold text-[var(--dk-text-subtle)]">
            Memulihkan sesi Room Anda...
          </p>
        </div>
      )}

      {/* 0. Google Login gate before accessing Firestore rooms */}
      {store.authReady && !store.isFirebaseSignedIn && (
        <GoogleAuthGate
          theme={activeTheme}
          onSignIn={store.signInWithGoogle}
          errorMessage={store.authError}
        />
      )}

      {/* 1. Lobby when signed in with Google but not yet inside any Room */}
      {store.authReady &&
        store.isFirebaseSignedIn &&
        !store.loading &&
        (!store.isAuthenticated || !activeRoom) && (
          <RoomLobby
            theme={activeTheme}
            userEmail={store.authUser?.email}
            savedRooms={store.savedRooms}
            onOpenSavedRoom={store.openSavedRoom}
            onSignOutGoogle={store.signOutGoogle}
            onCreateRoom={store.createRoom}
            onJoinRoom={store.joinRoom}
            onEnterRoom={handleEnterRoom}
          />
        )}

      {/* 2. Role Select Gate bound to Room membership */}
      {store.authReady &&
        store.isFirebaseSignedIn &&
        !store.loading &&
        store.isAuthenticated &&
        activeRoom &&
        activeUser === null && (
          <RoleSelectGate
            theme={activeTheme}
            roomCode={activeRoom.room_code}
            roomName={activeRoom.room_name}
            profiles={store.profiles}
            onLockUser={store.selectMemberRole}
            onLeaveRoom={handleLeaveRoom}
          />
        )}

      {/* 3. Main Authenticated Room Workspace */}
      {store.authReady &&
        store.isFirebaseSignedIn &&
        !store.loading &&
        store.isAuthenticated &&
        activeRoom &&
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
            roomCode={activeRoom.room_code}
            roomName={activeRoom.room_name}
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
                key={
                  activeSection === 'personal_savings' ? 'savings' : activeSection
                }
                initial={{ opacity: 0, y: 6 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  y: -4,
                  transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
                }}
              >
                {activeSection === 'dashboard' && (
                  <DashboardView
                    theme={activeTheme}
                    activeUser={activeUser}
                    profiles={store.profiles}
                    transactions={store.transactions}
                    goals={store.goals}
                    contributions={store.contributions}
                    personalSavings={store.personalSavings}
                    personalSavingEntries={store.personalSavingEntries}
                    summary={store.summary}
                    walletBurst={walletBurst}
                    onOpenNewTransaction={() => {
                      setEditingTx(null);
                      setTxModalOpen(true);
                    }}
                    onNavigate={setActiveSection}
                    onOpenPersonalSavings={() => setActiveSection('personal_savings')}
                  />
                )}

                {activeSection === 'transactions' && (
                  <TransactionsView
                    theme={activeTheme}
                    activeUser={activeUser}
                    currentUid={store.authUser?.uid}
                    profiles={store.profiles}
                    transactions={store.transactions}
                    walletBurst={walletBurst}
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

                {(activeSection === 'savings' ||
                  activeSection === 'personal_savings') && (
                  <SavingsView
                    theme={activeTheme}
                    activeUser={activeUser}
                    currentUid={store.authUser?.uid}
                    activeTab={
                      activeSection === 'personal_savings' ? 'personal' : 'shared'
                    }
                    onTabChange={(tab) =>
                      setActiveSection(
                        tab === 'personal' ? 'personal_savings' : 'savings'
                      )
                    }
                    profiles={store.profiles}
                    transactions={store.transactions}
                    goals={store.goals}
                    contributions={store.contributions}
                    personalSavings={store.personalSavings}
                    personalSavingEntries={store.personalSavingEntries}
                    onAddGoal={store.addSavingsGoal}
                    onUpdateGoal={store.updateSavingsGoal}
                    onDeleteGoal={store.deleteSavingsGoal}
                    onAddContribution={store.addContribution}
                    onUpdateContribution={store.updateContribution}
                    onDeleteContribution={store.deleteContribution}
                    onAddPersonalAccount={store.addPersonalSavingAccount}
                    onUpdatePersonalAccount={store.updatePersonalSavingAccount}
                    onDeletePersonalAccount={store.deletePersonalSavingAccount}
                    onAddPersonalEntry={store.addPersonalSavingEntry}
                    onUpdatePersonalEntry={store.updatePersonalSavingEntry}
                    onDeletePersonalEntry={store.deletePersonalSavingEntry}
                    onNotifyFeedback={showFeedbackToast}
                  />
                )}

                {activeSection === 'settings' && (
                  <SettingsRecapView
                    theme={activeTheme}
                    themeId={themeId}
                    onSelectTheme={setThemeId}
                    isDark={isDark}
                    onToggleDark={() => setIsDark((prev) => !prev)}
                    storageMode={store.storageMode}
                    userEmail={store.authUser?.email}
                    onSignOutGoogle={store.signOutGoogle}
                    roomCode={activeRoom.room_code}
                    roomName={activeRoom.room_name}
                    onUpdateRoomName={store.updateRoomName}
                    onRequestLeaveRoom={() => setLeaveConfirmOpen(true)}
                    activeUser={activeUser}
                    profiles={store.profiles}
                    onUpdateProfileName={store.updateUserProfile}
                    onUpdatePin={store.updatePin}
                    transactions={store.transactions}
                    goals={store.goals}
                    contributions={store.contributions}
                    personalSavings={store.personalSavings}
                    personalSavingEntries={store.personalSavingEntries}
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
            onTransactionAdded={(payload) => {
              setWalletBurst(payload);
              if (payload.type === 'income') {
                showFeedbackToast(
                  'income',
                  `Pemasukan · ${payload.category}`,
                  `+${formatRupiah(payload.amount)}`
                );
              } else {
                showFeedbackToast(
                  'expense',
                  `Pengeluaran · ${payload.category}`,
                  `-${formatRupiah(payload.amount)}`
                );
              }
            }}
          />

          <FeedbackToast toast={toast} theme={activeTheme} />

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
                          Kode aktif:{' '}
                          <span className="font-mono-num font-bold">
                            {activeRoom.room_code}
                          </span>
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
                    Sesi Anda di perangkat ini akan diakhiri secara aman, sementara data keuangan
                    di Room{' '}
                    <strong className="text-[var(--dk-text)]">{activeRoom.room_name}</strong> tetap
                    tersimpan. Anda bisa kembali masuk kapan saja dengan Kode Room dan PIN.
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
                      Keluar ke Lobby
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
