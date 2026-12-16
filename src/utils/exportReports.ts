import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  PersonalSavingEntry,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UserProfile,
} from '../types';
import { formatDateId, formatRupiah, MONTH_NAMES_ID } from './format';

interface MonthlyPdfParams {
  month: number; // 0-11
  year: number;
  profiles: UserProfile[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  personalEntries?: PersonalSavingEntry[];
  accentHex: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [29, 78, 216];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

export function exportMonthlyPdf({
  month,
  year,
  profiles,
  transactions,
  goals,
  contributions,
  personalEntries = [],
  accentHex,
}: MonthlyPdfParams): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const [r, g, b] = hexToRgb(accentHex);

  const user1Name = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2Name = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';
  const periodLabel = `${MONTH_NAMES_ID[month]} ${year}`;

  // Header Banner
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, 210, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('DuoKas', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Laporan Keuangan & Tabungan Bersama · Periode ${periodLabel}`, 14, 23);

  doc.setFontSize(9);
  doc.text(
    `Dicetak: ${new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })}`,
    196,
    23,
    { align: 'right' }
  );

  // Compute user summaries for selected month (shared + net personal savings)
  const calcUser = (uid: 'user_1' | 'user_2') => {
    const userTx = transactions.filter((t) => t.user_id === uid);
    const income = userTx
      .filter((t) => t.type === 'income')
      .reduce((acc, t) => acc + t.amount, 0);
    const expense = userTx
      .filter((t) => t.type === 'expense')
      .reduce((acc, t) => acc + t.amount, 0);
    const sharedSaved = contributions
      .filter((c) => c.user_id === uid)
      .reduce((acc, c) => acc + c.amount, 0);
    const personalSaved = personalEntries
      .filter((p) => p.user_id === uid)
      .reduce((acc, p) => acc + (p.entry_type === 'withdraw' ? -p.amount : p.amount), 0);
    const monthlySaved = sharedSaved + personalSaved;
    return { income, expense, balance: income - expense - monthlySaved, monthlySaved };
  };

  const u1 = calcUser('user_1');
  const u2 = calcUser('user_2');
  const totalMonthlySavings = u1.monthlySaved + u2.monthlySaved;

  let yPos = 42;
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Ringkasan Saldo Pengguna', 14, yPos);

  autoTable(doc, {
    startY: yPos + 4,
    head: [['Pengguna', 'Pemasukan', 'Pengeluaran', 'Sisa Saldo', 'Mutasi Tabungan']],
    body: [
      [
        user1Name,
        formatRupiah(u1.income),
        formatRupiah(u1.expense),
        formatRupiah(u1.balance),
        formatRupiah(u1.monthlySaved),
      ],
      [
        user2Name,
        formatRupiah(u2.income),
        formatRupiah(u2.expense),
        formatRupiah(u2.balance),
        formatRupiah(u2.monthlySaved),
      ],
      [
        'Total Gabungan',
        formatRupiah(u1.income + u2.income),
        formatRupiah(u1.expense + u2.expense),
        formatRupiah(u1.balance + u2.balance),
        formatRupiah(totalMonthlySavings),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  yPos = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;
  yPos += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Rincian Setoran Tabungan Bulan Ini', 14, yPos);

  const contribRows = contributions.map((c) => {
    const goalTitle = goals.find((goal) => goal.id === c.goal_id)?.title ?? 'Target Tabungan';
    const userName = c.user_id === 'user_1' ? user1Name : user2Name;
    return [
      formatDateId(c.created_at),
      goalTitle,
      userName,
      c.note || '-',
      formatRupiah(c.amount),
    ];
  });

  autoTable(doc, {
    startY: yPos + 4,
    head: [['Tanggal', 'Target Tabungan', 'Penyetor', 'Catatan', 'Nominal']],
    body:
      contribRows.length > 0
        ? contribRows
        : [['-', 'Belum ada setoran tabungan pada bulan ini', '-', '-', 'Rp 0']],
    theme: 'striped',
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    columnStyles: { 4: { halign: 'right' } },
  });

  yPos = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 135;
  yPos += 10;

  if (yPos > 240) {
    doc.addPage();
    yPos = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`3. Daftar Transaksi (${transactions.length} catatan)`, 14, yPos);

  const txRows = transactions.map((t) => [
    formatDateId(t.transaction_date),
    t.user_id === 'user_1' ? user1Name : user2Name,
    t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
    t.category,
    t.note || '-',
    `${t.type === 'income' ? '+' : '-'} ${formatRupiah(t.amount)}`,
  ]);

  autoTable(doc, {
    startY: yPos + 4,
    head: [['Tanggal', 'Pengguna', 'Jenis', 'Kategori', 'Catatan', 'Nominal']],
    body:
      txRows.length > 0
        ? txRows
        : [['-', '-', '-', 'Belum ada transaksi pada bulan ini', '-', 'Rp 0']],
    theme: 'striped',
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: { 5: { halign: 'right' } },
  });

  const safeFileMonth = String(month + 1).padStart(2, '0');
  doc.save(`DuoKas_Laporan_${year}_${safeFileMonth}.pdf`);
}

export function exportTransactionsCsv(
  transactions: Transaction[],
  profiles: UserProfile[],
  filenameSuffix: string
): void {
  const user1Name = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2Name = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';

  const escapeCsv = (val: string) => {
    const raw = String(val ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (/[",\n\r]/.test(neutralized)) {
      return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
  };

  const header = ['Tanggal', 'Pengguna', 'Jenis', 'Kategori', 'Nominal', 'Catatan'];
  const rows = transactions.map((t) => [
    t.transaction_date,
    t.user_id === 'user_1' ? user1Name : user2Name,
    t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
    t.category,
    String(t.amount),
    t.note || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DuoKas_Transaksi_${filenameSuffix}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
