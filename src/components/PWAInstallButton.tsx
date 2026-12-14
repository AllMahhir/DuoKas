import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { GradientTheme } from '../types';

interface PWAInstallButtonProps {
  theme: GradientTheme;
  variant?: 'compact' | 'card';
  onTriggered?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  theme,
  variant = 'compact',
  onTriggered,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Suppress install prompt when already running as a standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      onTriggered?.();
      return;
    }
    setShowGuideModal(true);
  };

  if (variant === 'compact') {
    if (!isInstallable && !isIOS) {
      return null;
    }

    return (
      <>
        <button
          type="button"
          onClick={handleAction}
          className="dk-tactile w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-left cursor-pointer min-h-[46px]"
        >
          <span
            className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
            style={{ background: theme.gradient }}
          >
            <Download className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold leading-tight">
              Instal Aplikasi DuoKas
            </span>
            <span className="block text-[11px] text-[var(--dk-text-subtle)] mt-0.5 truncate">
              Buka layar penuh tanpa bar browser
            </span>
          </span>
        </button>

        {showGuideModal && (
          <InstallGuideModal
            theme={theme}
            isIOS={isIOS}
            onClose={() => setShowGuideModal(false)}
          />
        )}
      </>
    );
  }

  // Card variant for SettingsRecapView
  return (
    <>
      <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className="w-11 h-11 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm"
            style={{ background: theme.gradient }}
          >
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">Instal Aplikasi ke Layar Utama (PWA)</h2>
            <p className="text-xs text-[var(--dk-text-subtle)] mt-1 leading-relaxed max-w-xl">
              Pasang DuoKas di Android atau iPhone untuk pengalaman layar penuh tanpa bilah alamat browser.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAction}
          className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
          style={{ background: theme.gradient }}
        >
          {isIOS && !isInstallable ? <Share className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          <span>{isInstallable ? 'Instal Sekarang' : isIOS ? 'Cara Instal di iOS' : 'Cara Instal Aplikasi'}</span>
        </button>
      </section>

      {showGuideModal && (
        <InstallGuideModal
          theme={theme}
          isIOS={isIOS}
          onClose={() => setShowGuideModal(false)}
        />
      )}
    </>
  );
};

const InstallGuideModal: React.FC<{
  theme: GradientTheme;
  isIOS: boolean;
  onClose: () => void;
}> = ({ theme, isIOS, onClose }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
    onClick={onClose}
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-sm dk-surface border border-[var(--dk-border)] rounded-3xl p-6 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-bold">
          {isIOS ? 'Instal di iPhone / iPad' : 'Instal DuoKas di Ponsel'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panduan"
          className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isIOS ? (
        <ol className="text-xs sm:text-sm text-[var(--dk-text-muted)] space-y-2 leading-relaxed list-decimal pl-4">
          <li>
            Buka aplikasi ini melalui <strong>Safari</strong>, lalu ketuk ikon{' '}
            <strong>Bagikan (Share)</strong> di bilah bawah.
          </li>
          <li>
            Gulir ke bawah dan pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
          </li>
          <li>
            Ketuk <strong>Tambah</strong> untuk membuka DuoKas dalam mode layar penuh.
          </li>
        </ol>
      ) : (
        <ol className="text-xs sm:text-sm text-[var(--dk-text-muted)] space-y-2 leading-relaxed list-decimal pl-4">
          <li>
            Buka tautan DuoKas langsung di tab <strong>Google Chrome</strong> (bukan di dalam frame pratinjau).
          </li>
          <li>
            Ketuk ikon menu titik tiga <strong>(⋮)</strong> di pojok kanan atas Chrome.
          </li>
          <li>
            Pilih <strong>Tambahkan ke Layar Utama / Instal Aplikasi</strong>.
          </li>
        </ol>
      )}

      <button
        type="button"
        onClick={onClose}
        className="dk-tactile mt-5 w-full h-11 rounded-xl text-white text-sm font-semibold cursor-pointer"
        style={{ background: theme.gradient }}
      >
        Mengerti
      </button>
    </div>
  </div>
);
