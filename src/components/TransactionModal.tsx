import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  GradientTheme,
  INCOME_CATEGORIES,
  MutationResult,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';
import {
  formatNumberInput,
  getTodayIsoDate,
  parseNumberInput,
} from '../utils/format';
import {
  playExpenseSound,
  playWalletIncomeSound,
  primeAudio,
} from '../utils/soundEffects';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  theme: GradientTheme;
  activeUser: UserId;
  profiles: UserProfile[];
  editingTransaction: Transaction | null;
  onSave: (
    payload: {
      user_id: UserId;
      type: TransactionType;
      category: string;
      amount: number;
      note: string;
      transaction_date: string;
    },
    editingId?: string
  ) => Promise<MutationResult>;
  onTransactionAdded?: (payload: {
    userId: UserId;
    type: TransactionType;
    amount: number;
    category: string;
    timestamp: number;
  }) => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  theme,
  activeUser,
  profiles,
  editingTransaction,
  onSave,
  onTransactionAdded,
}) => {
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountInput, setAmountInput] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIsoDate());
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingTransaction) {
      setType(editingTransaction.type);
      setCategory(editingTransaction.category);
      setAmountInput(editingTransaction.amount.toLocaleString('id-ID'));
      setDate(editingTransaction.transaction_date);
      setNote(editingTransaction.note);
    } else {
      setType('expense');
      setCategory(EXPENSE_CATEGORIES[0]);
      setAmountInput('');
      setDate(getTodayIsoDate());
      setNote('');
    }
  }, [open, editingTransaction]);

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextList = nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!nextList.includes(category as never)) {
      setCategory(nextList[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseNumberInput(amountInput);
    if (numericAmount <= 0) {
      setError('Masukkan nominal transaksi lebih dari Rp 0.');
      return;
    }
    if (!date) {
      setError('Pilih tanggal transaksi.');
      return;
    }

    if (!editingTransaction) {
      primeAudio();
    }

    setSubmitting(true);
    setError(null);
    const result = await onSave(
      {
        user_id: editingTransaction ? editingTransaction.user_id : activeUser,
        type,
        category,
        amount: numericAmount,
        note,
        transaction_date: date,
      },
      editingTransaction?.id
    );
    setSubmitting(false);

    if (!result.ok) {
      // Preserve form state so user does not lose typed data
      setError(result.error ?? 'Gagal menyimpan transaksi.');
      return;
    }

    if (!editingTransaction) {
      if (type === 'income') {
        playWalletIncomeSound();
      } else {
        playExpenseSound();
      }
      onTransactionAdded?.({
        userId: activeUser,
        type,
        amount: numericAmount,
        category,
        timestamp: Date.now(),
      });
    }

    onClose();
  };

  const activeName =
    profiles.find((p) => p.id === (editingTransaction ? editingTransaction.user_id : activeUser))
      ?.display_name ?? 'Pengguna Aktif';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[92dvh] overflow-y-auto"
          >
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5" aria-hidden="true" />
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold tracking-tight">
                  {editingTransaction ? 'Edit Transaksi' : 'Catat Transaksi Baru'}
                </h2>
                <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5">
                  Dicatat sebagai <strong className="text-[var(--dk-text)]">{activeName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup formulir"
                className="dk-tactile w-10 h-10 rounded-xl border border-[var(--dk-border)] flex items-center justify-center hover:bg-[var(--dk-surface-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)]">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`dk-tactile h-11 rounded-xl text-sm font-semibold cursor-pointer ${
                    type === 'expense'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
                  }`}
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`dk-tactile h-11 rounded-xl text-sm font-semibold cursor-pointer ${
                    type === 'income'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
                  }`}
                >
                  Pemasukan
                </button>
              </div>

              {/* Amount Input */}
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                  Nominal (Rupiah)
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dk-text-subtle)]">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={(e) => setAmountInput(formatNumberInput(e.target.value))}
                    placeholder="0"
                    className="w-full h-13 pl-11 pr-4 rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-lg font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                  Kategori
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {categories.map((cat) => {
                    const selected = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`dk-tactile min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold text-center cursor-pointer truncate ${
                          selected
                            ? 'text-white border-transparent'
                            : 'border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
                        }`}
                        style={selected ? { background: theme.gradient } : undefined}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Belanja mingguan"
                    maxLength={120}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium"
                >
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="dk-tactile h-11 px-5 rounded-xl border border-[var(--dk-border)] text-sm font-semibold hover:bg-[var(--dk-surface-hover)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="dk-tactile h-11 px-6 rounded-xl text-white text-sm font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
                  style={{ background: theme.gradient }}
                >
                  {submitting ? 'Menyimpan...' : editingTransaction ? 'Simpan Perubahan' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
