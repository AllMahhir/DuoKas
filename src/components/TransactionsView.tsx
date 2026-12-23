import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  GradientTheme,
  MutationResult,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
  WalletBurstEffect,
} from '../types';
import {
  formatDateId,
  formatRupiah,
  getMonthYearKey,
  MONTH_NAMES_ID,
} from '../utils/format';
import { AnimatedNumber } from './AnimatedNumber';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { ParticleBurst } from './ParticleBurst';
import { ThemedSelect } from './ThemedSelect';

interface TransactionsViewProps {
  theme: GradientTheme;
  activeUser: UserId;
  currentUid?: string | null;
  profiles: UserProfile[];
  transactions: Transaction[];
  walletBurst?: WalletBurstEffect | null;
  onOpenNew: () => void;
  onEdit: (tx: Transaction) => void;
  onDelete: (id: string, confirmText: string) => Promise<MutationResult>;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  theme,
  activeUser,
  currentUid,
  profiles,
  transactions,
  walletBurst,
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
            <ThemedSelect
              id="tx-month-filter"
              ariaLabel="Filter bulan transaksi"
              theme={theme}
              value={monthFilter === 'all' ? 'all' : String(monthFilter)}
              onChange={(val) =>
                setMonthFilter(val === 'all' ? 'all' : Number(val))
              }
              options={[
                { value: 'all', label: 'Semua Bulan' },
                ...MONTH_NAMES_ID.map((m, idx) => ({
                  value: String(idx),
                  label: m,
                })),
              ]}
            />
          </div>

          {/* Year dropdown */}
          <div>
            <label
              htmlFor="tx-year-filter"
              className="block text-xs font-semibold text-[var(--dk-text-subtle)] mb-1.5"
            >
              Tahun
            </label>
            <ThemedSelect
              id="tx-year-filter"
              ariaLabel="Filter tahun transaksi"
              theme={theme}
              value={yearFilter === 'all' ? 'all' : String(yearFilter)}
              onChange={(val) =>
                setYearFilter(val === 'all' ? 'all' : Number(val))
              }
              options={[
                { value: 'all', label: 'Semua Tahun' },
                ...availableYears.map((y) => ({
                  value: String(y),
                  label: String(y),
                })),
              ]}
            />
          </div>
        </div>

        {/* Filtered summary line with expressive transaction feedback */}
        <div
          className={`relative pt-3 border-t border-[var(--dk-border)] flex flex-wrap items-center justify-between gap-2 text-xs rounded-xl transition-colors ${
            walletBurst?.type === 'income'
              ? 'dk-card-pulse'
              : walletBurst?.type === 'expense'
              ? 'dk-card-pulse-expense'
              : ''
          }`}
        >
          {walletBurst && (
            <>
              <ParticleBurst
                triggerKey={walletBurst.timestamp}
                variant={walletBurst.type}
                accentFrom={theme.from}
                accentTo={theme.to}
                className="right-16 top-1"
              />
              <span
                key={walletBurst.timestamp}
                className={`absolute right-2 px-2.5 py-1 rounded-xl text-white text-xs font-bold font-mono-num shadow-md pointer-events-none z-20 ${
                  walletBurst.type === 'income'
                    ? 'dk-float-badge -top-5 bg-emerald-500'
                    : 'dk-float-badge-down top-0 bg-rose-500'
                }`}
              >
                {walletBurst.type === 'income' ? '+' : '-'}
                {formatRupiah(walletBurst.amount)}
              </span>
            </>
          )}
          <span className="text-[var(--dk-text-subtle)]">
            Menampilkan <strong className="text-[var(--dk-text)] font-mono-num">{filtered.length}</strong> transaksi
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono-num font-semibold">
            <span className="text-emerald-600 dark:text-emerald-400">
              Masuk:{' '}
              <AnimatedNumber
                value={summary.income}
                formatter={(val) => formatRupiah(Math.round(val))}
              />
            </span>
            <span className="text-red-600 dark:text-red-400">
              Keluar:{' '}
              <AnimatedNumber
                value={summary.expense}
                formatter={(val) => formatRupiah(Math.round(val))}
              />
            </span>
            <span>
              Selisih:{' '}
              <AnimatedNumber
                value={summary.net}
                formatter={(val) => formatRupiah(Math.round(val))}
              />
            </span>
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

                    {tx.user_id === activeUser &&
                      (!tx.authorUid || !currentUid || tx.authorUid === currentUid) && (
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

      {/* Delete confirmation modal with mandatory 'hapus' typing */}
      <DeleteConfirmModal
        open={Boolean(confirmDeleteTx)}
        title="Hapus Transaksi?"
        itemTitle={confirmDeleteTx?.note || confirmDeleteTx?.category || ''}
        itemMeta={
          confirmDeleteTx
            ? `${confirmDeleteTx.user_id === 'user_1' ? user1 : user2} · ${confirmDeleteTx.category} · ${formatDateId(confirmDeleteTx.transaction_date)}`
            : undefined
        }
        amountLabel={
          confirmDeleteTx
            ? `${confirmDeleteTx.type === 'income' ? '+' : '-'} ${formatRupiah(confirmDeleteTx.amount)}`
            : undefined
        }
        warningText="Transaksi ini akan dihapus permanen dari database Room ini dan sisa saldo serta rekap bulanan akan dihitung ulang."
        onCancel={() => setConfirmDeleteTx(null)}
        onConfirm={async (confirmText) => {
          if (!confirmDeleteTx) return { ok: false, error: 'Transaksi tidak ditemukan.' };
          return onDelete(confirmDeleteTx.id, confirmText);
        }}
      />
    </div>
  );
};
