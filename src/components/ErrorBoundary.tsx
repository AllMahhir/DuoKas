import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FirestoreErrorInfo } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
  rawDetail: string | null;
}

function parseErrorMessage(error: unknown): {
  message: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
  rawDetail: string | null;
} {
  const raw = error instanceof Error ? error.message : String(error);

  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('quota exceeded')) {
        return {
          message:
            'Kuota harian gratis Firestore tercapai. Kuota akan direset otomatis keesokan harinya.',
          isQuotaError: true,
          isPermissionError: false,
          rawDetail: raw,
        };
      }
      if (lower.includes('permission') || lower.includes('insufficient')) {
        return {
          message:
            'Akses ke data Room ditolak atau sesi Room berubah (misalnya PIN Room baru saja diganti oleh pasangan).',
          isQuotaError: false,
          isPermissionError: true,
          rawDetail: raw,
        };
      }
      return {
        message: 'Terjadi gangguan sinkronisasi dengan Firestore.',
        isQuotaError: false,
        isPermissionError: false,
        rawDetail: raw,
      };
    }
  } catch {
    // Not structured JSON error
  }

  return {
    message: raw || 'Terjadi kesalahan tak terduga pada aplikasi.',
    isQuotaError: raw.toLowerCase().includes('quota exceeded'),
    isPermissionError: raw.toLowerCase().includes('permission'),
    rawDetail: null,
  };
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isPermissionError: false,
      rawDetail: null,
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const info = parseErrorMessage(error);
    return {
      hasError: true,
      ...info,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('DuoKas ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh w-full flex items-center justify-center p-4 dk-bg text-[var(--dk-text)]">
        <div className="w-full max-w-md dk-surface border border-[var(--dk-border)] rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">Terjadi Gangguan Aplikasi</h1>
              <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5">
                {this.state.isQuotaError
                  ? 'Batas Kuota Firestore'
                  : this.state.isPermissionError
                  ? 'Izin Akses Firestore'
                  : 'Kesalahan Runtime'}
              </p>
            </div>
          </div>

          <p className="text-sm text-[var(--dk-text-muted)] leading-relaxed">
            {this.state.message}
          </p>

          {this.state.rawDetail && (
            <details className="text-xs text-[var(--dk-text-subtle)]">
              <summary className="cursor-pointer font-semibold hover:text-[var(--dk-text)]">
                Detail diagnostik
              </summary>
              <pre className="mt-2 p-3 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] overflow-x-auto text-[11px] font-mono-num">
                {this.state.rawDetail}
              </pre>
            </details>
          )}

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="dk-tactile w-full h-11 rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            style={{ background: 'var(--dk-gradient, linear-gradient(135deg, #1D4ED8, #06B6D4))' }}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Muat Ulang DuoKas</span>
          </button>
        </div>
      </div>
    );
  }
}
