import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  DoorOpen,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Palette,
  Sun,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GRADIENT_THEMES,
  GradientTheme,
  MutationResult,
  PersonalSavingEntry,
  SavingsContribution,
  SavingsGoal,
  ThemeId,
  Transaction,
  UserId,
  UserProfile,
} from '../types';
import { exportMonthlyPdf, exportTransactionsCsv } from '../utils/exportReports';
import {
  formatRupiah,
  getMonthYearKey,
  MONTH_NAMES_ID,
} from '../utils/format';
import {
  isSoundEnabled,
  playSavingsDepositSound,
  primeAudio,
  setSoundEnabled,
} from '../utils/soundEffects';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsRecapViewProps {
  theme: GradientTheme;
  themeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  isDark: boolean;
  onToggleDark: () => void;
  storageMode: 'firebase' | 'local';
  userEmail?: string | null;
  onSignOutGoogle?: () => Promise<void>;
  roomCode: string;
  roomName: string;
  onUpdateRoomName: (name: string) => Promise<MutationResult>;
  onRequestLeaveRoom: () => void;
  activeUser: UserId;
  profiles: UserProfile[];
  onUpdateProfileName: (uid: UserId, name: string) => Promise<MutationResult>;
  onUpdatePin: (currentPin: string, newPin: string) => Promise<MutationResult>;
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  personalSavingEntries?: PersonalSavingEntry[];
}

