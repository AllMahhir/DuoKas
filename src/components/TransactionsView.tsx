import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  GradientTheme,
  MutationResult,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';
import {
  formatDateId,
  formatRupiah,
  getMonthYearKey,
  MONTH_NAMES_ID,
} from '../utils/format';

interface TransactionsViewProps {
  theme: GradientTheme;
  activeUser: UserId;
  profiles: UserProfile[];
  transactions: Transaction[];
  onOpenNew: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string) => Promise<MutationResult>;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  theme,
  activeUser,
  profiles,
  transactions,
  onOpenNew,
  onEdit,
  onDelete,
}) => {
  const now = new Date();
  const [userFilter, setUserFilter] = useState<'all' | UserId>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [monthFilter, setMonthFilter] = useState<number | 'all'>(now.getMonth());
  const [yearFilter, setYearFilter] = useState<number | 'all'>(now.getFullYear());
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const user1 = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2 = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';

  const availableYears = useMemo(() => {
    const years = new Set<number>([now.getFullYear()]);
    transactions.forEach((t) => {
      const parsed = getMonthYearKey(t.transaction_date);
      if (parsed) years.add(parsed.year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [transactions]);

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (userFilter !== 'all' && t.user_id !== userFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      const key = getMonthYearKey(t.transaction_date);
      if (yearFilter !== 'all' && key?.year !== yearFilter) return false;
      if (monthFilter !== 'all' && key?.month !== monthFilter) return false;
      return true;
    });
  }, [transactions, userFilter, typeFilter, monthFilter, yearFilter]);

  const summary = useMemo(() => {
    const income = filtered
      .filter((t) => t.type === 'income')
      .reduce((acc, t) => acc + t.amount, 0);
    const expense = filtered
      .filter((t) => t.type === 'expense')
      .reduce((acc, t) => acc + t.amount, 0);
    return { income, expense, net: income - expense };
  }, [filtered]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTx) return;
    setDeleting(true);
    const res = await onDelete(confirmDeleteTx.id);
    setDeleting(false);
    if (res.ok) {
      setConfirmDeleteTx(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Riwayat Transaksi</h1>
          <p className="text-sm text-[var(--dk-text-subtle)] mt-0.5">
            Catatan pemasukan &amp; pengeluaran bersama secara kronologis
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNew}
          className="dk-tactile w-full sm:w-auto h-12 px-5 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
          style={{ background: theme.gradient }}
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Transaksi</span>
        </button>
      </div>

      {/* Filters bar */}
      <div className="dk-surface border border-[var(--dk-border)] rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* User segmented filter */}
          <div className="col-span-2 lg:col-span-1">
            <span className="block text-xs font-semibold text-[var(--dk-text-subtle)] mb-1.5">
              Pengguna
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)]">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'user_1', label: user1 },
                  { id: 'user_2', label: user2 },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUserFilter(opt.id)}
                  className={`dk-tactile h-9 px-2 rounded-lg text-xs font-semibold truncate cursor-pointer ${
                    userFilter === opt.id
                      ? 'text-white shadow-sm'
                      : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
                  }`}
                  style={userFilter === opt.id ? { background: theme.gradient } : undefined}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Type segmented filter */}
          <div className="col-span-2 lg:col-span-1">
            <span className="block text-xs font-semibold text-[var(--dk-text-subtle)] mb-1.5">
              Jenis
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)]">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'income', label: 'Masuk' },
                  { id: 'expense', label: 'Keluar' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`dk-tactile h-9 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    typeFilter === opt.id
                      ? 'text-white shadow-sm'
                      : 'text-[var(--dk-text-muted)] hover:text-[var(--dk-text)]'
                  }`}
                  style={typeFilter === opt.id ? { background: theme.gradient } : undefined}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Month dropdown */}
          <div>
            <label
              htmlFor="tx-month-filter"
              className="block text-xs font-semibold text-[var(--dk-text-subtle)] mb-1.5"
            >
              Bulan
            </label>
            <select
              id="tx-month-filter"
              value={monthFilter}
              onChange={(e) =>
                setMonthFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full h-11 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium focus:outline-none"
            >
              <option value="all">Semua Bulan</option>
              {MONTH_NAMES_ID.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Year dropdown */}
          <div>
            <label
              htmlFor="tx-year-filter"
              className="block text-xs font-semibold text-[var(--dk-text-subtle)] mb-1.5"
            >
              Tahun
            </label>
            <select
              id="tx-year-filter"
              value={yearFilter}
              onChange={(e) =>
                setYearFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full h-11 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium focus:outline-none"
            >
              <option value="all">Semua Tahun</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filtered summary line */}
        <div className="pt-3 border-t border-[var(--dk-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--dk-text-subtle)]">
            Menampilkan <strong className="text-[var(--dk-text)]">{filtered.length}</strong> transaksi
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono-num font-semibold">
            <span className="text-emerald-600 dark:text-emerald-400">
              Masuk: {formatRupiah(summary.income)}
            </span>
            <span className="text-red-600 dark:text-red-400">
              Keluar: {formatRupiah(summary.expense)}
            </span>
            <span>Selisih: {formatRupiah(summary.net)}</span>
          </div>
        </div>
      </div>

      {/* Transaction list */}
      <div className="dk-surface border border-[var(--dk-border)] rounded-3xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-[var(--dk-text-subtle)]">
              Tidak ada transaksi yang sesuai dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={onOpenNew}
              className="dk-tactile mt-4 h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer"
              style={{ background: theme.gradient }}
            >
              Catat Transaksi
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--dk-border)]">
            {filtered.map((tx) => {
              const ownerName = tx.user_id === 'user_1' ? user1 : user2;
              const isIncome = tx.type === 'income';
              return (
                <div
                  key={tx.id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--dk-surface-hover)]/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          background: tx.user_id === 'user_1' ? theme.from : theme.to,
                        }}
                      />
                      <p className="text-sm sm:text-base font-semibold truncate">
                        {tx.note || tx.category}
                      </p>
                    </div>
                    <p className="text-xs text-[var(--dk-text-subtle)] mt-1 pl-4">
                      <span className="font-semibold text-[var(--dk-text-muted)]">
                        {ownerName}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{tx.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatDateId(tx.transaction_date)}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 pl-4 sm:pl-0">
                    <span
                      className={`text-sm sm:text-base font-bold font-mono-num whitespace-nowrap ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {isIncome ? '+' : '-'} {formatRupiah(tx.amount)}
                    </span>

                    {tx.user_id === activeUser && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEdit(tx)}
                          aria-label="Edit transaksi"
                          className="dk-tactile w-11 h-11 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-[var(--dk-text-muted)] hover:text-[var(--dk-text)] hover:bg-[var(--dk-bg-alt)] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTx(tx)}
                          aria-label="Hapus transaksi"
                          className="dk-tactile w-11 h-11 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete confirmation modal */}
      {confirmDeleteTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => !deleting && setConfirmDeleteTx(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm dk-surface border border-[var(--dk-border)] rounded-3xl p-6 shadow-2xl"
          >
            <h3 className="text-base font-bold">Hapus Transaksi?</h3>
            <p className="text-sm text-[var(--dk-text-subtle)] mt-2">
              Transaksi{' '}
              <strong className="text-[var(--dk-text)]">
                {confirmDeleteTx.note || confirmDeleteTx.category}
              </strong>{' '}
              sebesar{' '}
              <strong className="font-mono-num text-[var(--dk-text)]">
                {formatRupiah(confirmDeleteTx.amount)}
              </strong>{' '}
              akan dihapus permanen dan saldo diperbarui otomatis.
            </p>
            <div className="flex items-center justify-end gap-2.5 mt-5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteTx(null)}
                className="dk-tactile h-10 px-4 rounded-xl border border-[var(--dk-border)] text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="dk-tactile h-10 px-4 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
