import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  PersonalSavingAccount,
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
  roomName?: string;
  roomCode?: string;
  profiles: UserProfile[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  personalAccounts?: PersonalSavingAccount[];
  personalEntries?: PersonalSavingEntry[];
  accentHex: string;
}

type RgbColor = [number, number, number];

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [29, 78, 216];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [29, 78, 216];
  return [r, g, b];
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function extractDayOfMonth(dateStr: string): number | null {
  if (!dateStr) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (isoMatch) {
    const d = Number.parseInt(isoMatch[3], 10);
    return d >= 1 && d <= 31 ? d : null;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getDate();
}

function formatShortDate(dateStr: string): string {
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}`;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '-';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

function formatCompactRupiah(val: number): string {
  if (val === 0) return '0';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) {
    const num = abs / 1_000_000_000;
    return `${sign}${num % 1 === 0 ? num.toFixed(0) : num.toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000_000) {
    const num = abs / 1_000_000;
    return `${sign}${num % 1 === 0 ? num.toFixed(0) : num.toFixed(1).replace('.', ',')}jt`;
  }
  if (abs >= 1_000) {
    const num = Math.round(abs / 1_000);
    return `${sign}${num}rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

function truncateText(text: string, maxLen: number): string {
  const trimmed = (text || '').trim();
  if (!trimmed) return '-';
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function computeNiceScale(minRaw: number, maxRaw: number): {
  min: number;
  max: number;
  ticks: number[];
} {
  const safeMin = Math.min(0, minRaw);
  const safeMax = Math.max(0, maxRaw);
  if (safeMin === 0 && safeMax === 0) {
    return { min: 0, max: 100_000, ticks: [0, 50_000, 100_000] };
  }

  const range = Math.max(1, safeMax - safeMin);
  const targetSteps = 4;
  const roughStep = range / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / magnitude;

  let niceFraction = 1;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * magnitude;
  const min = Math.floor(safeMin / step) * step;
  const max = Math.ceil(safeMax / step) * step;

  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  return { min, max, ticks };
}

interface ChartSeries {
  label: string;
  color: RgbColor;
  values: number[]; // length === daysInMonth
}

function drawVectorLineChart(
  doc: jsPDF,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    title: string;
    subtitle: string;
    daysInMonth: number;
    series: ChartSeries[];
  }
): void {
  const { x, y, width, height, title, subtitle, daysInMonth, series } = opts;

  // Card frame with hairline border
  doc.setFillColor(253, 252, 250);
  doc.setDrawColor(226, 221, 213);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, 2.5, 2.5, 'FD');

  // Title & subtitle
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(title, x + 4.5, y + 6);

  doc.setTextColor(120, 113, 108);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text(subtitle, x + 4.5, y + 9.8);

  // Horizontal legend on top-right
  let legendRight = x + width - 4.5;
  for (let i = series.length - 1; i >= 0; i--) {
    const s = series[i];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const labelW = doc.getTextWidth(s.label);
    const textX = legendRight - labelW;
    doc.setTextColor(55, 50, 46);
    doc.text(s.label, textX, y + 7.2);

    // Line + dot swatch
    const swatchEnd = textX - 1.5;
    const swatchStart = swatchEnd - 5.5;
    doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
    doc.setLineWidth(0.8);
    doc.line(swatchStart, y + 6.3, swatchEnd, y + 6.3);
    doc.setFillColor(s.color[0], s.color[1], s.color[2]);
    doc.circle((swatchStart + swatchEnd) / 2, y + 6.3, 0.85, 'F');

    legendRight = swatchStart - 5.5;
  }

  // Plot area bounds
  const padLeft = 17.5;
  const padRight = 5;
  const padTop = 14;
  const padBottom = 8;
  const plotX = x + padLeft;
  const plotY = y + padTop;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = series.flatMap((s) => s.values);
  const hasAnyActivity = allValues.some((v) => v !== 0);
  const minRaw = allValues.length ? Math.min(...allValues) : 0;
  const maxRaw = allValues.length ? Math.max(...allValues) : 0;
  const scale = computeNiceScale(minRaw, maxRaw);
  const valueSpan = Math.max(1, scale.max - scale.min);

  const mapX = (dayIdx: number) =>
    daysInMonth <= 1 ? plotX : plotX + (dayIdx / (daysInMonth - 1)) * plotW;
  const mapY = (val: number) => plotY + plotH - ((val - scale.min) / valueSpan) * plotH;

  // Horizontal gridlines + Y labels
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  for (const tick of scale.ticks) {
    const ty = mapY(tick);
    if (tick === 0 && scale.min < 0) {
      doc.setDrawColor(168, 162, 158);
      doc.setLineWidth(0.35);
      doc.setLineDashPattern([], 0);
    } else {
      doc.setDrawColor(232, 228, 221);
      doc.setLineWidth(0.2);
      doc.setLineDashPattern([1.2, 1.2], 0);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setLineDashPattern([], 0);

    doc.setTextColor(120, 113, 108);
    doc.text(formatCompactRupiah(tick), plotX - 1.8, ty + 1.1, { align: 'right' });
  }

  // Axis baseline
  doc.setDrawColor(214, 211, 209);
  doc.setLineWidth(0.25);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

  // X-axis labels (1, 5, 10, 15, 20, 25, lastDay)
  const tickDays = new Set<number>([1, 5, 10, 15, 20, 25, daysInMonth]);
  doc.setFontSize(6.6);
  doc.setTextColor(120, 113, 108);
  Array.from(tickDays)
    .filter((d) => d >= 1 && d <= daysInMonth)
    .sort((a, b) => a - b)
    .forEach((d) => {
      // Avoid crowding near the last day (e.g. day 25 vs 28)
      if (d === 25 && daysInMonth - 25 < 3) return;
      const tx = mapX(d - 1);
      doc.setDrawColor(214, 211, 209);
      doc.setLineWidth(0.2);
      doc.line(tx, plotY + plotH, tx, plotY + plotH + 1.1);
      doc.text(String(d), tx, plotY + plotH + 4.3, { align: 'center' });
    });

  if (!hasAnyActivity) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 141, 136);
    doc.text(
      'Belum ada aktivitas pada periode ini',
      plotX + plotW / 2,
      plotY + plotH / 2 + 1,
      { align: 'center' }
    );
    return;
  }

  // Draw lines + markers for each series
  for (const s of series) {
    doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
    doc.setLineWidth(0.6);
    doc.setLineJoin('round');
    doc.setLineCap('round');

    for (let i = 0; i < daysInMonth - 1; i++) {
      const x1 = mapX(i);
      const y1 = mapY(s.values[i] ?? 0);
      const x2 = mapX(i + 1);
      const y2 = mapY(s.values[i + 1] ?? 0);
      doc.line(x1, y1, x2, y2);
    }

    // Crisp markers only on days with non-zero activity
    for (let i = 0; i < daysInMonth; i++) {
      const val = s.values[i] ?? 0;
      if (val === 0) continue;
      const cx = mapX(i);
      const cy = mapY(val);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
      doc.setLineWidth(0.45);
      doc.circle(cx, cy, 0.95, 'FD');
    }
  }
}

export function exportMonthlyPdf({
  month,
  year,
  roomName,
  roomCode,
  profiles,
  transactions,
  goals,
  contributions,
  personalAccounts = [],
  personalEntries = [],
  accentHex,
}: MonthlyPdfParams): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const accentRgb = hexToRgb(accentHex);
  const [r, g, b] = accentRgb;

  // Choose a high-contrast secondary color for personal savings series
  const isAccentPurpleish = r < 140 && b > 170;
  const personalLineRgb: RgbColor = isAccentPurpleish ? [217, 119, 6] : [124, 58, 237];

  const user1Name = profiles.find((p) => p.id === 'user_1')?.display_name ?? 'Pengguna 1';
  const user2Name = profiles.find((p) => p.id === 'user_2')?.display_name ?? 'Pengguna 2';
  const periodLabel = `${MONTH_NAMES_ID[month]} ${year}`;
  const daysInMonth = getDaysInMonth(year, month);
  const pageWidth = 210;
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;

  const getLastY = (fallback: number) =>
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;

  // ── Header Banner ──────────────────────────────────────────────────
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, pageWidth, 29, 'F');

  // Subtle decorative highlight circle
  doc.setFillColor(Math.min(255, r + 28), Math.min(255, g + 28), Math.min(255, b + 28));
  doc.circle(pageWidth - 18, 8, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('DuoKas', marginX, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const subtitleParts = [`Laporan Keuangan & Tabungan · ${periodLabel}`];
  if (roomName || roomCode) {
    const label = [roomName, roomCode ? `(${roomCode})` : ''].filter(Boolean).join(' ');
    subtitleParts.push(label);
  }
  doc.text(subtitleParts.join('  ·  '), marginX, 20.5);

  doc.setFontSize(8);
  doc.text(
    `Dicetak ${new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })}`,
    pageWidth - marginX,
    20.5,
    { align: 'right' }
  );

  // ── Compute Per-User Summaries ─────────────────────────────────────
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
    return {
      income,
      expense,
      sharedSaved,
      personalSaved,
      monthlySaved,
      balance: income - expense - monthlySaved,
    };
  };

  const u1 = calcUser('user_1');
  const u2 = calcUser('user_2');
  const totalIncome = u1.income + u2.income;
  const totalExpense = u1.expense + u2.expense;
  const totalShared = u1.sharedSaved + u2.sharedSaved;
  const totalPersonal = u1.personalSaved + u2.personalSaved;
  const totalBalance = u1.balance + u2.balance;

  const formatSignedRupiah = (val: number) =>
    val < 0 ? `-${formatRupiah(Math.abs(val))}` : formatRupiah(val);

  // ── Section 1: Ringkasan Saldo Pengguna ────────────────────────────
  let yPos = 37;
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Ringkasan Saldo Pengguna', marginX, yPos);

  autoTable(doc, {
    startY: yPos + 3,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Pengguna',
        'Pemasukan',
        'Pengeluaran',
        'Tab. Bersama',
        'Tab. Pribadi',
        'Sisa Saldo',
      ],
    ],
    body: [
      [
        user1Name,
        formatRupiah(u1.income),
        formatRupiah(u1.expense),
        formatRupiah(u1.sharedSaved),
        formatSignedRupiah(u1.personalSaved),
        formatSignedRupiah(u1.balance),
      ],
      [
        user2Name,
        formatRupiah(u2.income),
        formatRupiah(u2.expense),
        formatRupiah(u2.sharedSaved),
        formatSignedRupiah(u2.personalSaved),
        formatSignedRupiah(u2.balance),
      ],
      [
        'Total Gabungan',
        formatRupiah(totalIncome),
        formatRupiah(totalExpense),
        formatRupiah(totalShared),
        formatSignedRupiah(totalPersonal),
        formatSignedRupiah(totalBalance),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: accentRgb, textColor: 255, fontSize: 7.8, cellPadding: 2.3 },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.3,
      lineColor: [226, 221, 213],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 2) {
        data.cell.styles.fillColor = [244, 241, 234];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // ── Aggregate Daily Series (Day 1..daysInMonth) ────────────────────
  const dailyIncome = Array<number>(daysInMonth).fill(0);
  const dailyExpense = Array<number>(daysInMonth).fill(0);
  const dailyShared = Array<number>(daysInMonth).fill(0);
  const dailyPersonal = Array<number>(daysInMonth).fill(0);

  for (const tx of transactions) {
    const day = extractDayOfMonth(tx.transaction_date);
    if (!day || day > daysInMonth) continue;
    if (tx.type === 'income') dailyIncome[day - 1] += tx.amount;
    else dailyExpense[day - 1] += tx.amount;
  }

  for (const c of contributions) {
    const day = extractDayOfMonth(c.created_at);
    if (!day || day > daysInMonth) continue;
    dailyShared[day - 1] += c.amount;
  }

  for (const p of personalEntries) {
    const day = extractDayOfMonth(p.created_at);
    if (!day || day > daysInMonth) continue;
    dailyPersonal[day - 1] += p.entry_type === 'withdraw' ? -p.amount : p.amount;
  }

  // ── Section 2: Dua Diagram Garis Harian ────────────────────────────
  yPos = getLastY(66) + 7;
  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Grafik Tren Harian', marginX, yPos);

  const chartHeight = 46;
  drawVectorLineChart(doc, {
    x: marginX,
    y: yPos + 3,
    width: contentW,
    height: chartHeight,
    title: 'Arus Kas Harian',
    subtitle: `Pemasukan vs Pengeluaran · 1–${daysInMonth} ${MONTH_NAMES_ID[month]} ${year}`,
    daysInMonth,
    series: [
      { label: 'Pemasukan', color: [5, 150, 105], values: dailyIncome },
      { label: 'Pengeluaran', color: [220, 38, 38], values: dailyExpense },
    ],
  });

  drawVectorLineChart(doc, {
    x: marginX,
    y: yPos + 3 + chartHeight + 4.5,
    width: contentW,
    height: chartHeight,
    title: 'Mutasi Tabungan Harian',
    subtitle: 'Setoran Tabungan Bersama vs Mutasi Bersih Tabungan Pribadi',
    daysInMonth,
    series: [
      { label: 'Bersama', color: accentRgb, values: dailyShared },
      { label: 'Pribadi (Bersih)', color: personalLineRgb, values: dailyPersonal },
    ],
  });

  // ── Section 3: Ringkasan Kategori (Side-by-Side) ───────────────────
  yPos = yPos + 3 + chartHeight * 2 + 4.5 + 8;
  if (yPos > 235) {
    doc.addPage();
    yPos = 18;
  }

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. Ringkasan Kategori Bulan Ini', marginX, yPos);

  const buildCategoryRows = (txType: 'income' | 'expense', denom: number) => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const tx of transactions) {
      if (tx.type !== txType) continue;
      const prev = map.get(tx.category) ?? { amount: 0, count: 0 };
      map.set(tx.category, { amount: prev.amount + tx.amount, count: prev.count + 1 });
    }
    const rows = Array.from(map.entries())
      .map(([cat, stats]) => ({
        cat,
        count: stats.count,
        amount: stats.amount,
        pct: denom > 0 ? Math.round((stats.amount / denom) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .map((item) => [
        truncateText(item.cat, 19),
        String(item.count),
        formatRupiah(item.amount),
        `${item.pct}%`,
      ]);
    return rows.length > 0 ? rows : [['Belum ada data', '-', 'Rp 0', '0%']];
  };

  const expenseCatRows = buildCategoryRows('expense', totalExpense);
  const incomeCatRows = buildCategoryRows('income', totalIncome);

  const halfGap = 6;
  const halfW = (contentW - halfGap) / 2;
  const catStartY = yPos + 3;

  autoTable(doc, {
    startY: catStartY,
    margin: { left: marginX, right: pageWidth - marginX - halfW },
    tableWidth: halfW,
    head: [['Kategori Pengeluaran', 'Jml', 'Total', '%']],
    body: expenseCatRows,
    theme: 'striped',
    headStyles: { fillColor: [220, 38, 38], textColor: 255, fontSize: 7.2, cellPadding: 1.9 },
    styles: { fontSize: 7.2, cellPadding: 1.8 },
    columnStyles: {
      1: { halign: 'center', cellWidth: 9 },
      2: { halign: 'right', cellWidth: 26 },
      3: { halign: 'right', cellWidth: 10 },
    },
  });
  const leftEndY = getLastY(catStartY + 12);

  autoTable(doc, {
    startY: catStartY,
    margin: { left: marginX + halfW + halfGap, right: marginX },
    tableWidth: halfW,
    head: [['Kategori Pemasukan', 'Jml', 'Total', '%']],
    body: incomeCatRows,
    theme: 'striped',
    headStyles: { fillColor: [5, 150, 105], textColor: 255, fontSize: 7.2, cellPadding: 1.9 },
    styles: { fontSize: 7.2, cellPadding: 1.8 },
    columnStyles: {
      1: { halign: 'center', cellWidth: 9 },
      2: { halign: 'right', cellWidth: 26 },
      3: { halign: 'right', cellWidth: 10 },
    },
  });
  const rightEndY = getLastY(catStartY + 12);

  // ── Section 4: Rincian Mutasi Tabungan (Bersama & Pribadi) ─────────
  yPos = Math.max(leftEndY, rightEndY) + 8;
  if (yPos > 245) {
    doc.addPage();
    yPos = 18;
  }

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. Ringkasan Mutasi Tabungan (Bersama & Pribadi)', marginX, yPos);

  const combinedSavings = [
    ...contributions.map((c) => {
      const goalTitle = goals.find((goal) => goal.id === c.goal_id)?.title ?? 'Target Bersama';
      return {
        date: c.created_at,
        kind: 'Bersama',
        label: c.note ? `${goalTitle} · ${c.note}` : goalTitle,
        user: c.user_id === 'user_1' ? user1Name : user2Name,
        amount: c.amount,
        isWithdraw: false,
      };
    }),
    ...personalEntries.map((p) => {
      const accTitle =
        personalAccounts.find((a) => a.id === p.account_id)?.title ?? 'Tabungan Pribadi';
      const isWithdraw = p.entry_type === 'withdraw';
      return {
        date: p.created_at,
        kind: isWithdraw ? 'Pribadi (-)' : 'Pribadi (+)',
        label: p.note ? `${accTitle} · ${p.note}` : accTitle,
        user: p.user_id === 'user_1' ? user1Name : user2Name,
        amount: isWithdraw ? -p.amount : p.amount,
        isWithdraw,
      };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const savingsRows =
    combinedSavings.length > 0
      ? combinedSavings.map((item) => [
          formatShortDate(item.date),
          item.kind,
          truncateText(item.label, 42),
          truncateText(item.user, 15),
          `${item.isWithdraw ? '-' : '+'}${formatRupiah(Math.abs(item.amount))}`,
        ])
      : [['-', '-', 'Belum ada mutasi tabungan pada bulan ini', '-', 'Rp 0']];

  autoTable(doc, {
    startY: yPos + 3,
    margin: { left: marginX, right: marginX },
    head: [['Tgl', 'Jenis', 'Target / Kantong', 'Pengguna', 'Nominal']],
    body: savingsRows,
    theme: 'striped',
    headStyles: { fillColor: accentRgb, textColor: 255, fontSize: 7.4, cellPadding: 2 },
    styles: { fontSize: 7.3, cellPadding: 1.8 },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 22 },
      3: { cellWidth: 28 },
      4: { cellWidth: 30, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 4 && combinedSavings.length > 0) {
        const text = String(data.cell.raw ?? '');
        if (text.startsWith('-')) {
          data.cell.styles.textColor = [217, 119, 6];
        } else if (text.startsWith('+')) {
          data.cell.styles.textColor = [5, 150, 105];
        }
      }
    },
  });

  // ── Section 5: Daftar Transaksi Padat ──────────────────────────────
  yPos = getLastY(yPos + 20) + 8;
  if (yPos > 245) {
    doc.addPage();
    yPos = 18;
  }

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`5. Daftar Transaksi Padat (${transactions.length} catatan)`, marginX, yPos);

  const sortedTx = [...transactions].sort((a, b) =>
    a.transaction_date.localeCompare(b.transaction_date)
  );

  const txRows =
    sortedTx.length > 0
      ? sortedTx.map((t) => [
          formatShortDate(t.transaction_date),
          truncateText(t.user_id === 'user_1' ? user1Name : user2Name, 14),
          t.type === 'income' ? 'M' : 'K',
          truncateText(t.category, 19),
          truncateText(t.note || '-', 34),
          `${t.type === 'income' ? '+' : '-'}${formatRupiah(t.amount)}`,
        ])
      : [['-', '-', '-', 'Belum ada transaksi pada bulan ini', '-', 'Rp 0']];

  autoTable(doc, {
    startY: yPos + 3,
    margin: { left: marginX, right: marginX },
    head: [['Tgl', 'User', 'M/K', 'Kategori', 'Catatan', 'Nominal']],
    body: txRows,
    theme: 'striped',
    headStyles: { fillColor: [41, 37, 36], textColor: 255, fontSize: 7.2, cellPadding: 1.9 },
    styles: { fontSize: 7.1, cellPadding: 1.6 },
    columnStyles: {
      0: { cellWidth: 13, halign: 'center' },
      1: { cellWidth: 25 },
      2: { cellWidth: 9, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 32 },
      5: { cellWidth: 29, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && sortedTx.length > 0) {
        if (data.column.index === 2 || data.column.index === 5) {
          const isIncome = sortedTx[data.row.index]?.type === 'income';
          data.cell.styles.textColor = isIncome ? [5, 150, 105] : [220, 38, 38];
        }
      }
    },
  });

  // ── Page Numbers & Footer on Every Page ────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 221, 213);
    doc.setLineWidth(0.2);
    doc.line(marginX, 286.5, pageWidth - marginX, 286.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 113, 108);
    doc.text(
      `DuoKas · Laporan ${periodLabel}${roomCode ? ` · ${roomCode}` : ''}`,
      marginX,
      291
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, 291, {
      align: 'right',
    });
  }

  // Keep reference to formatDateId unused warning avoided by checking fallback usage if needed
  void formatDateId;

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
