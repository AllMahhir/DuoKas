import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { MutationResult } from '../types';

interface DeleteConfirmModalProps {
  open: boolean;
  title: string;
  itemTitle: string;
  itemMeta?: string;
  amountLabel?: string;
  warningText: string;
  onCancel: () => void;
  onConfirm: (confirmText: string) => Promise<MutationResult>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  open,
  title,
  itemTitle,
  itemMeta,
  amountLabel,
  warningText,
  onCancel,
  onConfirm,
}) => {
  const [typedText, setTypedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTypedText('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  if (!open) return null;

  const isConfirmed = typedText.trim().toLowerCase() === 'hapus';
  const showMismatchHint = typedText.trim().length > 0 && !isConfirmed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed || busy) {
      if (!isConfirmed) {
        setError('Ketik kata "hapus" dengan benar untuk mengonfirmasi penghapusan.');
      }
      return;
    }

    setBusy(true);
    setError(null);
    const res = await onConfirm(typedText.trim().toLowerCase());
    setBusy(false);

    if (!res.ok) {
      // Keep modal open and preserve local state if Supabase deletion fails
      setError(res.error ?? 'Gagal menghapus data di server. Data tidak dihapus.');
      return;
    }
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <div
          className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5"
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">{title}</h3>
              <p className="text-xs text-[var(--dk-text-subtle)]">
                Konfirmasi penghapusan permanen
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup konfirmasi hapus"
            className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Item summary */}
        <div className="p-3.5 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] mb-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-bold truncate">{itemTitle}</p>
            {amountLabel && (
              <span className="text-sm font-extrabold font-mono-num text-red-600 dark:text-red-400 shrink-0">
                {amountLabel}
              </span>
            )}
          </div>
          {itemMeta && (
            <p className="text-xs text-[var(--dk-text-subtle)] mt-1">{itemMeta}</p>
          )}
        </div>

        <p className="text-xs sm:text-sm text-[var(--dk-text-muted)] leading-relaxed mb-3.5">
          {warningText}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="delete-confirm-input"
              className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5"
            >
              Ketik kata <strong className="text-red-600 dark:text-red-400">hapus</strong> untuk melanjutkan:
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={typedText}
              onChange={(e) => {
                setTypedText(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ketik hapus"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={busy}
              className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500/40"
            />
            {showMismatchHint && !error && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5 font-medium">
                Input belum sesuai — ketik tepat kata &ldquo;hapus&rdquo;.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="dk-tactile h-11 px-4 rounded-xl border border-[var(--dk-border)] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || busy}
              className="dk-tactile h-11 px-5 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-4 h-4" />
              <span>{busy ? 'Menghapus...' : 'Hapus Permanen'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
