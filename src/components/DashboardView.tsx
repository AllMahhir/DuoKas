import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Eye,
  Lock,
  PiggyBank,
  Plus,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  GradientTheme,
  NavSection,
  PersonalSavingAccount,
  PersonalSavingEntry,
  RoomSummary,
  SavingsContribution,
  SavingsGoal,
  Transaction,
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
import { ParticleBurst } from './ParticleBurst';

interface DashboardViewProps {
  theme: GradientTheme;
  activeUser: UserId;
  profiles: UserProfile[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  personalSavings: PersonalSavingAccount[];
  personalSavingEntries: PersonalSavingEntry[];
  summary?: RoomSummary | null;
  walletBurst?: WalletBurstEffect | null;
  onOpenNewTransaction: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenPersonalSavings: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  theme,
  activeUser,
  profiles,
  transactions,
  goals,
  contributions,
  personalSavings,
  personalSavingEntries,
  summary,
  walletBurst,
  onOpenNewTransaction,
  onNavigate,
  onOpenPersonalSavings,
}) => {
  const now = new Date();
  const currentMonth = summary?.current_month ?? now.getMonth();
  const currentYear = summary?.current_year ?? now.getFullYear();

  const user1 = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2 = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';

  const totalSharedSavings =
    summary?.total_shared_savings ??
    contributions.reduce((acc, c) => acc + c.amount, 0);
  const totalSavingsTarget =
    summary?.total_savings_target ??
    goals.reduce((acc, g) => acc + g.target_amount, 0);

  const monthTransactions = transactions.filter((t) => {
    const key = getMonthYearKey(t.transaction_date);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const monthContributions = contributions.filter((c) => {
    const key = getMonthYearKey(c.created_at);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const monthPersonalEntries = personalSavingEntries.filter((p) => {
    const key = getMonthYearKey(p.created_at);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const getUserMonthlyStats = (uid: UserId) => {
    if (summary?.monthly?.[uid]) {
      return summary.monthly[uid];
    }
    const userTx = monthTransactions.filter((t) => t.user_id === uid);
    const income = userTx
      .filter((t) => t.type === 'income')
      .reduce((acc, t) => acc + t.amount, 0);
    const expense = userTx
      .filter((t) => t.type === 'expense')
      .reduce((acc, t) => acc + t.amount, 0);
    const sharedSaved = monthContributions
      .filter((c) => c.user_id === uid)
      .reduce((acc, c) => acc + c.amount, 0);
    const personalSaved = monthPersonalEntries
      .filter((p) => p.user_id === uid)
      .reduce((acc, p) => acc + (p.entry_type === 'withdraw' ? -p.amount : p.amount), 0);
    const saved = sharedSaved + personalSaved;
    return { income, expense, saved, balance: income - expense - saved };
  };

  const u1Stats = getUserMonthlyStats('user_1');
  const u2Stats = getUserMonthlyStats('user_2');

  const recentTransactions = transactions.slice(0, 5);
  const topGoals = goals.slice(0, 3);

  const calcPersonalTotal = (uid: UserId) => {
    if (summary?.personal_savings) {
      return summary.personal_savings[uid];
    }
    const raw = personalSavingEntries
      .filter((e) => e.user_id === uid)
      .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0);
    return Math.max(0, raw);
  };
  const u1PersonalTotal = calcPersonalTotal('user_1');
  const u2PersonalTotal = calcPersonalTotal('user_2');
  const u1PersonalCount = personalSavings.filter((a) => a.user_id === 'user_1').length;
  const u2PersonalCount = personalSavings.filter((a) => a.user_id === 'user_2').length;

  return (
    <div className="space-y-6">
      {/* Main Gradient Hero Card: Total Tabungan Bersama */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl p-5 sm:p-8 text-white shadow-lg"
        style={{ background: theme.gradient }}
      >
        {/* Subtle geometric overlay */}
        <div
          aria-hidden="true"
          className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute right-12 -bottom-16 w-40 h-40 rotate-45 rounded-3xl bg-white/10 pointer-events-none"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-white/80">
              Total Tabungan Bersama
            </p>
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold font-mono-num tracking-tight mt-1.5 sm:mt-2 text-balance">
              <AnimatedNumber
                value={totalSharedSavings}
                formatter={(val) => formatRupiah(Math.round(val))}
              />
            </h1>
            <p className="text-xs sm:text-sm text-white/80 mt-2">
              {goals.length > 0
                ? `${goals.length} target aktif · Total target ${formatRupiah(totalSavingsTarget)}`
                : 'Belum ada target tabungan dibuat'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onOpenNewTransaction}
              className="dk-tactile h-12 px-3 sm:px-5 rounded-2xl bg-white text-slate-900 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Catat Transaksi</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('savings')}
              className="dk-tactile h-12 px-3 sm:px-5 rounded-2xl bg-white/18 hover:bg-white/26 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 backdrop-blur-sm cursor-pointer whitespace-nowrap"
            >
              <PiggyBank className="w-4 h-4 shrink-0" />
              <span>Setor Tabungan</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* Per-User Monthly Financial Comparison */}
      <section aria-labelledby="monthly-comparison-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 id="monthly-comparison-heading" className="text-lg font-bold tracking-tight">
            Ringkasan Bulan {MONTH_NAMES_ID[currentMonth]} {currentYear}
          </h2>
          <span className="text-xs text-[var(--dk-text-subtle)]">
            Transparansi arus kas masing-masing pengguna
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              { id: 'user_1' as UserId, name: user1, stats: u1Stats },
              { id: 'user_2' as UserId, name: user2, stats: u2Stats },
            ]
          ).map((u) => {
            const isActive = activeUser === u.id;
            const isWalletBursting = walletBurst?.userId === u.id;
            const isIncomeBurst = isWalletBursting && walletBurst?.type === 'income';
            const isExpenseBurst = isWalletBursting && walletBurst?.type === 'expense';
            return (
              <div
                key={u.id}
                className={`relative dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 transition-colors ${
                  isIncomeBurst
                    ? 'dk-card-pulse'
                    : isExpenseBurst
                    ? 'dk-card-pulse-expense'
                    : ''
                }`}
              >
                {isWalletBursting && walletBurst && (
                  <>
                    <ParticleBurst
                      triggerKey={walletBurst.timestamp}
                      variant={walletBurst.type}
                      accentFrom={theme.from}
                      accentTo={theme.to}
                      className="right-14 top-8"
                    />
                    <span
                      key={walletBurst.timestamp}
                      className={`absolute right-5 px-3 py-1 rounded-xl text-white text-xs font-bold font-mono-num shadow-md pointer-events-none z-20 ${
                        isIncomeBurst
                          ? 'dk-float-badge top-3 bg-emerald-500'
                          : 'dk-float-badge-down top-5 bg-rose-500'
                      }`}
                    >
                      {isIncomeBurst ? '+' : '-'}
                      {formatRupiah(walletBurst.amount)}
                    </span>
                  </>
                )}

                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold truncate">{u.name}</h3>
                    <p className="text-xs text-[var(--dk-text-subtle)]">
                      {isActive ? 'Perangkat ini aktif sebagai pengguna ini' : 'Rekanan bersama'}
                    </p>
                  </div>
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border border-[var(--dk-border)]"
                    style={
                      isActive
                        ? { background: theme.gradient, color: '#fff', borderColor: 'transparent' }
                        : undefined
                    }
                  >
                    <Wallet className="w-4 h-4" />
                  </div>
                </div>

                <div className="mb-4 pb-4 border-b border-[var(--dk-border)]">
                  <span className="block text-xs text-[var(--dk-text-subtle)]">
                    Sisa Saldo Bulan Ini
                  </span>
                  <span
                    className={`block text-2xl font-extrabold font-mono-num mt-1 ${
                      u.stats.balance < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-[var(--dk-text)]'
                    }`}
                  >
                    <AnimatedNumber
                      value={u.stats.balance}
                      formatter={(val) => formatRupiah(Math.round(val))}
                    />
                  </span>
                </div>

                <div className="grid grid-cols-1 min-[440px]:grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex items-center justify-between min-[440px]:block">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)]">
                      <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Pemasukan</span>
                    </div>
                    <p className="text-xs sm:text-sm font-bold font-mono-num text-emerald-600 dark:text-emerald-400 min-[440px]:mt-1">
                      <AnimatedNumber
                        value={u.stats.income}
                        formatter={(val) => formatRupiah(Math.round(val))}
                      />
                    </p>
                  </div>
                  <div className="min-w-0 flex items-center justify-between min-[440px]:block">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)]">
                      <ArrowUpRight className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      <span>Pengeluaran</span>
                    </div>
                    <p className="text-xs sm:text-sm font-bold font-mono-num text-red-600 dark:text-red-400 min-[440px]:mt-1">
                      <AnimatedNumber
                        value={u.stats.expense}
                        formatter={(val) => formatRupiah(Math.round(val))}
                      />
                    </p>
                  </div>
                  <div className="min-w-0 flex items-center justify-between min-[440px]:block">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)]">
                      <PiggyBank className="w-3.5 h-3.5 shrink-0" style={{ color: theme.from }} />
                      <span>Tabungan</span>
                    </div>
                    <p
                      className={`text-xs sm:text-sm font-bold font-mono-num min-[440px]:mt-1 ${
                        u.stats.saved < 0 ? 'text-emerald-600 dark:text-emerald-400' : ''
                      }`}
                    >
                      <AnimatedNumber
                        value={u.stats.saved}
                        formatter={(val) => {
                          const rounded = Math.round(val);
                          return rounded < 0
                            ? `+${formatRupiah(Math.abs(rounded))}`
                            : formatRupiah(rounded);
                        }}
                      />
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two-column lower section: Active Goals & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Active Savings Goals Summary */}
        <section className="lg:col-span-5 dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--dk-text-muted)]" />
              <h2 className="text-base font-bold tracking-tight">Target Tabungan</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('savings')}
              className="dk-tactile text-xs font-semibold flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-[var(--dk-surface-hover)] cursor-pointer"
              style={{ color: theme.from }}
            >
              <span>Kelola</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topGoals.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[var(--dk-text-subtle)]">
                Belum ada target tabungan bersama.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('savings')}
                className="dk-tactile mt-3 h-10 px-4 rounded-xl text-white text-xs font-semibold cursor-pointer"
                style={{ background: theme.gradient }}
              >
                Buat Target Pertama
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {topGoals.map((goal) => {
                const collected = contributions
                  .filter((c) => c.goal_id === goal.id)
                  .reduce((acc, c) => acc + c.amount, 0);
                const pct =
                  collected >= goal.target_amount
                    ? 100
                    : Math.min(99, Math.floor((collected / goal.target_amount) * 100));

                return (
                  <div
                    key={goal.id}
                    className="pb-4 last:pb-0 border-b last:border-b-0 border-[var(--dk-border)]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold truncate">{goal.title}</h3>
                      <span className="text-xs font-bold font-mono-num shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--dk-bg-alt)] overflow-hidden mt-2">
                      <div
                        className="h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${pct}%`, background: theme.gradient }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--dk-text-subtle)] font-mono-num mt-1.5">
                      <span>{formatRupiah(collected)}</span>
                      <span>Target {formatRupiah(goal.target_amount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="lg:col-span-7 dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold tracking-tight">Transaksi Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="dk-tactile text-xs font-semibold flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-[var(--dk-surface-hover)] cursor-pointer"
              style={{ color: theme.from }}
            >
              <span>Lihat Semua</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[var(--dk-text-subtle)]">
                Belum ada catatan pemasukan atau pengeluaran.
              </p>
              <button
                type="button"
                onClick={onOpenNewTransaction}
                className="dk-tactile mt-3 h-10 px-4 rounded-xl text-white text-xs font-semibold cursor-pointer"
                style={{ background: theme.gradient }}
              >
                Tambah Transaksi
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--dk-border)]">
              {recentTransactions.map((tx) => {
                const ownerName = tx.user_id === 'user_1' ? user1 : user2;
                const isIncome = tx.type === 'income';
                return (
                  <div
                    key={tx.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {tx.note || tx.category}
                      </p>
                      <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5 truncate">
                        <span>{ownerName}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{tx.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatDateId(tx.transaction_date)}</span>
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold font-mono-num shrink-0 ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {isIncome ? '+' : '-'} {formatRupiah(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Personal Savings Transparency Overview (Read-Only for Partner) */}
      <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[var(--dk-text-muted)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                Tabungan Pribadi
              </h2>
              <p className="text-xs text-[var(--dk-text-subtle)] truncate">
                Saldo & riwayat transparan untuk rekan, hanya pemilik yang bisa mengubah
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPersonalSavings}
            className="dk-tactile text-xs font-semibold flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-[var(--dk-surface-hover)] cursor-pointer shrink-0"
            style={{ color: theme.from }}
          >
            <span>Lihat Detail</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {(
            [
              {
                id: 'user_1' as UserId,
                name: user1,
                total: u1PersonalTotal,
                count: u1PersonalCount,
              },
              {
                id: 'user_2' as UserId,
                name: user2,
                total: u2PersonalTotal,
                count: u2PersonalCount,
              },
            ]
          ).map((item) => {
            const isOwn = activeUser === item.id;
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)]">
                    <span className="font-semibold text-[var(--dk-text)] truncate">
                      {item.name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {!isOwn && <Eye className="w-3 h-3" />}
                      {isOwn ? 'Milik Anda' : 'Hanya Lihat'}
                    </span>
                  </div>
                  <p className="text-lg sm:text-xl font-extrabold font-mono-num mt-1">
                    <AnimatedNumber
                      value={item.total}
                      formatter={(val) => formatRupiah(Math.round(val))}
                    />
                  </p>
                  <p className="text-[11px] text-[var(--dk-text-subtle)] mt-0.5">
                    {item.count > 0
                      ? `${item.count} kantong tabungan pribadi`
                      : 'Belum ada tabungan pribadi'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
