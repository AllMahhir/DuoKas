import { SavingsContribution } from '../types';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  return `${sign}Rp ${abs.toLocaleString('id-ID')}`;
}

export function formatCompactRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  return formatRupiah(amount);
}

export function formatNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num) || num === 0) return '';
  return num.toLocaleString('id-ID');
}

export function parseNumberInput(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  if (!digits) return 0;
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) ? num : 0;
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthYearKey(dateStr: string): { year: number; month: number } | null {
  if (!dateStr) return null;
  if (dateStr.includes('T')) {
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return null;
    return { year: parsed.getFullYear(), month: parsed.getMonth() };
  }
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length < 2) return null;
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  return { year, month };
}

export async function hashPin(pin: string): Promise<string> {
  const normalized = `duokas_pin_v1:${pin.trim()}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash for non-HTTPS local contexts without crypto.subtle
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`.repeat(2);
}

export function estimateGoalEta(
  contributions: SavingsContribution[],
  remainingAmount: number
): string {
  if (remainingAmount <= 0) {
    return 'Target tercapai!';
  }
  if (contributions.length === 0) {
    return 'Belum ada setoran';
  }

  const totalContributed = contributions.reduce((acc, c) => acc + c.amount, 0);
  const sortedDates = contributions
    .map((c) => new Date(c.created_at).getTime())
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);

  const firstTime = sortedDates[0] ?? Date.now();
  const nowTime = Date.now();
  const daysElapsed = Math.max(1, (nowTime - firstTime) / (1000 * 60 * 60 * 24));

  // If all deposits happened today or within < 14 days, estimate using average per deposit assuming bi-weekly/monthly cadence
  let monthlyPace: number;
  if (daysElapsed < 14) {
    const avgDeposit = totalContributed / contributions.length;
    monthlyPace = contributions.length >= 2 ? totalContributed : avgDeposit;
  } else {
    monthlyPace = (totalContributed / daysElapsed) * 30.4;
  }

  if (monthlyPace <= 0) return 'Belum bisa diestimasi';

  const monthsNeeded = remainingAmount / monthlyPace;
  if (monthsNeeded < 1) {
    const daysNeeded = Math.max(1, Math.ceil(monthsNeeded * 30));
    return `Estimasi ~${daysNeeded} hari lagi`;
  }
  if (monthsNeeded < 12) {
    return `Estimasi ~${Math.ceil(monthsNeeded)} bulan lagi`;
  }
  const years = (monthsNeeded / 12).toFixed(1).replace('.', ',');
  return `Estimasi ~${years} tahun lagi`;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return `DK${suffix}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

