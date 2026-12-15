import crypto from 'node:crypto';
import argon2 from 'argon2';
import type {
  RoomPublicConfig,
  RoomRow,
  RoomSummary,
  SavingsGoalRow,
  SavingsRow,
  TransactionRow,
  TransactionType,
  UserBalanceSummary,
  UserId,
} from './types.ts';

const MAX_MONETARY_AMOUNT = 1_000_000_000_000;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const INCOME_CATEGORIES = new Set<string>([
  'Gaji',
  'Bonus',
  'Usaha & Freelance',
  'Investasi',
  'Hadiah',
  'Lainnya',
]);

const EXPENSE_CATEGORIES = new Set<string>([
  'Makan & Minum',
  'Belanja Harian',
  'Tagihan & Utilitas',
  'Rumah Tangga',
  'Transportasi',
  'Kesehatan',
  'Hiburan & Liburan',
  'Lainnya',
]);

const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.DUOKAS_SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return FALLBACK_SESSION_SECRET;
}

export function generateOpaqueSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(token)
    .digest('hex');
}

export async function hashPinArgon2(pin: string): Promise<string> {
  return argon2.hash(pin, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

function legacySha256Pin(pin: string): string {
  return crypto
    .createHash('sha256')
    .update(`duokas_pin_v1:${pin}`)
    .digest('hex');
}

export async function verifyPinWithMigration(
  pin: string,
  storedHash: string
): Promise<{ valid: boolean; upgradedHash?: string }> {
  if (!storedHash) {
    return { valid: false };
  }

  if (storedHash.startsWith('$argon2')) {
    try {
      const valid = await argon2.verify(storedHash, pin);
      return { valid };
    } catch {
      return { valid: false };
    }
  }

  // Seamless one-time upgrade for legacy SHA-256 PIN hashes from older DuoKas versions
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const expected = Buffer.from(legacySha256Pin(pin), 'hex');
    const actual = Buffer.from(storedHash.toLowerCase(), 'hex');
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      const upgradedHash = await hashPinArgon2(pin);
      return { valid: true, upgradedHash };
    }
  }

  return { valid: false };
}

export function sanitizeRoomRow(row: RoomRow): RoomPublicConfig {
  return {
    room_code: row.room_code,
    room_name: row.room_name,
    user_1_name: row.user_1_name,
    user_2_name: row.user_2_name,
    has_pin: Boolean(row.pin_hash && row.pin_hash.length >= 16),
    savings_target: Number(row.savings_target ?? 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function generateCryptoRoomCode(): string {
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return `DK${suffix}`;
}

export function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '');
}

export function validateRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z0-9]{6}$/.test(cleaned) ? cleaned : null;
}

export function validatePin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return /^\d{4,6}$/.test(cleaned) ? cleaned : null;
}

export function validateUserId(raw: unknown): UserId | null {
  return raw === 'user_1' || raw === 'user_2' ? raw : null;
}

export function validateRoomName(raw: unknown, allowDefault = false): string | null {
  if (raw === undefined || raw === null) {
    return allowDefault ? 'Kas Berdua' : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned) return allowDefault ? 'Kas Berdua' : null;
  if (cleaned.length > 60) return null;
  return cleaned;
}

export function validateDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).trim();
  if (cleaned.length < 1 || cleaned.length > 40) return null;
  return cleaned;
}

export function validateGoalTitle(raw: unknown, allowDefault = false): string | null {
  if (raw === undefined || raw === null) {
    return allowDefault ? 'Tabungan Bersama' : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned) return allowDefault ? 'Tabungan Bersama' : null;
  if (cleaned.length > 80) return null;
  return cleaned;
}

export function validateAmount(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    return null;
  }
  if (raw <= 0 || raw > MAX_MONETARY_AMOUNT) return null;
  return raw;
}

export function validateOptionalAmount(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === 0) return 0;
  return validateAmount(raw);
}

export function validateTransactionType(raw: unknown): TransactionType | null {
  return raw === 'income' || raw === 'expense' ? raw : null;
}

export function validateCategory(raw: unknown, type: TransactionType): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).trim();
  const allowed = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return allowed.has(cleaned) ? cleaned : null;
}

export function validateNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).trim();
  if (cleaned.length > 200) return null;
  return cleaned;
}

export function validateIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [yStr, mStr, dStr] = trimmed.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return null;
  }
  if (y < 2000 || y > 2100) return null;
  return trimmed;
}

export function validateUuid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    trimmed
  )
    ? trimmed
    : null;
}

export function validateIdempotencyKey(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 100) return null;
  return /^[A-Za-z0-9_-]+$/.test(trimmed) ? trimmed : null;
}

function getMonthYear(dateStr: string): { year: number; month: number } | null {
  if (!dateStr) return null;
  if (dateStr.includes('T')) {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return null;
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  }
  const [y, m] = dateStr.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return null;
  return { year: y, month: m - 1 };
}

function summarizeUser(
  uid: UserId,
  txs: TransactionRow[],
  contribs: SavingsRow[]
): UserBalanceSummary {
  const userTx = txs.filter((t) => t.user_id === uid);
  const income = userTx
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + Number(t.amount), 0);
  const expense = userTx
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + Number(t.amount), 0);
  const saved = contribs
    .filter((c) => c.user_id === uid)
    .reduce((acc, c) => acc + Number(c.amount), 0);
  return {
    income,
    expense,
    saved,
    balance: income - expense - saved,
  };
}

export function computeRoomSummary(
  transactions: TransactionRow[],
  goals: SavingsGoalRow[],
  contributions: SavingsRow[],
  targetMonth?: number,
  targetYear?: number
): RoomSummary {
  const now = new Date();
  const month = targetMonth ?? now.getMonth();
  const year = targetYear ?? now.getFullYear();

  const monthTx = transactions.filter((t) => {
    const k = getMonthYear(t.transaction_date);
    return k?.month === month && k?.year === year;
  });
  const monthContribs = contributions.filter((c) => {
    const k = getMonthYear(c.created_at);
    return k?.month === month && k?.year === year;
  });

  const goal_totals: Record<string, number> = {};
  for (const g of goals) {
    goal_totals[g.id] = 0;
  }
  for (const c of contributions) {
    if (c.goal_id) {
      goal_totals[c.goal_id] = (goal_totals[c.goal_id] ?? 0) + Number(c.amount);
    }
  }

  return {
    current_month: month,
    current_year: year,
    total_shared_savings: contributions.reduce((acc, c) => acc + Number(c.amount), 0),
    total_savings_target: goals.reduce((acc, g) => acc + Number(g.target_amount), 0),
    monthly: {
      user_1: summarizeUser('user_1', monthTx, monthContribs),
      user_2: summarizeUser('user_2', monthTx, monthContribs),
    },
    all_time: {
      user_1: summarizeUser('user_1', transactions, contributions),
      user_2: summarizeUser('user_2', transactions, contributions),
    },
    goal_totals,
  };
}
