import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Minus,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  DepositBurstEffect,
  GradientTheme,
  MutationResult,
  PersonalBurstEffect,
  PersonalSavingAccount,
  PersonalSavingEntry,
  PersonalSavingEntryType,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UserId,
  UserProfile,
} from '../types';
import {
  estimateGoalEta,
  formatDateId,
  formatNumberInput,
  formatRupiah,
  getMonthYearKey,
  parseNumberInput,
} from '../utils/format';
import {
  playGoalCompleteSound,
  playSavingsDepositSound,
  playSavingsWithdrawSound,
  primeAudio,
} from '../utils/soundEffects';
import { AnimatedNumber } from './AnimatedNumber';
import { DeleteConfirmModal } from './DeleteConfirmModal';

interface SavingsViewProps {
  theme: GradientTheme;
  activeUser: UserId;
  currentUid?: string | null;
  activeTab: 'shared' | 'personal';
  onTabChange: (tab: 'shared' | 'personal') => void;
  profiles: UserProfile[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  personalSavings: PersonalSavingAccount[];
  personalSavingEntries: PersonalSavingEntry[];
  onAddGoal: (input: { title: string; target_amount: number }) => Promise<MutationResult>;
  onUpdateGoal: (
    id: string,
    input: { title: string; target_amount: number }
  ) => Promise<MutationResult>;
  onDeleteGoal: (id: string, confirmText: string) => Promise<MutationResult>;
  onAddContribution: (input: {
    goal_id: string;
    user_id: UserId;
    amount: number;
    note: string;
  }) => Promise<MutationResult>;
  onUpdateContribution: (
    id: string,
    input: { user_id: UserId; amount: number; note: string }
  ) => Promise<MutationResult>;
  onDeleteContribution: (id: string, confirmText: string) => Promise<MutationResult>;
  onAddPersonalAccount: (input: {
    title: string;
    target_amount?: number;
  }) => Promise<MutationResult>;
  onUpdatePersonalAccount: (
    id: string,
    input: { title: string; target_amount?: number }
  ) => Promise<MutationResult>;
  onDeletePersonalAccount: (id: string, confirmText: string) => Promise<MutationResult>;
  onAddPersonalEntry: (input: {
    account_id: string;
    entry_type: PersonalSavingEntryType;
    amount: number;
    note: string;
  }) => Promise<MutationResult>;
  onUpdatePersonalEntry: (
    id: string,
    input: {
      entry_type: PersonalSavingEntryType;
      amount: number;
      note: string;
    }
  ) => Promise<MutationResult>;
  onDeletePersonalEntry: (id: string, confirmText: string) => Promise<MutationResult>;
}

const PARTICLE_VECTORS = [
  { x: -110, y: -70, rotate: 45, size: 10 },
  { x: -75, y: -105, rotate: 120, size: 8 },
  { x: -20, y: -120, rotate: 20, size: 11 },
  { x: 30, y: -115, rotate: 75, size: 9 },
  { x: 90, y: -95, rotate: 140, size: 10 },
  { x: 120, y: -45, rotate: 50, size: 8 },
  { x: -125, y: 15, rotate: 95, size: 9 },
  { x: 125, y: 20, rotate: 160, size: 10 },
  { x: -85, y: 75, rotate: 30, size: 8 },
  { x: 85, y: 70, rotate: 110, size: 9 },
  { x: -30, y: 95, rotate: 65, size: 7 },
  { x: 40, y: 90, rotate: 15, size: 8 },
];

export const SavingsView: React.FC<SavingsViewProps> = ({
  theme,
  activeUser,
  currentUid,
  activeTab,
  onTabChange,
  profiles,
  transactions,
  goals,
  contributions,
  personalSavings,
  personalSavingEntries,
  onAddGoal,
  onUpdateGoal,
  onDeleteGoal,
  onAddContribution,
  onUpdateContribution,
  onDeleteContribution,
  onAddPersonalAccount,
  onUpdatePersonalAccount,
  onDeletePersonalAccount,
  onAddPersonalEntry,
  onUpdatePersonalEntry,
  onDeletePersonalEntry,
}) => {
  const user1 = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2 = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';

  // Goal Create/Edit Modal state
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTargetInput, setGoalTargetInput] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalBusy, setGoalBusy] = useState(false);

  // Deposit / Edit Contribution Modal state
  const [depositGoal, setDepositGoal] = useState<SavingsGoal | null>(null);
  const [editingContrib, setEditingContrib] = useState<SavingsContribution | null>(null);
  const [contribAmountInput, setContribAmountInput] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribError, setContribError] = useState<string | null>(null);
  const [contribBusy, setContribBusy] = useState(false);

  // Expanded goal histories
  const [expandedGoals, setExpandedGoals] = useState<Record<string, boolean>>({});

  // Confirm delete states
  const [deleteGoalTarget, setDeleteGoalTarget] = useState<SavingsGoal | null>(null);
  const [deleteContribTarget, setDeleteContribTarget] = useState<SavingsContribution | null>(null);

  // Deposit & personal savings animation states
  const [burstEffect, setBurstEffect] = useState<DepositBurstEffect | null>(null);
  const [personalBurstEffect, setPersonalBurstEffect] =
    useState<PersonalBurstEffect | null>(null);

  // Personal Savings Create/Edit Account Modal state
  const [personalAccountModalOpen, setPersonalAccountModalOpen] = useState(false);
  const [editingPersonalAccount, setEditingPersonalAccount] =
    useState<PersonalSavingAccount | null>(null);
  const [personalTitle, setPersonalTitle] = useState('');
  const [personalTargetInput, setPersonalTargetInput] = useState('');
  const [personalAccountError, setPersonalAccountError] = useState<string | null>(null);
  const [personalAccountBusy, setPersonalAccountBusy] = useState(false);

  // Personal Savings Entry (Deposit / Withdraw) Modal state
  const [activePersonalAccount, setActivePersonalAccount] =
    useState<PersonalSavingAccount | null>(null);
  const [editingPersonalEntry, setEditingPersonalEntry] =
    useState<PersonalSavingEntry | null>(null);
  const [personalEntryType, setPersonalEntryType] =
    useState<PersonalSavingEntryType>('deposit');
  const [personalAmountInput, setPersonalAmountInput] = useState('');
  const [personalNote, setPersonalNote] = useState('');
  const [personalEntryError, setPersonalEntryError] = useState<string | null>(null);
  const [personalEntryBusy, setPersonalEntryBusy] = useState(false);

  // Expanded personal account histories & delete targets
  const [expandedPersonal, setExpandedPersonal] = useState<Record<string, boolean>>({});
  const [deletePersonalAccountTarget, setDeletePersonalAccountTarget] =
    useState<PersonalSavingAccount | null>(null);
  const [deletePersonalEntryTarget, setDeletePersonalEntryTarget] =
    useState<PersonalSavingEntry | null>(null);

  useEffect(() => {
    if (!burstEffect) return;
    const timer = setTimeout(() => {
      setBurstEffect(null);
    }, 1850);
    return () => clearTimeout(timer);
  }, [burstEffect]);

  useEffect(() => {
    if (!personalBurstEffect) return;
    const timer = setTimeout(() => {
      setPersonalBurstEffect(null);
    }, 1850);
    return () => clearTimeout(timer);
  }, [personalBurstEffect]);

  const openNewGoalModal = () => {
    setEditingGoal(null);
    setGoalTitle('');
    setGoalTargetInput('');
    setGoalError(null);
    setGoalModalOpen(true);
  };

  const openEditGoalModal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setGoalTitle(goal.title);
    setGoalTargetInput(goal.target_amount.toLocaleString('id-ID'));
    setGoalError(null);
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseNumberInput(goalTargetInput);
    if (!goalTitle.trim()) {
      setGoalError('Nama target wajib diisi.');
      return;
    }
    if (target <= 0) {
      setGoalError('Nominal target harus lebih dari Rp 0.');
      return;
    }

    setGoalBusy(true);
    setGoalError(null);
    const res = editingGoal
      ? await onUpdateGoal(editingGoal.id, { title: goalTitle, target_amount: target })
      : await onAddGoal({ title: goalTitle, target_amount: target });
    setGoalBusy(false);

    if (!res.ok) {
      setGoalError(res.error ?? 'Gagal menyimpan target tabungan.');
      return;
    }
    setGoalModalOpen(false);
  };

  const openDepositModal = (goal: SavingsGoal) => {
    setDepositGoal(goal);
    setEditingContrib(null);
    setContribAmountInput('');
    setContribNote('');
    setContribError(null);
  };

  const openEditContribModal = (goal: SavingsGoal, contrib: SavingsContribution) => {
    setDepositGoal(goal);
    setEditingContrib(contrib);
    setContribAmountInput(contrib.amount.toLocaleString('id-ID'));
    setContribNote(contrib.note);
    setContribError(null);
  };

  const handleSaveContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositGoal) return;
    const amount = parseNumberInput(contribAmountInput);
    if (amount <= 0) {
      setContribError('Nominal setoran harus lebih dari Rp 0.');
      return;
    }

    if (!editingContrib) {
      primeAudio();
    }

    const previousCollected = contributions
      .filter((c) => c.goal_id === depositGoal.id)
      .reduce((acc, c) => acc + c.amount, 0);

    setContribBusy(true);
    setContribError(null);

    const res = editingContrib
      ? await onUpdateContribution(editingContrib.id, {
          user_id: editingContrib.user_id,
          amount,
          note: contribNote,
        })
      : await onAddContribution({
          goal_id: depositGoal.id,
          user_id: activeUser,
          amount,
          note: contribNote,
        });

    setContribBusy(false);

    if (!res.ok) {
      // Keep modal open and input intact
      setContribError(res.error ?? 'Gagal menyimpan setoran.');
      return;
    }

    if (!editingContrib) {
      const nextTotal = previousCollected + amount;
      const reachedTarget =
        previousCollected < depositGoal.target_amount &&
        nextTotal >= depositGoal.target_amount;
      if (reachedTarget) {
        playGoalCompleteSound();
      } else {
        playSavingsDepositSound();
      }
      setBurstEffect({
        goalId: depositGoal.id,
        addedAmount: amount,
        reachedTarget,
        timestamp: Date.now(),
      });
    }

    setDepositGoal(null);
    setEditingContrib(null);
  };

  const openNewPersonalAccountModal = () => {
    setEditingPersonalAccount(null);
    setPersonalTitle('');
    setPersonalTargetInput('');
    setPersonalAccountError(null);
    setPersonalAccountModalOpen(true);
  };

  const openEditPersonalAccountModal = (account: PersonalSavingAccount) => {
    setEditingPersonalAccount(account);
    setPersonalTitle(account.title);
    setPersonalTargetInput(
      account.target_amount > 0 ? account.target_amount.toLocaleString('id-ID') : ''
    );
    setPersonalAccountError(null);
    setPersonalAccountModalOpen(true);
  };

  const handleSavePersonalAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personalTitle.trim()) {
      setPersonalAccountError('Nama tabungan pribadi wajib diisi.');
      return;
    }
    const target = personalTargetInput.trim() ? parseNumberInput(personalTargetInput) : 0;

    setPersonalAccountBusy(true);
    setPersonalAccountError(null);
    const res = editingPersonalAccount
      ? await onUpdatePersonalAccount(editingPersonalAccount.id, {
          title: personalTitle,
          target_amount: target,
        })
      : await onAddPersonalAccount({
          title: personalTitle,
          target_amount: target,
        });
    setPersonalAccountBusy(false);

    if (!res.ok) {
      setPersonalAccountError(res.error ?? 'Gagal menyimpan tabungan pribadi.');
      return;
    }
    setPersonalAccountModalOpen(false);
  };

  const openPersonalEntryModal = (
    account: PersonalSavingAccount,
    entryType: PersonalSavingEntryType
  ) => {
    setActivePersonalAccount(account);
    setEditingPersonalEntry(null);
    setPersonalEntryType(entryType);
    setPersonalAmountInput('');
    setPersonalNote('');
    setPersonalEntryError(null);
  };

  const openEditPersonalEntryModal = (
    account: PersonalSavingAccount,
    entry: PersonalSavingEntry
  ) => {
    setActivePersonalAccount(account);
    setEditingPersonalEntry(entry);
    setPersonalEntryType(entry.entry_type);
    setPersonalAmountInput(entry.amount.toLocaleString('id-ID'));
    setPersonalNote(entry.note);
    setPersonalEntryError(null);
  };

  const handleSavePersonalEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePersonalAccount) return;
    const amount = parseNumberInput(personalAmountInput);
    if (amount <= 0) {
      setPersonalEntryError('Nominal harus lebih dari Rp 0.');
      return;
    }

    const previousBalance = personalSavingEntries
      .filter(
        (entry) =>
          entry.account_id === activePersonalAccount.id &&
          entry.id !== editingPersonalEntry?.id
      )
      .reduce(
        (acc, entry) => acc + (entry.entry_type === 'withdraw' ? -entry.amount : entry.amount),
        0
      );
    const nextBalance =
      personalEntryType === 'deposit'
        ? previousBalance + amount
        : previousBalance - amount;

    if (personalEntryType === 'withdraw' && nextBalance < 0) {
      setPersonalEntryError('Nominal pengurangan melebihi saldo tabungan pribadi saat ini.');
      return;
    }

    if (!editingPersonalEntry) {
      primeAudio();
    }

    setPersonalEntryBusy(true);
    setPersonalEntryError(null);

    const res = editingPersonalEntry
      ? await onUpdatePersonalEntry(editingPersonalEntry.id, {
          entry_type: personalEntryType,
          amount,
          note: personalNote,
        })
      : await onAddPersonalEntry({
          account_id: activePersonalAccount.id,
          entry_type: personalEntryType,
          amount,
          note: personalNote,
        });

    setPersonalEntryBusy(false);

    if (!res.ok) {
      setPersonalEntryError(res.error ?? 'Gagal menyimpan mutasi saldo pribadi.');
      return;
    }

    if (!editingPersonalEntry) {
      const reachedTarget =
        personalEntryType === 'deposit' &&
        activePersonalAccount.target_amount > 0 &&
        previousBalance < activePersonalAccount.target_amount &&
        nextBalance >= activePersonalAccount.target_amount;

      if (personalEntryType === 'deposit') {
        if (reachedTarget) {
          playGoalCompleteSound();
        } else {
          playSavingsDepositSound();
        }
      } else {
        playSavingsWithdrawSound();
      }

      setPersonalBurstEffect({
        accountId: activePersonalAccount.id,
        entryType: personalEntryType,
        amount,
        reachedTarget,
        timestamp: Date.now(),
      });
    }

    setActivePersonalAccount(null);
    setEditingPersonalEntry(null);
  };

  const personalTotalsByUser = {
    user_1: Math.max(
      0,
      personalSavingEntries
        .filter((e) => e.user_id === 'user_1')
        .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0)
    ),
    user_2: Math.max(
      0,
      personalSavingEntries
        .filter((e) => e.user_id === 'user_2')
        .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0)
    ),
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            {activeTab === 'shared' ? 'Tabungan Bersama' : 'Tabungan Pribadi'}
          </h1>
          <p className="text-sm text-[var(--dk-text-subtle)] mt-0.5">
            {activeTab === 'shared'
              ? 'Pantau progres target berdua dan kontribusi masing-masing pengguna'
              : 'Saldo & riwayat pribadi tetap terlihat rekan, tetapi hanya pemilik yang bisa mengubah'}
          </p>
        </div>

        <button
          type="button"
          onClick={
            activeTab === 'shared' ? openNewGoalModal : openNewPersonalAccountModal
          }
          className="dk-tactile w-full sm:w-auto h-12 px-5 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
          style={{ background: theme.gradient }}
        >
          <Plus className="w-4 h-4" />
          <span>{activeTab === 'shared' ? 'Target Baru' : 'Tabungan Pribadi Baru'}</span>
        </button>
      </div>

      {/* Mode Switcher: Tabungan Bersama vs Tabungan Pribadi */}
      <div
        role="tablist"
        aria-label="Jenis tabungan"
        className="dk-surface border border-[var(--dk-border)] rounded-2xl p-1.5 grid grid-cols-2 gap-1.5 max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'shared'}
          onClick={() => onTabChange('shared')}
          className={`dk-tactile h-10 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeTab === 'shared'
              ? 'text-white shadow-sm'
              : 'text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)]'
          }`}
          style={activeTab === 'shared' ? { background: theme.gradient } : undefined}
        >
          <PiggyBank className="w-4 h-4 shrink-0" />
          <span>Bersama ({goals.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'personal'}
          onClick={() => onTabChange('personal')}
          className={`dk-tactile h-10 px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeTab === 'personal'
              ? 'text-white shadow-sm'
              : 'text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)]'
          }`}
          style={activeTab === 'personal' ? { background: theme.gradient } : undefined}
        >
          <Lock className="w-4 h-4 shrink-0" />
          <span>Pribadi ({personalSavings.length})</span>
        </button>
      </div>

      {activeTab === 'shared' && goals.length === 0 ? (
        <div className="dk-surface border border-[var(--dk-border)] rounded-3xl p-10 text-center">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white mb-4"
            style={{ background: theme.gradient }}
          >
            <PiggyBank className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold">Belum Ada Target Tabungan</h2>
          <p className="text-sm text-[var(--dk-text-subtle)] mt-1.5 max-w-md mx-auto">
            Buat target bersama seperti Dana Darurat, Liburan, atau DP Rumah untuk mulai menabung berdua.
          </p>
          <button
            type="button"
            onClick={openNewGoalModal}
            className="dk-tactile mt-5 h-11 px-6 rounded-2xl text-white text-sm font-semibold cursor-pointer"
            style={{ background: theme.gradient }}
          >
            Buat Target Tabungan
          </button>
        </div>
      ) : activeTab === 'shared' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {goals.map((goal) => {
            const goalContribs = contributions.filter((c) => c.goal_id === goal.id);
            const collected = goalContribs.reduce((acc, c) => acc + c.amount, 0);
            const u1Total = goalContribs
              .filter((c) => c.user_id === 'user_1')
              .reduce((acc, c) => acc + c.amount, 0);
            const u2Total = goalContribs
              .filter((c) => c.user_id === 'user_2')
              .reduce((acc, c) => acc + c.amount, 0);

            const pct =
              collected >= goal.target_amount
                ? 100
                : Math.min(99, Math.floor((collected / goal.target_amount) * 100));
            const u1Pct = collected > 0 ? Math.round((u1Total / collected) * 100) : 0;
            const u2Pct = collected > 0 ? 100 - u1Pct : 0;
            const remaining = Math.max(0, goal.target_amount - collected);
            const etaLabel = estimateGoalEta(goalContribs, remaining);
            const isExpanded = Boolean(expandedGoals[goal.id]);
            const isBursting = burstEffect?.goalId === goal.id;

            return (
              <article
                key={goal.id}
                className="relative dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 overflow-visible transition-shadow duration-300"
              >
                {/* 100% Target Reached Geometric Particle Burst */}
                <AnimatePresence>
                  {isBursting && burstEffect.reachedTarget && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
                    >
                      {PARTICLE_VECTORS.map((vec, idx) => (
                        <motion.span
                          key={`${burstEffect.timestamp}-${idx}`}
                          initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
                          animate={{
                            x: vec.x,
                            y: vec.y,
                            scale: [0.6, 1.15, 0],
                            opacity: [1, 1, 0],
                            rotate: vec.rotate,
                          }}
                          transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute rounded-sm"
                          style={{
                            width: vec.size,
                            height: vec.size,
                            background: idx % 2 === 0 ? theme.from : theme.to,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </AnimatePresence>

                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold tracking-tight truncate">
                      {goal.title}
                    </h2>
                    <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5">
                      {etaLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditGoalModal(goal)}
                      aria-label="Edit target tabungan"
                      className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)] cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteGoalTarget(goal)}
                      aria-label="Hapus target tabungan"
                      className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Animated Balance + Floating +Rp Badge */}
                <div className="relative mt-4 flex items-baseline justify-between gap-2">
                  <div>
                    <AnimatedNumber
                      value={collected}
                      formatter={(val) => formatRupiah(Math.round(val))}
                      className="text-2xl sm:text-3xl font-extrabold font-mono-num"
                    />
                    <span className="block text-xs text-[var(--dk-text-subtle)] font-mono-num mt-0.5">
                      dari target {formatRupiah(goal.target_amount)}
                    </span>
                  </div>

                  <AnimatedNumber
                    value={pct}
                    formatter={(val) => `${Math.round(val)}%`}
                    className="text-xl font-extrabold font-mono-num"
                  />

                  {isBursting && (
                    <span
                      key={burstEffect.timestamp}
                      className="dk-float-badge absolute right-0 -top-6 px-3 py-1 rounded-xl text-white text-xs font-bold font-mono-num shadow-md pointer-events-none"
                      style={{ background: theme.gradient }}
                    >
                      +{formatRupiah(burstEffect.addedAmount)}
                    </span>
                  )}
                </div>

                {/* Progress bar with shimmer & surge */}
                <div className="mt-3 h-3.5 rounded-full bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] overflow-hidden">
                  <div
                    className={`dk-shimmer-bar h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isBursting ? 'is-surging' : ''
                    }`}
                    style={{
                      width: `${pct}%`,
                      background: theme.gradient,
                    }}
                  />
                </div>

                {/* Per-user contribution breakdown */}
                <div className="mt-4 pt-4 border-t border-[var(--dk-border)] grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5 text-[var(--dk-text-subtle)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: theme.from }}
                      />
                      <span className="truncate font-medium">{user1}</span>
                      <span className="font-mono-num">({u1Pct}%)</span>
                    </div>
                    <p className="font-bold font-mono-num text-sm mt-1">
                      {formatRupiah(u1Total)}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-[var(--dk-text-subtle)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: theme.to }}
                      />
                      <span className="truncate font-medium">{user2}</span>
                      <span className="font-mono-num">({u2Pct}%)</span>
                    </div>
                    <p className="font-bold font-mono-num text-sm mt-1">
                      {formatRupiah(u2Total)}
                    </p>
                  </div>
                </div>

                {/* Actions row */}
                <div className="mt-5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDepositModal(goal)}
                    className="dk-tactile flex-1 h-11 px-3 sm:px-4 rounded-xl text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm cursor-pointer whitespace-nowrap"
                    style={{ background: theme.gradient }}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Setor Tabungan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGoals((prev) => ({
                        ...prev,
                        [goal.id]: !prev[goal.id],
                      }))
                    }
                    className="dk-tactile h-11 px-3 sm:px-3.5 rounded-xl border border-[var(--dk-border)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[var(--dk-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Riwayat ({goalContribs.length})</span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Contribution history inside goal */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-4 pt-4 border-t border-[var(--dk-border)] space-y-2.5">
                        {goalContribs.length === 0 ? (
                          <p className="text-xs text-[var(--dk-text-subtle)] text-center py-3">
                            Belum ada riwayat setoran untuk target ini.
                          </p>
                        ) : (
                          goalContribs.map((c) => {
                            const ownerName = c.user_id === 'user_1' ? user1 : user2;
                            return (
                              <div
                                key={c.id}
                                className="flex items-center justify-between gap-2 py-2 border-b last:border-b-0 border-[var(--dk-border)]"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">
                                    {ownerName}
                                    {c.note ? ` · ${c.note}` : ''}
                                  </p>
                                  <p className="text-[11px] text-[var(--dk-text-subtle)]">
                                    {formatDateId(c.created_at)}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-xs font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                                    +{formatRupiah(c.amount)}
                                  </span>
                                  {c.user_id === activeUser &&
                                    (!c.authorUid || !currentUid || c.authorUid === currentUid) && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openEditContribModal(goal, c)}
                                        aria-label="Edit setoran"
                                        className="dk-tactile w-10 h-10 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-[var(--dk-text-muted)] hover:bg-[var(--dk-bg-alt)] cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteContribTarget(c)}
                                        aria-label="Hapus setoran"
                                        className="dk-tactile w-10 h-10 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Personal Savings Section (Owner writable, Partner read-only) */}
      {activeTab === 'personal' && (
        <div className="space-y-5">
          {/* Per-user Personal Savings Total Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                { id: 'user_1' as UserId, name: user1, total: personalTotalsByUser.user_1 },
                { id: 'user_2' as UserId, name: user2, total: personalTotalsByUser.user_2 },
              ]
            ).map((u) => {
              const isSelf = activeUser === u.id;
              return (
                <div
                  key={u.id}
                  className="dk-surface border border-[var(--dk-border)] rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: u.id === 'user_1' ? theme.from : theme.to }}
                      />
                      <span className="font-semibold text-[var(--dk-text)] truncate">
                        Tabungan {u.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {!isSelf && <Eye className="w-3 h-3" />}
                        {isSelf ? 'Anda' : 'Hanya Lihat'}
                      </span>
                    </div>
                    <p className="text-xl sm:text-2xl font-extrabold font-mono-num mt-1">
                      <AnimatedNumber
                        value={u.total}
                        formatter={(val) => formatRupiah(Math.round(val))}
                      />
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {personalSavings.length === 0 ? (
            <div className="dk-surface border border-[var(--dk-border)] rounded-3xl p-10 text-center">
              <div
                className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white mb-4"
                style={{ background: theme.gradient }}
              >
                <Lock className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold">Belum Ada Tabungan Pribadi</h2>
              <p className="text-sm text-[var(--dk-text-subtle)] mt-1.5 max-w-md mx-auto">
                Buat kantong tabungan pribadi Anda. Rekan dapat melihat jumlah saldo dan riwayatnya secara transparan tanpa bisa menambah atau mengurangi saldo Anda.
              </p>
              <button
                type="button"
                onClick={openNewPersonalAccountModal}
                className="dk-tactile mt-5 h-11 px-6 rounded-2xl text-white text-sm font-semibold cursor-pointer"
                style={{ background: theme.gradient }}
              >
                Buat Tabungan Pribadi
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {personalSavings.map((account) => {
                const accountEntries = personalSavingEntries.filter(
                  (e) => e.account_id === account.id
                );
                const totalIn = accountEntries
                  .filter((e) => e.entry_type === 'deposit')
                  .reduce((acc, e) => acc + e.amount, 0);
                const totalOut = accountEntries
                  .filter((e) => e.entry_type === 'withdraw')
                  .reduce((acc, e) => acc + e.amount, 0);
                const balance = Math.max(0, totalIn - totalOut);
                const hasTarget = account.target_amount > 0;
                const pct = hasTarget
                  ? balance >= account.target_amount
                    ? 100
                    : Math.min(99, Math.floor((balance / account.target_amount) * 100))
                  : 0;

                const ownerName = account.user_id === 'user_1' ? user1 : user2;
                const isOwner = Boolean(currentUid && account.ownerUid === currentUid);
                const isExpanded = Boolean(expandedPersonal[account.id]);
                const isPersonalBursting = personalBurstEffect?.accountId === account.id;

                return (
                  <article
                    key={account.id}
                    className={`relative dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 overflow-visible transition-shadow duration-300 ${
                      isPersonalBursting ? 'dk-card-pulse' : ''
                    }`}
                  >
                    {/* 100% Personal Target Reached Geometric Particle Burst */}
                    <AnimatePresence>
                      {isPersonalBursting && personalBurstEffect.reachedTarget && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
                        >
                          {PARTICLE_VECTORS.map((vec, idx) => (
                            <motion.span
                              key={`${personalBurstEffect.timestamp}-${idx}`}
                              initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
                              animate={{
                                x: vec.x,
                                y: vec.y,
                                scale: [0.6, 1.15, 0],
                                opacity: [1, 1, 0],
                                rotate: vec.rotate,
                              }}
                              transition={{ duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute rounded-sm"
                              style={{
                                width: vec.size,
                                height: vec.size,
                                background: idx % 2 === 0 ? theme.from : theme.to,
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </AnimatePresence>

                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-[var(--dk-text-subtle)] mb-1">
                          {isOwner ? (
                            <span className="font-semibold" style={{ color: theme.from }}>
                              Milik Anda ({ownerName})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium">
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>Milik {ownerName} · Hanya Lihat</span>
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-bold tracking-tight truncate">
                          {account.title}
                        </h2>
                      </div>

                      {isOwner && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditPersonalAccountModal(account)}
                            aria-label="Edit tabungan pribadi"
                            className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-[var(--dk-text-muted)] hover:bg-[var(--dk-surface-hover)] cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletePersonalAccountTarget(account)}
                            aria-label="Hapus tabungan pribadi"
                            className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="relative mt-4 flex items-baseline justify-between gap-2">
                      <div>
                        <AnimatedNumber
                          value={balance}
                          formatter={(val) => formatRupiah(Math.round(val))}
                          className="text-2xl sm:text-3xl font-extrabold font-mono-num"
                        />
                        <span className="block text-xs text-[var(--dk-text-subtle)] font-mono-num mt-0.5">
                          {hasTarget
                            ? `dari target ${formatRupiah(account.target_amount)}`
                            : 'Saldo tabungan pribadi aktif'}
                        </span>
                      </div>

                      {hasTarget && (
                        <AnimatedNumber
                          value={pct}
                          formatter={(val) => `${Math.round(val)}%`}
                          className="text-xl font-extrabold font-mono-num"
                        />
                      )}

                      {isPersonalBursting && personalBurstEffect && (
                        <span
                          key={personalBurstEffect.timestamp}
                          className={`dk-float-badge absolute right-0 -top-6 px-3 py-1 rounded-xl text-white text-xs font-bold font-mono-num shadow-md pointer-events-none ${
                            personalBurstEffect.entryType === 'withdraw' ? 'bg-amber-600' : ''
                          }`}
                          style={
                            personalBurstEffect.entryType === 'deposit'
                              ? { background: theme.gradient }
                              : undefined
                          }
                        >
                          {personalBurstEffect.entryType === 'deposit'
                            ? `+${formatRupiah(personalBurstEffect.amount)}`
                            : `-${formatRupiah(personalBurstEffect.amount)} · +Dompet`}
                        </span>
                      )}
                    </div>

                    {hasTarget && (
                      <div className="mt-3 h-3 rounded-full bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] overflow-hidden">
                        <div
                          className={`dk-shimmer-bar h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isPersonalBursting ? 'is-surging' : ''
                          }`}
                          style={{
                            width: `${pct}%`,
                            background: theme.gradient,
                          }}
                        />
                      </div>
                    )}

                    <div className="mt-4 pt-4 border-t border-[var(--dk-border)] grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-1.5 text-[var(--dk-text-subtle)]">
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Total Masuk</span>
                        </div>
                        <p className="font-bold font-mono-num text-sm text-emerald-600 dark:text-emerald-400 mt-1">
                          {formatRupiah(totalIn)}
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-[var(--dk-text-subtle)]">
                          <ArrowUpRight className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span>Total Keluar</span>
                        </div>
                        <p className="font-bold font-mono-num text-sm text-red-600 dark:text-red-400 mt-1">
                          {formatRupiah(totalOut)}
                        </p>
                      </div>
                    </div>

                    {!isOwner && (
                      <div className="mt-4 px-3 py-2 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] text-[11px] text-[var(--dk-text-subtle)] flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Mode lihat saja — hanya {ownerName} yang dapat menambah atau mengurangi saldo.
                        </span>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => openPersonalEntryModal(account, 'deposit')}
                            className="dk-tactile flex-1 min-w-[115px] h-11 px-3 rounded-xl text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                            style={{ background: theme.gradient }}
                          >
                            <Plus className="w-4 h-4 shrink-0" />
                            <span>Tambah</span>
                          </button>
                          <button
                            type="button"
                            disabled={balance <= 0}
                            onClick={() => openPersonalEntryModal(account, 'withdraw')}
                            className="dk-tactile flex-1 min-w-[115px] h-11 px-3 rounded-xl border border-[var(--dk-border)] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-[var(--dk-surface-hover)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            <Minus className="w-4 h-4 shrink-0" />
                            <span>Kurangi</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPersonal((prev) => ({
                            ...prev,
                            [account.id]: !prev[account.id],
                          }))
                        }
                        className={`dk-tactile h-11 px-3.5 rounded-xl border border-[var(--dk-border)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[var(--dk-surface-hover)] cursor-pointer whitespace-nowrap ${
                          isOwner ? 'shrink-0' : 'w-full'
                        }`}
                      >
                        <span>Riwayat ({accountEntries.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="mt-4 pt-4 border-t border-[var(--dk-border)] space-y-2.5">
                            {accountEntries.length === 0 ? (
                              <p className="text-xs text-[var(--dk-text-subtle)] text-center py-3">
                                Belum ada riwayat mutasi saldo tabungan pribadi.
                              </p>
                            ) : (
                              accountEntries.map((entry) => {
                                const isDeposit = entry.entry_type === 'deposit';
                                const canMutateEntry =
                                  isOwner &&
                                  Boolean(currentUid && entry.authorUid === currentUid);
                                return (
                                  <div
                                    key={entry.id}
                                    className="flex items-center justify-between gap-2 py-2 border-b last:border-b-0 border-[var(--dk-border)]"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold truncate">
                                        {isDeposit ? 'Tambah Saldo' : 'Kurangi Saldo'}
                                        {entry.note ? ` · ${entry.note}` : ''}
                                      </p>
                                      <p className="text-[11px] text-[var(--dk-text-subtle)]">
                                        {formatDateId(entry.created_at)}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={`text-xs font-bold font-mono-num ${
                                          isDeposit
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-red-600 dark:text-red-400'
                                        }`}
                                      >
                                        {isDeposit ? '+' : '-'}
                                        {formatRupiah(entry.amount)}
                                      </span>
                                      {canMutateEntry && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openEditPersonalEntryModal(account, entry)
                                            }
                                            aria-label="Edit riwayat tabungan pribadi"
                                            className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-[var(--dk-text-muted)] hover:bg-[var(--dk-bg-alt)] cursor-pointer"
                                          >
                                            <Pencil className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setDeletePersonalEntryTarget(entry)}
                                            aria-label="Hapus riwayat tabungan pribadi"
                                            className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Goal Create / Edit Modal */}
      <AnimatePresence>
        {goalModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setGoalModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5" aria-hidden="true" />
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold">
                  {editingGoal ? 'Edit Target Tabungan' : 'Target Tabungan Baru'}
                </h2>
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  aria-label="Tutup"
                  className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveGoal} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Nama Target
                  </label>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="Contoh: Dana Darurat, Liburan Bali"
                    maxLength={80}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Nominal Target (Rupiah)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dk-text-subtle)]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={goalTargetInput}
                      onChange={(e) => setGoalTargetInput(formatNumberInput(e.target.value))}
                      placeholder="10.000.000"
                      className="w-full h-12 pl-11 pr-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-base font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                {goalError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium">
                    {goalError}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setGoalModalOpen(false)}
                    className="dk-tactile h-11 px-4 rounded-xl border border-[var(--dk-border)] text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={goalBusy}
                    className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    style={{ background: theme.gradient }}
                  >
                    {goalBusy ? 'Menyimpan...' : 'Simpan Target'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Deposit / Edit Contribution Modal */}
      <AnimatePresence>
        {depositGoal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setDepositGoal(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5" aria-hidden="true" />
              <div className="flex items-center justify-between mb-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold truncate">
                    {editingContrib ? 'Edit Setoran' : 'Setor Tabungan'}
                  </h2>
                  <p className="text-xs text-[var(--dk-text-subtle)] truncate">
                    Target: {depositGoal.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDepositGoal(null)}
                  aria-label="Tutup"
                  className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveContribution} className="space-y-4">
                {(() => {
                  const now = new Date();
                  const curMonth = now.getMonth();
                  const curYear = now.getFullYear();
                  const targetUid = editingContrib ? editingContrib.user_id : activeUser;
                  const targetName = targetUid === 'user_1' ? user1 : user2;
                  const uTx = transactions.filter((t) => {
                    const k = getMonthYearKey(t.transaction_date);
                    return t.user_id === targetUid && k?.month === curMonth && k?.year === curYear;
                  });
                  const uIncome = uTx
                    .filter((t) => t.type === 'income')
                    .reduce((acc, t) => acc + t.amount, 0);
                  const uExpense = uTx
                    .filter((t) => t.type === 'expense')
                    .reduce((acc, t) => acc + t.amount, 0);
                  const uSharedSaved = contributions
                    .filter((c) => {
                      const k = getMonthYearKey(c.created_at);
                      return (
                        c.user_id === targetUid &&
                        k?.month === curMonth &&
                        k?.year === curYear &&
                        c.id !== editingContrib?.id
                      );
                    })
                    .reduce((acc, c) => acc + c.amount, 0);
                  const uPersonalSaved = personalSavingEntries
                    .filter((p) => {
                      const k = getMonthYearKey(p.created_at);
                      return (
                        p.user_id === targetUid &&
                        k?.month === curMonth &&
                        k?.year === curYear
                      );
                    })
                    .reduce(
                      (acc, p) => acc + (p.entry_type === 'withdraw' ? -p.amount : p.amount),
                      0
                    );
                  const availableBalance = uIncome - uExpense - (uSharedSaved + uPersonalSaved);
                  const typedAmount = parseNumberInput(contribAmountInput);
                  const remainingAfterDeposit = availableBalance - typedAmount;

                  return (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] text-xs space-y-1">
                      <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                        <span>Penyetor</span>
                        <strong className="text-[var(--dk-text)]">{targetName}</strong>
                      </div>
                      <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                        <span>Sisa saldo bulan ini</span>
                        <strong className="font-mono-num text-[var(--dk-text)]">
                          {formatRupiah(availableBalance)}
                        </strong>
                      </div>
                      {typedAmount > 0 && (
                        <div className="flex items-center justify-between pt-1 border-t border-[var(--dk-border)] text-[var(--dk-text-subtle)]">
                          <span>Saldo setelah setor</span>
                          <strong
                            className={`font-mono-num ${
                              remainingAfterDeposit < 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {formatRupiah(remainingAfterDeposit)}
                          </strong>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Nominal Setoran (Rupiah)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dk-text-subtle)]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={contribAmountInput}
                      onChange={(e) => setContribAmountInput(formatNumberInput(e.target.value))}
                      placeholder="500.000"
                      className="w-full h-12 pl-11 pr-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-lg font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={contribNote}
                    onChange={(e) => setContribNote(e.target.value)}
                    placeholder="Contoh: Sisihan gaji bulan ini"
                    maxLength={100}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                {contribError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium">
                    {contribError}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setDepositGoal(null)}
                    className="dk-tactile h-11 px-4 rounded-xl border border-[var(--dk-border)] text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={contribBusy}
                    className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    style={{ background: theme.gradient }}
                  >
                    {contribBusy
                      ? 'Menyimpan...'
                      : editingContrib
                      ? 'Simpan Perubahan'
                      : 'Setor Sekarang'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Goal Confirmation with mandatory 'hapus' input */}
      <DeleteConfirmModal
        open={Boolean(deleteGoalTarget)}
        title="Hapus Target Tabungan?"
        itemTitle={deleteGoalTarget?.title ?? ''}
        amountLabel={deleteGoalTarget ? formatRupiah(deleteGoalTarget.target_amount) : undefined}
        warningText="Target ini beserta seluruh riwayat setorannya di Room aktif akan dihapus permanen."
        onCancel={() => setDeleteGoalTarget(null)}
        onConfirm={async (confirmText) => {
          if (!deleteGoalTarget) return { ok: false, error: 'Target tidak ditemukan.' };
          return onDeleteGoal(deleteGoalTarget.id, confirmText);
        }}
      />

      {/* Delete Contribution Confirmation with mandatory 'hapus' input */}
      <DeleteConfirmModal
        open={Boolean(deleteContribTarget)}
        title="Hapus Setoran Tabungan?"
        itemTitle={
          deleteContribTarget
            ? `${deleteContribTarget.user_id === 'user_1' ? user1 : user2}${
                deleteContribTarget.note ? ` · ${deleteContribTarget.note}` : ''
              }`
            : ''
        }
        itemMeta={deleteContribTarget ? formatDateId(deleteContribTarget.created_at) : undefined}
        amountLabel={
          deleteContribTarget ? `+${formatRupiah(deleteContribTarget.amount)}` : undefined
        }
        warningText="Setoran ini akan dihapus permanen, lalu sisa saldo dan progres target tabungan akan dihitung ulang otomatis."
        onCancel={() => setDeleteContribTarget(null)}
        onConfirm={async (confirmText) => {
          if (!deleteContribTarget) return { ok: false, error: 'Setoran tidak ditemukan.' };
          return onDeleteContribution(deleteContribTarget.id, confirmText);
        }}
      />

      {/* Personal Saving Account Create / Edit Modal */}
      <AnimatePresence>
        {personalAccountModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setPersonalAccountModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5" aria-hidden="true" />
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold">
                  {editingPersonalAccount ? 'Edit Tabungan Pribadi' : 'Tabungan Pribadi Baru'}
                </h2>
                <button
                  type="button"
                  onClick={() => setPersonalAccountModalOpen(false)}
                  aria-label="Tutup"
                  className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSavePersonalAccount} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Nama Tabungan Pribadi
                  </label>
                  <input
                    type="text"
                    value={personalTitle}
                    onChange={(e) => setPersonalTitle(e.target.value)}
                    placeholder="Contoh: Dana Pribadi, Tabungan Gadget"
                    maxLength={80}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Target Nominal (Opsional)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dk-text-subtle)]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={personalTargetInput}
                      onChange={(e) => setPersonalTargetInput(formatNumberInput(e.target.value))}
                      placeholder="Kosongkan jika tanpa target"
                      className="w-full h-12 pl-11 pr-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-base font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                {personalAccountError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium">
                    {personalAccountError}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setPersonalAccountModalOpen(false)}
                    className="dk-tactile h-11 px-4 rounded-xl border border-[var(--dk-border)] text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={personalAccountBusy}
                    className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    style={{ background: theme.gradient }}
                  >
                    {personalAccountBusy ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Personal Saving Deposit / Withdraw / Edit Entry Modal */}
      <AnimatePresence>
        {activePersonalAccount && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => {
              setActivePersonalAccount(null);
              setEditingPersonalEntry(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md dk-surface border border-[var(--dk-border)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] overflow-y-auto"
            >
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--dk-border)] mx-auto mb-3.5" aria-hidden="true" />
              <div className="flex items-center justify-between mb-4">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold truncate">
                    {editingPersonalEntry
                      ? 'Edit Mutasi Saldo'
                      : personalEntryType === 'deposit'
                      ? 'Tambah Saldo Pribadi'
                      : 'Kurangi Saldo Pribadi'}
                  </h2>
                  <p className="text-xs text-[var(--dk-text-subtle)] truncate">
                    {activePersonalAccount.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActivePersonalAccount(null);
                    setEditingPersonalEntry(null);
                  }}
                  aria-label="Tutup"
                  className="dk-tactile w-9 h-9 rounded-xl border border-[var(--dk-border)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSavePersonalEntry} className="space-y-4">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)]">
                  <button
                    type="button"
                    onClick={() => setPersonalEntryType('deposit')}
                    className={`dk-tactile h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      personalEntryType === 'deposit'
                        ? 'bg-emerald-500 text-white shadow-sm'
                        : 'text-[var(--dk-text-muted)]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Saldo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonalEntryType('withdraw')}
                    className={`dk-tactile h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      personalEntryType === 'withdraw'
                        ? 'bg-red-500 text-white shadow-sm'
                        : 'text-[var(--dk-text-muted)]'
                    }`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Kurangi Saldo</span>
                  </button>
                </div>

                {(() => {
                  const baseBalance = personalSavingEntries
                    .filter(
                      (e) =>
                        e.account_id === activePersonalAccount.id &&
                        e.id !== editingPersonalEntry?.id
                    )
                    .reduce(
                      (acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount),
                      0
                    );
                  const typedAmount = parseNumberInput(personalAmountInput);
                  const nextBalance =
                    personalEntryType === 'deposit'
                      ? baseBalance + typedAmount
                      : baseBalance - typedAmount;

                  const now = new Date();
                  const curMonth = now.getMonth();
                  const curYear = now.getFullYear();
                  const ownerUid = activePersonalAccount.user_id;
                  const uTx = transactions.filter((t) => {
                    const k = getMonthYearKey(t.transaction_date);
                    return t.user_id === ownerUid && k?.month === curMonth && k?.year === curYear;
                  });
                  const uIncome = uTx
                    .filter((t) => t.type === 'income')
                    .reduce((acc, t) => acc + t.amount, 0);
                  const uExpense = uTx
                    .filter((t) => t.type === 'expense')
                    .reduce((acc, t) => acc + t.amount, 0);
                  const uSharedSaved = contributions
                    .filter((c) => {
                      const k = getMonthYearKey(c.created_at);
                      return c.user_id === ownerUid && k?.month === curMonth && k?.year === curYear;
                    })
                    .reduce((acc, c) => acc + c.amount, 0);
                  const uPersonalSaved = personalSavingEntries
                    .filter((p) => {
                      const k = getMonthYearKey(p.created_at);
                      return (
                        p.user_id === ownerUid &&
                        k?.month === curMonth &&
                        k?.year === curYear &&
                        p.id !== editingPersonalEntry?.id
                      );
                    })
                    .reduce(
                      (acc, p) => acc + (p.entry_type === 'withdraw' ? -p.amount : p.amount),
                      0
                    );
                  const availableWalletBalance =
                    uIncome - uExpense - (uSharedSaved + uPersonalSaved);
                  const nextWalletBalance =
                    personalEntryType === 'deposit'
                      ? availableWalletBalance - typedAmount
                      : availableWalletBalance + typedAmount;

                  return (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                        <span>Saldo tabungan pribadi</span>
                        <strong className="font-mono-num text-[var(--dk-text)]">
                          {formatRupiah(baseBalance)}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                        <span>Sisa saldo dompet bulan ini</span>
                        <strong className="font-mono-num text-[var(--dk-text)]">
                          {formatRupiah(availableWalletBalance)}
                        </strong>
                      </div>
                      {typedAmount > 0 && (
                        <div className="pt-1.5 border-t border-[var(--dk-border)] space-y-1">
                          <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                            <span>Saldo tabungan setelah mutasi</span>
                            <strong
                              className={`font-mono-num ${
                                nextBalance < 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {formatRupiah(nextBalance)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between text-[var(--dk-text-subtle)]">
                            <span>Saldo dompet setelah mutasi</span>
                            <strong
                              className={`font-mono-num ${
                                nextWalletBalance < 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {formatRupiah(nextWalletBalance)}
                            </strong>
                          </div>
                        </div>
                      )}
                      <p className="text-[11px] text-[var(--dk-text-subtle)] pt-0.5">
                        {personalEntryType === 'deposit'
                          ? 'Menambah saldo tabungan pribadi otomatis mengurangi sisa saldo dompet Anda.'
                          : 'Mengurangi saldo tabungan pribadi otomatis menambah kembali ke saldo dompet Anda.'}
                      </p>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Nominal (Rupiah)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[var(--dk-text-subtle)]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={personalAmountInput}
                      onChange={(e) => setPersonalAmountInput(formatNumberInput(e.target.value))}
                      placeholder="250.000"
                      className="w-full h-12 pl-11 pr-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-lg font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--dk-text-muted)] mb-1.5">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={personalNote}
                    onChange={(e) => setPersonalNote(e.target.value)}
                    placeholder={
                      personalEntryType === 'deposit'
                        ? 'Contoh: Bonus lembur'
                        : 'Contoh: Beli perlengkapan pribadi'
                    }
                    maxLength={200}
                    className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                {personalEntryError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-medium">
                    {personalEntryError}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActivePersonalAccount(null);
                      setEditingPersonalEntry(null);
                    }}
                    className="dk-tactile h-11 px-4 rounded-xl border border-[var(--dk-border)] text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={personalEntryBusy}
                    className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    style={{ background: theme.gradient }}
                  >
                    {personalEntryBusy
                      ? 'Menyimpan...'
                      : editingPersonalEntry
                      ? 'Simpan Perubahan'
                      : personalEntryType === 'deposit'
                      ? 'Tambah Saldo'
                      : 'Kurangi Saldo'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Personal Saving Account Confirmation */}
      <DeleteConfirmModal
        open={Boolean(deletePersonalAccountTarget)}
        title="Hapus Tabungan Pribadi?"
        itemTitle={deletePersonalAccountTarget?.title ?? ''}
        warningText="Tabungan pribadi ini beserta seluruh riwayat penambahan dan pengurangan saldonya akan dihapus permanen."
        onCancel={() => setDeletePersonalAccountTarget(null)}
        onConfirm={async (confirmText) => {
          if (!deletePersonalAccountTarget) {
            return { ok: false, error: 'Tabungan pribadi tidak ditemukan.' };
          }
          return onDeletePersonalAccount(deletePersonalAccountTarget.id, confirmText);
        }}
      />

      {/* Delete Personal Saving Entry Confirmation */}
      <DeleteConfirmModal
        open={Boolean(deletePersonalEntryTarget)}
        title="Hapus Riwayat Tabungan Pribadi?"
        itemTitle={
          deletePersonalEntryTarget
            ? `${
                deletePersonalEntryTarget.entry_type === 'deposit'
                  ? 'Tambah Saldo'
                  : 'Kurangi Saldo'
              }${deletePersonalEntryTarget.note ? ` · ${deletePersonalEntryTarget.note}` : ''}`
            : ''
        }
        itemMeta={
          deletePersonalEntryTarget
            ? formatDateId(deletePersonalEntryTarget.created_at)
            : undefined
        }
        amountLabel={
          deletePersonalEntryTarget
            ? `${deletePersonalEntryTarget.entry_type === 'deposit' ? '+' : '-'}${formatRupiah(
                deletePersonalEntryTarget.amount
              )}`
            : undefined
        }
        warningText="Riwayat mutasi ini akan dihapus permanen dan saldo tabungan pribadi Anda akan dihitung ulang."
        onCancel={() => setDeletePersonalEntryTarget(null)}
        onConfirm={async (confirmText) => {
          if (!deletePersonalEntryTarget) {
            return { ok: false, error: 'Riwayat tidak ditemukan.' };
          }
          return onDeletePersonalEntry(deletePersonalEntryTarget.id, confirmText);
        }}
      />
    </div>
  );
};
