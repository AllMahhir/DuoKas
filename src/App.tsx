import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { PinGate } from './components/PinGate';
import { RoleSelectGate } from './components/RoleSelectGate';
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
  ThemeId,
  Transaction,
  TransactionType,
  UserId,
} from './types';

const STORAGE_KEYS = {
  DARK_MODE: 'duokas_dark_mode',
  THEME_ID: 'duokas_theme_id',
  ACTIVE_USER: 'duokas_active_user',
  UNLOCKED_PIN_HASH: 'duokas_unlocked_pin_hash',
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

function readInitialActiveUser(): UserId | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_USER);
    if (saved === 'user_1' || saved === 'user_2') return saved;
  } catch {
    // ignore
  }
  return null;
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [isDark, setIsDark] = useState<boolean>(readInitialDarkMode);
  const [themeId, setThemeId] = useState<ThemeId>(readInitialThemeId);
  const [activeUser, setActiveUser] = useState<UserId | null>(readInitialActiveUser);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [unlockedHash, setUnlockedHash] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.UNLOCKED_PIN_HASH);
    } catch {
      return null;
    }
  });

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const store = useDuoKasStore();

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

  const handleLockUser = (uid: UserId) => {
    // Only allow setting once if not already locked
    if (activeUser !== null) return;
    setActiveUser(uid);
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_USER, uid);
    } catch {
      // ignore
    }
  };

  // Sync unlocked state against current app_settings.pin_hash
  const isUnlocked = Boolean(
    store.appSettings?.pin_hash &&
      unlockedHash &&
      unlockedHash === store.appSettings.pin_hash
  );

  const handleUnlocked = async (pinHashOverride?: string) => {
    const hashToStore = pinHashOverride ?? store.appSettings?.pin_hash;
    if (hashToStore) {
      setUnlockedHash(hashToStore);
      try {
        localStorage.setItem(STORAGE_KEYS.UNLOCKED_PIN_HASH, hashToStore);
      } catch {
        // ignore
      }
    }
  };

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

  return (
    <div className="min-h-dvh dk-bg text-[var(--dk-text)]">
      {showSplash && (
        <SplashScreen
          theme={activeTheme}
          onComplete={() => setShowSplash(false)}
        />
      )}

      {!store.loading && !isUnlocked && (
        <PinGate
          theme={activeTheme}
          hasExistingPin={Boolean(store.appSettings?.pin_hash)}
          syncError={store.syncError}
          onRetrySync={store.refreshSync}
          onVerifyPin={store.verifySharedPin}
          onCreatePin={async (pin) => {
            const res = await handleCreateOrUpdatePin(pin);
            return res;
          }}
          onUnlocked={handleUnlocked}
        />
      )}

      {!store.loading && isUnlocked && activeUser === null && (
        <RoleSelectGate
          theme={activeTheme}
          profiles={store.profiles}
          onLockUser={handleLockUser}
        />
      )}

      {!store.loading && isUnlocked && activeUser !== null && (
        <>
          <TopNavHeader
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            theme={activeTheme}
            syncStatus={store.syncStatus}
            onRefreshSync={store.refreshSync}
            activeUser={activeUser}
            profiles={store.profiles}
          />

          <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-14">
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
                    activeUser={activeUser}
                    profiles={store.profiles}
                    onUpdateProfileName={store.updateUserProfile}
                    onUpdatePin={async (newPin) => {
                      const res = await handleCreateOrUpdatePin(newPin);
                      if (res.ok) {
                        const { hashPin } = await import('./utils/format');
                        const nextHash = await hashPin(newPin);
                        setUnlockedHash(nextHash);
                        try {
                          localStorage.setItem(STORAGE_KEYS.UNLOCKED_PIN_HASH, nextHash);
                        } catch {
                          // ignore
                        }
                      }
                      return res;
                    }}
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
        </>
      )}
    </div>
  );
}