export const SettingsRecapView: React.FC<SettingsRecapViewProps> = ({
  theme,
  themeId,
  onSelectTheme,
  isDark,
  onToggleDark,
  storageMode,
  userEmail,
  onSignOutGoogle,
  roomCode,
  roomName,
  onUpdateRoomName,
  onRequestLeaveRoom,
  activeUser,
  profiles,
  onUpdateProfileName,
  onUpdatePin,
  transactions,
  goals,
  contributions,
  personalSavingEntries = [],
}) => {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [soundOn, setSoundOn] = useState<boolean>(isSoundEnabled);

  const [roomNameDraft, setRoomNameDraft] = useState(roomName);
  const [savingRoomName, setSavingRoomName] = useState(false);
  const [roomNotice, setRoomNotice] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);

  const user1Profile = profiles.find((p) => p.id === 'user_1');
  const user2Profile = profiles.find((p) => p.id === 'user_2');

  const [name1, setName1] = useState(user1Profile?.display_name ?? 'Pengguna 1');
  const [name2, setName2] = useState(user2Profile?.display_name ?? 'Pengguna 2');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingNames, setSavingNames] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  React.useEffect(() => {
    setRoomNameDraft(roomName);
  }, [roomName]);

  React.useEffect(() => {
    if (user1Profile) setName1(user1Profile.display_name);
    if (user2Profile) setName2(user2Profile.display_name);
  }, [user1Profile, user2Profile]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([now.getFullYear()]);
    transactions.forEach((t) => {
      const k = getMonthYearKey(t.transaction_date);
      if (k) years.add(k.year);
    });
    contributions.forEach((c) => {
      const k = getMonthYearKey(c.created_at);
      if (k) years.add(k.year);
    });
    personalSavingEntries.forEach((p) => {
      const k = getMonthYearKey(p.created_at);
      if (k) years.add(k.year);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [transactions, contributions, personalSavingEntries]);

  const monthlyTx = useMemo(
    () =>
      transactions.filter((t) => {
        const k = getMonthYearKey(t.transaction_date);
        return k?.month === selectedMonth && k?.year === selectedYear;
      }),
    [transactions, selectedMonth, selectedYear]
  );

  const monthlyContribs = useMemo(
    () =>
      contributions.filter((c) => {
        const k = getMonthYearKey(c.created_at);
        return k?.month === selectedMonth && k?.year === selectedYear;
      }),
    [contributions, selectedMonth, selectedYear]
  );

  const monthlyPersonalEntries = useMemo(
    () =>
      personalSavingEntries.filter((p) => {
        const k = getMonthYearKey(p.created_at);
        return k?.month === selectedMonth && k?.year === selectedYear;
      }),
    [personalSavingEntries, selectedMonth, selectedYear]
  );

  const recapStats = useMemo(() => {
    const calc = (uid: UserId) => {
      const list = monthlyTx.filter((t) => t.user_id === uid);
      const income = list
        .filter((t) => t.type === 'income')
        .reduce((acc, t) => acc + t.amount, 0);
      const expense = list
        .filter((t) => t.type === 'expense')
        .reduce((acc, t) => acc + t.amount, 0);
      const sharedSaved = monthlyContribs
        .filter((c) => c.user_id === uid)
        .reduce((acc, c) => acc + c.amount, 0);
      const personalSaved = monthlyPersonalEntries
        .filter((p) => p.user_id === uid)
        .reduce((acc, p) => acc + (p.entry_type === 'withdraw' ? -p.amount : p.amount), 0);
      const saved = sharedSaved + personalSaved;
      return { income, expense, saved, balance: income - expense - saved };
    };
    const u1 = calc('user_1');
    const u2 = calc('user_2');
    const totalSavingsMonth = u1.saved + u2.saved;

    // Top expense categories
    const catMap = new Map<string, number>();
    monthlyTx
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.amount);
      });
    const totalExpense = u1.expense + u2.expense;
    const topCategories = Array.from(catMap.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        pct: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return { u1, u2, totalSavingsMonth, totalExpense, topCategories };
  }, [monthlyTx, monthlyContribs, monthlyPersonalEntries]);

  const handleSaveNames = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    const targetName = activeUser === 'user_1' ? name1 : name2;
    if (!targetName.trim()) {
      setProfileError('Nama tampilan tidak boleh kosong.');
      return;
    }

    setSavingNames(true);
    const res = await onUpdateProfileName(activeUser, targetName);
    setSavingNames(false);

    if (!res.ok) {
      setProfileError(res.error || 'Gagal menyimpan nama pengguna.');
      return;
    }
    setProfileNotice('Nama tampilan Anda berhasil diperbarui.');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinNotice(null);
    setPinError(null);
    if (!/^\d{4,6}$/.test(currentPin)) {
      setPinError('Masukkan PIN Room saat ini (4 hingga 6 digit angka).');
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinError('PIN baru harus 4 hingga 6 digit angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('Konfirmasi PIN tidak cocok.');
      return;
    }
    setSavingPin(true);
    const res = await onUpdatePin(currentPin, newPin);
    setSavingPin(false);
    if (!res.ok) {
      setPinError(res.error ?? 'Gagal mengubah PIN.');
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinNotice('PIN akses bersama berhasil diperbarui secara aman.');
  };

  const handleDownloadPdf = () => {
    exportMonthlyPdf({
      month: selectedMonth,
      year: selectedYear,
      profiles,
      transactions: monthlyTx,
      goals,
      contributions: monthlyContribs,
      personalEntries: monthlyPersonalEntries,
      accentHex: theme.from,
    });
  };

  const handleDownloadCsv = () => {
    exportTransactionsCsv(transactions, profiles, 'Semua_Riwayat');
  };

  const handleCopyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedRoomCode(true);
      setTimeout(() => setCopiedRoomCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveRoomName = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoomNotice(null);
    setRoomError(null);
    if (!roomNameDraft.trim()) {
      setRoomError('Nama/label Room tidak boleh kosong.');
      return;
    }
    setSavingRoomName(true);
    const res = await onUpdateRoomName(roomNameDraft.trim());
    setSavingRoomName(false);
    if (!res.ok) {
      setRoomError(res.error || 'Gagal menyimpan nama Room.');
      return;
    }
    setRoomNotice('Nama Room berhasil diperbarui.');
  };

  const u1Display = user1Profile?.display_name ?? 'Pengguna 1';
  const u2Display = user2Profile?.display_name ?? 'Pengguna 2';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">
          Rekap Bulanan &amp; Pengaturan
        </h1>
        <p className="text-sm text-[var(--dk-text-subtle)] mt-0.5">
          Unduh laporan PDF/CSV bulanan, atur profil berdua, PIN akses, dan tema aplikasi
        </p>
      </div>

      {/* SECTION 1: REKAP BULANAN & EKSPOR */}
      <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              Rekap Periode {MONTH_NAMES_ID[selectedMonth]} {selectedYear}
            </h2>
            <p className="text-xs text-[var(--dk-text-subtle)] mt-0.5">
              Pilih bulan dan tahun untuk meninjau laporan serta mengunduh dokumen PDF
            </p>
          </div>

          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5">
            <select
              aria-label="Pilih bulan rekap"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="w-full lg:w-auto h-11 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium"
            >
              {MONTH_NAMES_ID.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Pilih tahun rekap"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="w-full lg:w-auto h-11 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="dk-tactile w-full lg:w-auto h-11 px-3 sm:px-4 rounded-xl text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
              style={{ background: theme.gradient }}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Unduh PDF</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="dk-tactile w-full lg:w-auto h-11 px-3 sm:px-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>

        {/* Summary Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] p-4">
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)] truncate">
              {u1Display}
            </p>
            <div className="mt-2.5 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Pemasukan</span>
                <span className="font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                  {formatRupiah(recapStats.u1.income)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Pengeluaran</span>
                <span className="font-bold font-mono-num text-red-600 dark:text-red-400">
                  {formatRupiah(recapStats.u1.expense)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Mutasi Tabungan</span>
                <span
                  className={`font-bold font-mono-num ${
                    recapStats.u1.saved < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : ''
                  }`}
                >
                  {recapStats.u1.saved > 0
                    ? `-${formatRupiah(recapStats.u1.saved)}`
                    : recapStats.u1.saved < 0
                    ? `+${formatRupiah(Math.abs(recapStats.u1.saved))}`
                    : formatRupiah(0)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[var(--dk-border)]">
                <span className="font-semibold">Sisa Saldo</span>
                <span className="font-extrabold font-mono-num">
                  {formatRupiah(recapStats.u1.balance)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] p-4">
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)] truncate">
              {u2Display}
            </p>
            <div className="mt-2.5 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Pemasukan</span>
                <span className="font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
                  {formatRupiah(recapStats.u2.income)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Pengeluaran</span>
                <span className="font-bold font-mono-num text-red-600 dark:text-red-400">
                  {formatRupiah(recapStats.u2.expense)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dk-text-subtle)]">Mutasi Tabungan</span>
                <span
                  className={`font-bold font-mono-num ${
                    recapStats.u2.saved < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : ''
                  }`}
                >
                  {recapStats.u2.saved > 0
                    ? `-${formatRupiah(recapStats.u2.saved)}`
                    : recapStats.u2.saved < 0
                    ? `+${formatRupiah(Math.abs(recapStats.u2.saved))}`
                    : formatRupiah(0)}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[var(--dk-border)]">
                <span className="font-semibold">Sisa Saldo</span>
                <span className="font-extrabold font-mono-num">
                  {formatRupiah(recapStats.u2.balance)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-[var(--dk-text-subtle)]">
                Mutasi Tabungan Bulan Ini
              </p>
              <p className="text-2xl font-extrabold font-mono-num mt-2">
                {formatRupiah(recapStats.totalSavingsMonth)}
              </p>
            </div>
            <p className="text-xs text-[var(--dk-text-subtle)] mt-3">
              {monthlyContribs.length} setoran bersama · {monthlyPersonalEntries.length} mutasi pribadi · {monthlyTx.length} transaksi
            </p>
          </div>
        </div>

        {/* Top Expense Categories */}
        <div className="pt-2">
          <h3 className="text-sm font-bold mb-3">Kategori Pengeluaran Terbesar</h3>
          {recapStats.topCategories.length === 0 ? (
            <p className="text-xs text-[var(--dk-text-subtle)] py-3">
              Belum ada pengeluaran tercatat pada bulan {MONTH_NAMES_ID[selectedMonth]} {selectedYear}.
            </p>
          ) : (
            <div className="space-y-3">
              {recapStats.topCategories.map((item) => (
                <div key={item.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold">{item.category}</span>
                    <span className="font-mono-num font-bold">
                      {formatRupiah(item.amount)} ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--dk-bg-alt)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${item.pct}%`, background: theme.gradient }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: ROOM AKTIF & KODE AKSES */}
      <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <DoorOpen className="w-5 h-5 shrink-0" style={{ color: theme.from }} />
            <div>
              <h2 className="text-base font-bold">Room Aktif &amp; Kode Akses</h2>
              <p className="text-xs text-[var(--dk-text-subtle)]">
                Bagikan Kode Room dan PIN ke pasangan agar masuk ke ruang data yang sama
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestLeaveRoom}
            className="dk-tactile h-10 px-4 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <DoorOpen className="w-4 h-4" />
            <span>Keluar / Buat Room Baru</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          <div className="rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dk-text-subtle)]">
                Kode Room Unik
              </p>
              <p className="text-2xl font-extrabold font-mono-num tracking-[0.2em] mt-1">
                {roomCode}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyRoomCode}
              className="dk-tactile h-10 px-3.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
              style={{ background: theme.gradient }}
            >
              {copiedRoomCode ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Kode</span>
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleSaveRoomName} className="rounded-2xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] p-4 space-y-2.5">
            <label className="block text-xs font-semibold text-[var(--dk-text-subtle)]">
              Label / Nama Room
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={roomNameDraft}
                onChange={(e) => setRoomNameDraft(e.target.value)}
                maxLength={50}
                placeholder="Misal: Kas Bulanan Berdua"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-surface)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="submit"
                disabled={savingRoomName}
                className="dk-tactile h-10 px-4 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                style={{ background: theme.gradient }}
              >
                {savingRoomName ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
            {roomError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{roomError}</p>
            )}
            {roomNotice && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{roomNotice}</p>
            )}
          </form>
        </div>

        <p className="text-[11px] text-[var(--dk-text-subtle)] leading-relaxed">
          Menekan <strong>Keluar / Buat Room Baru</strong> tidak menghapus data Room ini di Firebase Firestore. Anda dapat kembali kapan saja melalui Lobby dengan Kode Room dan PIN.
        </p>
      </section>

      {/* SECTION 3: PENGATURAN PENGGUNA, PIN & TEMA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Peran Aktif & Nama Profil */}
        <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5" style={{ color: theme.from }} />
            <h2 className="text-base font-bold">Peran Aktif &amp; Profil Pengguna</h2>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)] mb-2">
              Identitas Perangkat (Terkunci Permanen)
            </p>
            <div
              className="h-12 px-4 rounded-2xl text-white flex items-center justify-between gap-3 shadow-sm"
              style={{ background: theme.gradient }}
            >
              <span className="text-sm font-bold truncate">
                {activeUser === 'user_1' ? u1Display : u2Display}
              </span>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-white/90 shrink-0">
                <Lock className="w-3.5 h-3.5" />
                <span>Terkunci</span>
              </span>
            </div>
            <p className="text-[11px] text-[var(--dk-text-subtle)] mt-2">
              Untuk mencegah kesalahan input dan output, identitas pengguna tidak dapat diganti setelah dipilih.
            </p>
          </div>

          <form onSubmit={handleSaveNames} className="space-y-3 pt-2 border-t border-[var(--dk-border)]">
            <p className="text-xs font-semibold text-[var(--dk-text-subtle)]">
              Ubah Nama Tampilan Anda (Tersinkron ke Database)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--dk-text-muted)] mb-1">
                  Pengguna 1 {activeUser === 'user_1' ? '(Anda)' : '(Terkunci)'}
                </label>
                <input
                  type="text"
                  value={name1}
                  onChange={(e) => setName1(e.target.value)}
                  disabled={activeUser !== 'user_1'}
                  maxLength={40}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--dk-text-muted)] mb-1">
                  Pengguna 2 {activeUser === 'user_2' ? '(Anda)' : '(Terkunci)'}
                </label>
                <input
                  type="text"
                  value={name2}
                  onChange={(e) => setName2(e.target.value)}
                  disabled={activeUser !== 'user_2'}
                  maxLength={40}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            {profileError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {profileError}
              </p>
            )}
            {profileNotice && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {profileNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={savingNames}
              className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{ background: theme.gradient }}
            >
              {savingNames ? 'Menyimpan...' : 'Simpan Nama Saya'}
            </button>
          </form>
        </section>

        {/* Tema Warna & Mode Gelap/Terang */}
        <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Palette className="w-5 h-5" style={{ color: theme.from }} />
              <h2 className="text-base font-bold">Tampilan &amp; 5 Tema Gradasi</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn;
                  setSoundEnabled(next);
                  setSoundOn(next);
                  if (next) {
                    primeAudio();
                    playSavingsDepositSound();
                  }
                }}
                aria-label={soundOn ? 'Nonaktifkan efek suara' : 'Aktifkan efek suara'}
                className="dk-tactile h-10 px-3 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {soundOn ? (
                  <>
                    <Volume2 className="w-4 h-4 text-emerald-500" />
                    <span>Suara Aktif</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4 text-[var(--dk-text-subtle)]" />
                    <span>Suara Mati</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleDark}
                className="dk-tactile h-10 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span>Mode Terang</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-slate-600" />
                    <span>Mode Gelap</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {GRADIENT_THEMES.map((item) => {
              const selected = themeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTheme(item.id)}
                  className={`dk-tactile w-full h-13 px-4 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer ${
                    selected
                      ? 'border-transparent ring-2 ring-offset-2 ring-offset-[var(--dk-surface)]'
                      : 'border-[var(--dk-border)] bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)]'
                  }`}
                  style={
                    selected
                      ? {
                          boxShadow: `0 0 0 2px ${item.from}`,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-xl shrink-0 shadow-sm"
                      style={{ background: item.gradient }}
                    />
                    <span className="text-sm font-semibold truncate">{item.name}</span>
                  </div>
                  {selected && (
                    <span
                      className="w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0"
                      style={{ background: item.gradient }}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* SECTION 3: UBAH PIN & SINKRONISASI FIREBASE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Ubah PIN */}
        <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5" style={{ color: theme.from }} />
            <h2 className="text-base font-bold">PIN Akses Bersama (4–6 Digit)</h2>
          </div>
          <p className="text-xs text-[var(--dk-text-subtle)]">
            Mengubah PIN akan berlaku untuk seluruh perangkat yang terhubung ke DuoKas.
          </p>

          <form onSubmit={handleSavePin} className="space-y-3">
            <div>
              <label className="block text-xs text-[var(--dk-text-muted)] mb-1">
                PIN Room Saat Ini
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--dk-text-muted)] mb-1">
                  PIN Baru (4–6 angka)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--dk-text-muted)] mb-1">
                  Konfirmasi PIN Baru
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--dk-border)] bg-[var(--dk-bg-alt)] text-sm font-mono-num tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            {pinError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {pinError}
              </p>
            )}
            {pinNotice && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {pinNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={savingPin}
              className="dk-tactile h-11 px-5 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{ background: theme.gradient }}
            >
              {savingPin ? 'Menyimpan...' : 'Perbarui PIN Bersama'}
            </button>
          </form>
        </section>

        {/* Firebase Firestore Status & Account */}
        <section className="dk-surface border border-[var(--dk-border)] rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5" style={{ color: theme.from }} />
              <h2 className="text-base font-bold">Sinkronisasi Firebase Firestore</h2>
            </div>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {storageMode === 'firebase' ? 'Terhubung (Real-Time)' : 'Mode Lokal'}
            </span>
          </div>

          <p className="text-xs text-[var(--dk-text-subtle)] leading-relaxed">
            Seluruh data Room ({roomCode}), transaksi, target tabungan, dan setoran tersinkron otomatis ke Cloud Firestore dan dilindungi aturan keamanan per-Room.
          </p>

          <div className="p-3.5 rounded-2xl bg-[var(--dk-bg-alt)] border border-[var(--dk-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-[var(--dk-text-subtle)]">Akun Google Aktif</p>
              <p className="text-xs font-semibold truncate mt-0.5">
                {userEmail || 'Terverifikasi'}
              </p>
            </div>
            {onSignOutGoogle && (
              <button
                type="button"
                onClick={onSignOutGoogle}
                className="dk-tactile h-9 px-3.5 rounded-xl border border-[var(--dk-border)] dk-surface hover:bg-[var(--dk-surface-hover)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun Google</span>
              </button>
            )}
          </div>
        </section>

        <PWAInstallButton theme={theme} variant="card" />
      </div>
    </div>
  );
};
