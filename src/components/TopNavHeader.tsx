import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  Check,
  Copy,
  DoorOpen,
  LayoutGrid,
  Lock,
  Menu,
  PiggyBank,
  RefreshCw,
  X,
} from 'lucide-react';
import { GradientTheme, NavSection, SyncStatus, UserId, UserProfile } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { DuoKasLogo } from './DuoKasLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface TopNavHeaderProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  theme: GradientTheme;
  syncStatus: SyncStatus;
  onRefreshSync: () => void;
  activeUser: UserId;
  profiles: UserProfile[];
  roomCode: string;
  roomName: string;
  onRequestLeaveRoom: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; desc: string; icon: React.ReactNode }[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    desc: 'Ringkasan saldo & target',
    icon: <LayoutGrid className="w-5 h-5" />,
  },
  {
    id: 'transactions',
    label: 'Transaksi',
    desc: 'Pemasukan & pengeluaran',
    icon: <ArrowLeftRight className="w-5 h-5" />,
  },
  {
    id: 'savings',
    label: 'Tabungan Bersama',
    desc: 'Target & setoran berdua',
    icon: <PiggyBank className="w-5 h-5" />,
  },
  {
    id: 'personal_savings',
    label: 'Tabungan Pribadi',
    desc: 'Milik pribadi, rekan hanya lihat',
    icon: <Lock className="w-5 h-5" />,
  },
  {
    id: 'settings',
    label: 'Rekap & Pengaturan',
    desc: 'Laporan PDF, CSV & tema',
    icon: <BarChart3 className="w-5 h-5" />,
  },
];

export const TopNavHeader: React.FC<TopNavHeaderProps> = ({
  activeSection,
  onSelectSection,
  theme,
  syncStatus,
  onRefreshSync,
  activeUser,
  profiles,
  roomCode,
  roomName,
  onRequestLeaveRoom,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const showCompactInstall = !isInstalled && (isInstallable || isIOS);

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedRoomCode(true);
      setTimeout(() => setCopiedRoomCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const user1 = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2 = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';
  const activeName = activeUser === 'user_1' ? user1 : user2;

  const syncMeta = (() => {
    switch (syncStatus) {
      case 'synced':
        return {
          label: 'Tersinkron',
          dotClass: 'bg-emerald-500',
          textClass: 'text-emerald-700 dark:text-emerald-400',
        };
      case 'syncing':
        return {
          label: 'Menyimpan...',
          dotClass: 'bg-amber-500 animate-pulse',
          textClass: 'text-amber-700 dark:text-amber-400',
        };
      case 'error':
        return {
          label: 'Terputus',
          dotClass: 'bg-red-500',
          textClass: 'text-red-600 dark:text-red-400',
        };
      case 'local':
      default:
        return {
          label: 'Mode Lokal',
          dotClass: 'bg-sky-500',
          textClass: 'text-[var(--dk-text-subtle)]',
        };
    }
  })();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--dk-border)] bg-[var(--dk-bg)]/88 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Square corner navigation button + DuoKas Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3 relative min-w-0" ref={menuContainerRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Buka menu navigasi"
            className="dk-tactile w-11 h-11 rounded-xl border border-[var(--dk-border)] dk-surface hover:bg-[var(--dk-surface-hover)] flex items-center justify-center cursor-pointer shrink-0"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectSection('dashboard');
              setMenuOpen(false);
            }}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <DuoKasLogo size={32} theme={theme} />
            <span className="text-lg font-extrabold tracking-tight whitespace-nowrap">
              DuoKas
            </span>
          </button>

          {/* Animated Popover / Drawer Menu from Top-Left Square Button */}
          <AnimatePresence>
            {menuOpen && (
              <motion.nav
                aria-label="Menu utama DuoKas"
                initial={{ opacity: 0, y: -10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="absolute left-0 top-13 sm:top-14 w-[calc(100vw-1.5rem)] max-w-[320px] dk-surface border border-[var(--dk-border)] rounded-2xl shadow-xl p-2 z-50"
              >
                <div className="px-3 py-2 mb-1.5 border-b border-[var(--dk-border)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--dk-text)] truncate">
                      {roomName || 'Room DuoKas'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRoomCode}
                      className="dk-tactile h-7 px-2 rounded-lg border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-[11px] font-mono-num font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedRoomCode ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{roomCode}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--dk-text-subtle)]">
                    <span>Navigasi Utama</span>
                    <span className="truncate max-w-[140px]">Aktif: {activeName}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const isActive = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectSection(item.id);
                          setMenuOpen(false);
                        }}
                        className={`dk-tactile w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer min-h-[48px] ${
                          isActive
                            ? 'text-white shadow-sm'
                            : 'hover:bg-[var(--dk-surface-hover)] text-[var(--dk-text)]'
                        }`}
                        style={isActive ? { background: theme.gradient } : undefined}
                      >
                        <span
                          className={`shrink-0 ${
                            isActive ? 'text-white' : 'text-[var(--dk-text-muted)]'
                          }`}
                        >
                          {item.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold leading-tight">
                            {item.label}
                          </span>
                          <span
                            className={`block text-xs mt-0.5 truncate ${
                              isActive ? 'text-white/80' : 'text-[var(--dk-text-subtle)]'
                            }`}
                          >
                            {item.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2 pt-2 border-t border-[var(--dk-border)] space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onRequestLeaveRoom();
                    }}
                    className="dk-tactile w-full h-10 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs font-semibold flex items-center gap-2.5 cursor-pointer text-[var(--dk-text)]"
                  >
                    <DoorOpen className="w-4 h-4 shrink-0 text-[var(--dk-text-muted)]" />
                    <span>Keluar / Ganti Room</span>
                  </button>

                  {showCompactInstall && (
                    <PWAInstallButton
                      theme={theme}
                      variant="compact"
                      onTriggered={() => setMenuOpen(false)}
                    />
                  )}
                </div>
              </motion.nav>
            )}
          </AnimatePresence>
        </div>

        {/* Right: Real-time sync indicator + Locked user badge */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onRefreshSync}
            title={`Status sinkronisasi: ${syncMeta.label}`}
            aria-label={`Status sinkronisasi: ${syncMeta.label}`}
            className="dk-tactile h-10 min-w-[40px] px-2.5 sm:px-3 rounded-xl border border-[var(--dk-border)] dk-surface flex items-center justify-center gap-1.5 sm:gap-2 text-xs font-medium cursor-pointer"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${syncMeta.dotClass}`} />
            <span className={`hidden min-[400px]:inline whitespace-nowrap ${syncMeta.textClass}`}>
              {syncMeta.label}
            </span>
            {syncStatus === 'error' && <RefreshCw className="w-3.5 h-3.5 text-red-500" />}
          </button>

          <div
            title="Identitas pengguna terkunci permanen di perangkat ini"
            className="h-10 px-2.5 sm:px-3 rounded-xl border border-[var(--dk-border)] dk-surface flex items-center gap-1.5 sm:gap-2 text-xs font-semibold select-none"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: theme.from }} />
            <span className="max-w-[78px] sm:max-w-[140px] truncate whitespace-nowrap">
              {activeName}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
