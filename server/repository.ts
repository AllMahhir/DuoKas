import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  computeRoomSummary,
  generateCryptoRoomCode,
  generateOpaqueSessionToken,
  hashSessionToken,
  sanitizeRoomRow,
} from './security.ts';
import type {
  RateLimitRow,
  RoomPublicConfig,
  RoomRow,
  RoomSessionRow,
  RoomStatePayload,
  SavingsGoalRow,
  SavingsRow,
  TransactionRow,
  TransactionType,
  UserId,
} from './types.ts';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCAL_DATA_DIR = path.resolve(process.cwd(), '.duokas-data');
const LOCAL_STORE_FILE = path.join(LOCAL_DATA_DIR, 'store.json');

interface LocalStoreSnapshot {
  rooms: Record<string, RoomRow>;
  sessions: Record<string, RoomSessionRow>;
  rate_limits: Record<string, RateLimitRow>;
  transactions: TransactionRow[];
  goals: SavingsGoalRow[];
  contributions: SavingsRow[];
}

export class AppError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createSupabaseAdmin(): SupabaseClient | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !serviceRoleKey || !isValidHttpUrl(url)) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

let supabaseAdmin: SupabaseClient | null = createSupabaseAdmin();

export function refreshSupabaseAdminConfig(): void {
  supabaseAdmin = createSupabaseAdmin();
}

export function getStorageMode(): 'supabase' | 'local' {
  return supabaseAdmin ? 'supabase' : 'local';
}

function mapSupabaseError(err: { code?: string; message?: string } | null): AppError {
  const code = err?.code ?? '';
  const msg = (err?.message ?? '').toLowerCase();

  if (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    code === '42501' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('permission denied')
  ) {
    const causeHint =
      code === 'PGRST205' || code === '42P01'
        ? 'Tabel database belum dibuat.'
        : code === 'PGRST202'
        ? 'Fungsi RPC database belum dibuat.'
        : code === '42501' || msg.includes('permission denied')
        ? 'Izin akses tabel/fungsi untuk service_role belum sesuai.'
        : 'Skema database perlu diperbarui.';
    return new AppError(
      503,
      'SCHEMA_NOT_READY',
      `${causeHint} Jalankan ulang skrip SQL di SQL Editor Supabase (${code || 'SCHEMA'}).`
    );
  }

  if (
    msg.includes('not_found_or_forbidden') ||
    msg.includes('goal_not_found_in_room') ||
    msg.includes('room_not_found')
  ) {
    return new AppError(
      404,
      'NOT_FOUND_OR_FORBIDDEN',
      'Data tidak ditemukan pada Room ini atau Anda tidak memiliki akses.'
    );
  }

  if (code === '23505') {
    return new AppError(409, 'DUPLICATE_CONFLICT', 'Permintaan duplikat terdeteksi.');
  }

  if (code === '23514' || code === '22P02' || code === '22007') {
    return new AppError(400, 'INVALID_INPUT', 'Format data tidak valid.');
  }

  console.warn(`DuoKas database warning (code=${code || 'UNKNOWN'})`);
  return new AppError(
    500,
    'DATABASE_ERROR',
    'Terjadi kendala saat memproses data di server. Coba lagi.'
  );
}

// Serialized async mutex for local store operations
let localQueue: Promise<unknown> = Promise.resolve();

function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = localQueue.then(fn, fn);
  localQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function readLocalStore(): Promise<LocalStoreSnapshot> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSnapshot>;
    return {
      rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      rate_limits:
        parsed.rate_limits && typeof parsed.rate_limits === 'object' ? parsed.rate_limits : {},
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      contributions: Array.isArray(parsed.contributions) ? parsed.contributions : [],
    };
  } catch {
    return {
      rooms: {},
      sessions: {},
      rate_limits: {},
      transactions: [],
      goals: [],
      contributions: [],
    };
  }
}

async function writeLocalStore(snapshot: LocalStoreSnapshot): Promise<void> {
  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true, mode: 0o700 });
  const tmpFile = `${LOCAL_STORE_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(snapshot), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmpFile, LOCAL_STORE_FILE);
}

function sortTransactions(list: TransactionRow[]): TransactionRow[] {
  return [...list].sort((a, b) => {
    const dateCmp = b.transaction_date.localeCompare(a.transaction_date);
    if (dateCmp !== 0) return dateCmp;
    return b.created_at.localeCompare(a.created_at);
  });
}

function sortGoals(list: SavingsGoalRow[]): SavingsGoalRow[] {
  return [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function sortContributions(list: SavingsRow[]): SavingsRow[] {
  return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function getLockDurationMs(failures: number): number {
  if (failures < 3) return 0;
  if (failures === 3) return 5_000;
  if (failures === 4) return 30_000;
  return 300_000; // 5 minutes lockout on >= 5 consecutive failures
}

export async function checkPinRateLimit(
  scopeKey: string
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const nowMs = Date.now();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const row = store.rate_limits[scopeKey];
      if (!row) return { allowed: true, retryAfterSeconds: 0 };

      if (row.locked_until) {
        const lockedUntilMs = Date.parse(row.locked_until);
        if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
          return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
          };
        }
      }

      const firstMs = Date.parse(row.first_attempt_at);
      if (Number.isFinite(firstMs) && nowMs - firstMs > RATE_LIMIT_WINDOW_MS) {
        delete store.rate_limits[scopeKey];
        await writeLocalStore(store);
      }

      return { allowed: true, retryAfterSeconds: 0 };
    });
  }

  const { data, error } = await supabaseAdmin
    .from('pin_rate_limits')
    .select('*')
    .eq('scope_key', scopeKey)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  const row = (data as RateLimitRow | null) ?? null;
  if (!row) return { allowed: true, retryAfterSeconds: 0 };

  if (row.locked_until) {
    const lockedUntilMs = Date.parse(row.locked_until);
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
      };
    }
  }

  const firstMs = Date.parse(row.first_attempt_at);
  if (Number.isFinite(firstMs) && nowMs - firstMs > RATE_LIMIT_WINDOW_MS) {
    await supabaseAdmin.from('pin_rate_limits').delete().eq('scope_key', scopeKey);
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordPinFailure(
  scopeKey: string
): Promise<{ locked: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const existing = store.rate_limits[scopeKey];
      const windowExpired =
        !existing || nowMs - Date.parse(existing.first_attempt_at) > RATE_LIMIT_WINDOW_MS;

      const failedAttempts = windowExpired ? 1 : existing.failed_attempts + 1;
      const lockMs = getLockDurationMs(failedAttempts);
      const lockedUntil = lockMs > 0 ? new Date(nowMs + lockMs).toISOString() : null;

      store.rate_limits[scopeKey] = {
        scope_key: scopeKey,
        failed_attempts: failedAttempts,
        first_attempt_at: windowExpired ? nowIso : existing.first_attempt_at,
        locked_until: lockedUntil,
        updated_at: nowIso,
      };
      await writeLocalStore(store);

      return {
        locked: lockMs > 0,
        retryAfterSeconds: lockMs > 0 ? Math.ceil(lockMs / 1000) : 0,
      };
    });
  }

  const { data, error } = await supabaseAdmin
    .from('pin_rate_limits')
    .select('*')
    .eq('scope_key', scopeKey)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  const existing = (data as RateLimitRow | null) ?? null;
  const windowExpired =
    !existing || nowMs - Date.parse(existing.first_attempt_at) > RATE_LIMIT_WINDOW_MS;

  const failedAttempts = windowExpired ? 1 : existing.failed_attempts + 1;
  const lockMs = getLockDurationMs(failedAttempts);
  const lockedUntil = lockMs > 0 ? new Date(nowMs + lockMs).toISOString() : null;

  const { error: upsertErr } = await supabaseAdmin.from('pin_rate_limits').upsert(
    {
      scope_key: scopeKey,
      failed_attempts: failedAttempts,
      first_attempt_at: windowExpired ? nowIso : existing.first_attempt_at,
      locked_until: lockedUntil,
      updated_at: nowIso,
    },
    { onConflict: 'scope_key' }
  );

  if (upsertErr) {
    throw mapSupabaseError(upsertErr);
  }

  return {
    locked: lockMs > 0,
    retryAfterSeconds: lockMs > 0 ? Math.ceil(lockMs / 1000) : 0,
  };
}

export async function clearPinRateLimit(scopeKey: string): Promise<void> {
  if (!supabaseAdmin) {
    await withLocalLock(async () => {
      const store = await readLocalStore();
      if (store.rate_limits[scopeKey]) {
        delete store.rate_limits[scopeKey];
        await writeLocalStore(store);
      }
    });
    return;
  }

  await supabaseAdmin.from('pin_rate_limits').delete().eq('scope_key', scopeKey);
}

export async function createRoom(input: {
  room_name: string;
  user_1_name: string;
  user_2_name: string;
  pin_hash: string;
  initial_goal_title: string;
  initial_goal_target: number;
}): Promise<RoomPublicConfig> {
  const now = new Date().toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      let code = generateCryptoRoomCode();
      for (let i = 0; i < 10 && store.rooms[code]; i++) {
        code = generateCryptoRoomCode();
      }
      if (store.rooms[code]) {
        throw new AppError(500, 'CODE_GENERATION_FAILED', 'Gagal menghasilkan kode room unik.');
      }

      const room: RoomRow = {
        room_code: code,
        room_name: input.room_name,
        user_1_name: input.user_1_name,
        user_2_name: input.user_2_name,
        pin_hash: input.pin_hash,
        savings_target: input.initial_goal_target,
        created_at: now,
        updated_at: now,
      };
      store.rooms[code] = room;

      if (input.initial_goal_target > 0) {
        store.goals.push({
          id: crypto.randomUUID(),
          room_code: code,
          title: input.initial_goal_title || 'Tabungan Bersama',
          target_amount: input.initial_goal_target,
          created_at: now,
        });
      }

      await writeLocalStore(store);
      return sanitizeRoomRow(room);
    });
  }

  let uniqueCode = generateCryptoRoomCode();
  for (let i = 0; i < 6; i++) {
    const candidate = generateCryptoRoomCode();
    const { data, error } = await supabaseAdmin
      .from('rooms')
      .select('room_code')
      .eq('room_code', candidate)
      .maybeSingle();

    if (error) {
      throw mapSupabaseError(error);
    }
    if (!data) {
      uniqueCode = candidate;
      break;
    }
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_create_room_atomic', {
    p_room_code: uniqueCode,
    p_room_name: input.room_name,
    p_user_1_name: input.user_1_name,
    p_user_2_name: input.user_2_name,
    p_pin_hash: input.pin_hash,
    p_goal_title: input.initial_goal_title,
    p_goal_target: input.initial_goal_target,
  });

  if (error) {
    throw mapSupabaseError(error);
  }

  const created = data as Omit<RoomPublicConfig, 'has_pin'>;
  return {
    ...created,
    has_pin: true,
    savings_target: Number(created.savings_target ?? 0),
  };
}

export async function getRoomWithPinHash(roomCode: string): Promise<RoomRow | null> {
  if (!supabaseAdmin) {
    const store = await readLocalStore();
    return store.rooms[roomCode] ?? null;
  }

  const { data, error } = await supabaseAdmin
    .from('rooms')
    .select('*')
    .eq('room_code', roomCode)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return (data as RoomRow | null) ?? null;
}

export async function updateRoomPinHash(roomCode: string, pinHash: string): Promise<RoomPublicConfig> {
  const now = new Date().toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const room = store.rooms[roomCode];
      if (!room) {
        throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      }
      const updated = { ...room, pin_hash: pinHash, updated_at: now };
      store.rooms[roomCode] = updated;
      await writeLocalStore(store);
      return sanitizeRoomRow(updated);
    });
  }

  const { data, error } = await supabaseAdmin
    .from('rooms')
    .update({ pin_hash: pinHash, updated_at: now })
    .eq('room_code', roomCode)
    .select('*')
    .single();

  if (error) {
    throw mapSupabaseError(error);
  }
  return sanitizeRoomRow(data as RoomRow);
}

export async function createSession(
  roomCode: string,
  memberRole: UserId | null = null
): Promise<{ token: string; session: RoomSessionRow }> {
  const token = generateOpaqueSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const nowIso = now.toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      if (!store.rooms[roomCode]) {
        throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      }
      const session: RoomSessionRow = {
        id: crypto.randomUUID(),
        token_hash: tokenHash,
        room_code: roomCode,
        member_role: memberRole,
        expires_at: expiresAt,
        revoked_at: null,
        last_seen_at: nowIso,
        created_at: nowIso,
      };
      store.sessions[tokenHash] = session;
      await writeLocalStore(store);
      return { token, session };
    });
  }

  const { data, error } = await supabaseAdmin
    .from('room_sessions')
    .insert({
      token_hash: tokenHash,
      room_code: roomCode,
      member_role: memberRole,
      expires_at: expiresAt,
      last_seen_at: nowIso,
    })
    .select('*')
    .single();

  if (error) {
    throw mapSupabaseError(error);
  }

  return { token, session: data as RoomSessionRow };
}

export async function getValidSession(
  token: string
): Promise<{ session: RoomSessionRow; room: RoomRow } | null> {
  const tokenHash = hashSessionToken(token);
  const nowMs = Date.now();

  if (!supabaseAdmin) {
    const store = await readLocalStore();
    const session = store.sessions[tokenHash];
    if (!session || session.revoked_at) return null;
    if (Date.parse(session.expires_at) <= nowMs) return null;
    const room = store.rooms[session.room_code];
    if (!room) return null;
    return { session, room };
  }

  const { data, error } = await supabaseAdmin
    .from('room_sessions')
    .select('*')
    .eq('token_hash', tokenHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  const session = (data as RoomSessionRow | null) ?? null;
  if (!session) return null;
  if (Date.parse(session.expires_at) <= nowMs) return null;

  const room = await getRoomWithPinHash(session.room_code);
  if (!room) return null;

  return { session, room };
}

export async function bindSessionRole(
  sessionId: string,
  roomCode: string,
  role: UserId
): Promise<RoomSessionRow> {
  const nowIso = new Date().toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const entry = Object.values(store.sessions).find(
        (s) => s.id === sessionId && s.room_code === roomCode && !s.revoked_at
      );
      if (!entry) {
        throw new AppError(401, 'SESSION_INVALID', 'Sesi tidak valid atau telah berakhir.');
      }
      if (entry.member_role && entry.member_role !== role) {
        throw new AppError(
          403,
          'ROLE_ALREADY_LOCKED',
          'Peran pengguna sudah dikunci untuk sesi ini.'
        );
      }
      entry.member_role = role;
      entry.last_seen_at = nowIso;
      store.sessions[entry.token_hash] = entry;
      await writeLocalStore(store);
      return entry;
    });
  }

  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('room_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('room_code', roomCode)
    .is('revoked_at', null)
    .single();

  if (fetchErr || !existing) {
    throw new AppError(401, 'SESSION_INVALID', 'Sesi tidak valid atau telah berakhir.');
  }

  const current = existing as RoomSessionRow;
  if (current.member_role && current.member_role !== role) {
    throw new AppError(
      403,
      'ROLE_ALREADY_LOCKED',
      'Peran pengguna sudah dikunci untuk sesi ini.'
    );
  }

  const { data, error } = await supabaseAdmin
    .from('room_sessions')
    .update({ member_role: role, last_seen_at: nowIso })
    .eq('id', sessionId)
    .eq('room_code', roomCode)
    .select('*')
    .single();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as RoomSessionRow;
}

export async function revokeSession(sessionId: string): Promise<void> {
  const nowIso = new Date().toISOString();

  if (!supabaseAdmin) {
    await withLocalLock(async () => {
      const store = await readLocalStore();
      for (const s of Object.values(store.sessions)) {
        if (s.id === sessionId) {
          s.revoked_at = nowIso;
          store.sessions[s.token_hash] = s;
        }
      }
      await writeLocalStore(store);
    });
    return;
  }

  await supabaseAdmin
    .from('room_sessions')
    .update({ revoked_at: nowIso })
    .eq('id', sessionId);
}

export async function updateRoomName(
  roomCode: string,
  roomName: string
): Promise<RoomPublicConfig> {
  const nowIso = new Date().toISOString();

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const room = store.rooms[roomCode];
      if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      const updated = { ...room, room_name: roomName, updated_at: nowIso };
      store.rooms[roomCode] = updated;
      await writeLocalStore(store);
      return sanitizeRoomRow(updated);
    });
  }

  const { data, error } = await supabaseAdmin
    .from('rooms')
    .update({ room_name: roomName, updated_at: nowIso })
    .eq('room_code', roomCode)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error);
  return sanitizeRoomRow(data as RoomRow);
}

export async function updateRoomMemberName(
  roomCode: string,
  memberRole: UserId,
  displayName: string
): Promise<RoomPublicConfig> {
  const nowIso = new Date().toISOString();
  const patch =
    memberRole === 'user_1'
      ? { user_1_name: displayName, updated_at: nowIso }
      : { user_2_name: displayName, updated_at: nowIso };

  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const room = store.rooms[roomCode];
      if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      const updated = { ...room, ...patch };
      store.rooms[roomCode] = updated;
      await writeLocalStore(store);
      return sanitizeRoomRow(updated);
    });
  }

  const { data, error } = await supabaseAdmin
    .from('rooms')
    .update(patch)
    .eq('room_code', roomCode)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error);
  return sanitizeRoomRow(data as RoomRow);
}

export async function getRoomState(
  roomCode: string,
  memberRole: UserId | null,
  month?: number,
  year?: number
): Promise<RoomStatePayload> {
  if (!supabaseAdmin) {
    const store = await readLocalStore();
    const room = store.rooms[roomCode];
    if (!room) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');

    const transactions = sortTransactions(
      store.transactions.filter((t) => t.room_code === roomCode)
    );
    const goals = sortGoals(store.goals.filter((g) => g.room_code === roomCode));
    const contributions = sortContributions(
      store.contributions.filter((c) => c.room_code === roomCode)
    );

    return {
      room: sanitizeRoomRow(room),
      memberRole,
      transactions,
      goals,
      contributions,
      summary: computeRoomSummary(transactions, goals, contributions, month, year),
      storageMode: 'local',
    };
  }

  const [roomRes, txRes, goalsRes, savingsRes] = await Promise.all([
    supabaseAdmin.from('rooms').select('*').eq('room_code', roomCode).maybeSingle(),
    supabaseAdmin
      .from('transactions')
      .select('id, room_code, user_id, type, category, amount, note, transaction_date, created_at')
      .eq('room_code', roomCode)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('savings_goals')
      .select('id, room_code, title, target_amount, created_at')
      .eq('room_code', roomCode)
      .order('created_at', { ascending: true }),
    supabaseAdmin
      .from('savings')
      .select('id, room_code, goal_id, user_id, amount, note, created_at')
      .eq('room_code', roomCode)
      .order('created_at', { ascending: false }),
  ]);

  const firstErr = roomRes.error || txRes.error || goalsRes.error || savingsRes.error;
  if (firstErr) throw mapSupabaseError(firstErr);

  const roomRow = (roomRes.data as RoomRow | null) ?? null;
  if (!roomRow) throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');

  const transactions = sortTransactions(
    ((txRes.data as TransactionRow[] | null) ?? []).map((t) => ({
      ...t,
      amount: Number(t.amount),
    }))
  );
  const goals = sortGoals(
    ((goalsRes.data as SavingsGoalRow[] | null) ?? []).map((g) => ({
      ...g,
      target_amount: Number(g.target_amount),
    }))
  );
  const contributions = sortContributions(
    ((savingsRes.data as SavingsRow[] | null) ?? []).map((c) => ({
      ...c,
      amount: Number(c.amount),
    }))
  );

  return {
    room: sanitizeRoomRow(roomRow),
    memberRole,
    transactions,
    goals,
    contributions,
    summary: computeRoomSummary(transactions, goals, contributions, month, year),
    storageMode: 'supabase',
  };
}

export async function addTransaction(
  roomCode: string,
  memberRole: UserId,
  input: {
    type: TransactionType;
    category: string;
    amount: number;
    note: string;
    transaction_date: string;
    idempotency_key: string | null;
  }
): Promise<TransactionRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      if (!store.rooms[roomCode]) {
        throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      }

      if (input.idempotency_key) {
        const dup = store.transactions.find(
          (t) => t.room_code === roomCode && t.idempotency_key === input.idempotency_key
        );
        if (dup) return dup;
      }

      const item: TransactionRow = {
        id: crypto.randomUUID(),
        room_code: roomCode,
        user_id: memberRole,
        type: input.type,
        category: input.category,
        amount: input.amount,
        note: input.note,
        transaction_date: input.transaction_date,
        idempotency_key: input.idempotency_key,
        created_at: new Date().toISOString(),
      };
      store.transactions.unshift(item);
      await writeLocalStore(store);
      return item;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_add_transaction_atomic', {
    p_room_code: roomCode,
    p_user_id: memberRole,
    p_type: input.type,
    p_category: input.category,
    p_amount: input.amount,
    p_note: input.note,
    p_transaction_date: input.transaction_date,
    p_idempotency_key: input.idempotency_key,
  });

  if (error) throw mapSupabaseError(error);
  const row = data as TransactionRow;
  return { ...row, amount: Number(row.amount) };
}

export async function updateTransaction(
  roomCode: string,
  memberRole: UserId,
  id: string,
  input: {
    type: TransactionType;
    category: string;
    amount: number;
    note: string;
    transaction_date: string;
  }
): Promise<TransactionRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.transactions.findIndex(
        (t) => t.id === id && t.room_code === roomCode && t.user_id === memberRole
      );
      if (idx === -1) {
        throw new AppError(
          404,
          'NOT_FOUND_OR_FORBIDDEN',
          'Transaksi tidak ditemukan pada Room ini atau bukan milik Anda.'
        );
      }
      const updated: TransactionRow = {
        ...store.transactions[idx],
        type: input.type,
        category: input.category,
        amount: input.amount,
        note: input.note,
        transaction_date: input.transaction_date,
      };
      store.transactions[idx] = updated;
      await writeLocalStore(store);
      return updated;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_update_transaction_atomic', {
    p_id: id,
    p_room_code: roomCode,
    p_user_id: memberRole,
    p_type: input.type,
    p_category: input.category,
    p_amount: input.amount,
    p_note: input.note,
    p_transaction_date: input.transaction_date,
  });

  if (error) throw mapSupabaseError(error);
  const row = data as TransactionRow;
  return { ...row, amount: Number(row.amount) };
}

export async function deleteTransaction(
  roomCode: string,
  memberRole: UserId,
  id: string
): Promise<string> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.transactions.findIndex(
        (t) => t.id === id && t.room_code === roomCode && t.user_id === memberRole
      );
      if (idx === -1) {
        throw new AppError(
          404,
          'NOT_FOUND_OR_FORBIDDEN',
          'Transaksi tidak ditemukan pada Room ini atau bukan milik Anda.'
        );
      }
      store.transactions.splice(idx, 1);
      await writeLocalStore(store);
      return id;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_delete_transaction_atomic', {
    p_id: id,
    p_room_code: roomCode,
    p_user_id: memberRole,
  });

  if (error) throw mapSupabaseError(error);
  return String(data ?? id);
}

export async function addSavingsGoal(
  roomCode: string,
  input: { title: string; target_amount: number }
): Promise<SavingsGoalRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      if (!store.rooms[roomCode]) {
        throw new AppError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');
      }
      const goal: SavingsGoalRow = {
        id: crypto.randomUUID(),
        room_code: roomCode,
        title: input.title,
        target_amount: input.target_amount,
        created_at: new Date().toISOString(),
      };
      store.goals.push(goal);
      await writeLocalStore(store);
      return goal;
    });
  }

  const { data, error } = await supabaseAdmin
    .from('savings_goals')
    .insert({
      room_code: roomCode,
      title: input.title,
      target_amount: input.target_amount,
    })
    .select('id, room_code, title, target_amount, created_at')
    .single();

  if (error) throw mapSupabaseError(error);
  const row = data as SavingsGoalRow;
  return { ...row, target_amount: Number(row.target_amount) };
}

export async function updateSavingsGoal(
  roomCode: string,
  id: string,
  input: { title: string; target_amount: number }
): Promise<SavingsGoalRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.goals.findIndex((g) => g.id === id && g.room_code === roomCode);
      if (idx === -1) {
        throw new AppError(404, 'NOT_FOUND_OR_FORBIDDEN', 'Target tabungan tidak ditemukan di Room ini.');
      }
      const updated = {
        ...store.goals[idx],
        title: input.title,
        target_amount: input.target_amount,
      };
      store.goals[idx] = updated;
      await writeLocalStore(store);
      return updated;
    });
  }

  const { data, error } = await supabaseAdmin
    .from('savings_goals')
    .update({ title: input.title, target_amount: input.target_amount })
    .eq('id', id)
    .eq('room_code', roomCode)
    .select('id, room_code, title, target_amount, created_at')
    .maybeSingle();

  if (error) throw mapSupabaseError(error);
  if (!data) {
    throw new AppError(404, 'NOT_FOUND_OR_FORBIDDEN', 'Target tabungan tidak ditemukan di Room ini.');
  }
  const row = data as SavingsGoalRow;
  return { ...row, target_amount: Number(row.target_amount) };
}

export async function deleteSavingsGoal(roomCode: string, id: string): Promise<string> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.goals.findIndex((g) => g.id === id && g.room_code === roomCode);
      if (idx === -1) {
        throw new AppError(404, 'NOT_FOUND_OR_FORBIDDEN', 'Target tabungan tidak ditemukan di Room ini.');
      }
      store.goals.splice(idx, 1);
      store.contributions = store.contributions.filter(
        (c) => !(c.goal_id === id && c.room_code === roomCode)
      );
      await writeLocalStore(store);
      return id;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_delete_goal_atomic', {
    p_id: id,
    p_room_code: roomCode,
  });

  if (error) throw mapSupabaseError(error);
  return String(data ?? id);
}

export async function addContribution(
  roomCode: string,
  memberRole: UserId,
  input: {
    goal_id: string;
    amount: number;
    note: string;
    idempotency_key: string | null;
  }
): Promise<SavingsRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const goalExists = store.goals.some(
        (g) => g.id === input.goal_id && g.room_code === roomCode
      );
      if (!goalExists) {
        throw new AppError(404, 'NOT_FOUND_OR_FORBIDDEN', 'Target tabungan tidak ditemukan di Room ini.');
      }
      if (input.idempotency_key) {
        const dup = store.contributions.find(
          (c) => c.room_code === roomCode && c.idempotency_key === input.idempotency_key
        );
        if (dup) return dup;
      }
      const item: SavingsRow = {
        id: crypto.randomUUID(),
        room_code: roomCode,
        goal_id: input.goal_id,
        user_id: memberRole,
        amount: input.amount,
        note: input.note,
        idempotency_key: input.idempotency_key,
        created_at: new Date().toISOString(),
      };
      store.contributions.unshift(item);
      await writeLocalStore(store);
      return item;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_add_savings_atomic', {
    p_room_code: roomCode,
    p_goal_id: input.goal_id,
    p_user_id: memberRole,
    p_amount: input.amount,
    p_note: input.note,
    p_idempotency_key: input.idempotency_key,
  });

  if (error) throw mapSupabaseError(error);
  const row = data as SavingsRow;
  return { ...row, amount: Number(row.amount) };
}

export async function updateContribution(
  roomCode: string,
  memberRole: UserId,
  id: string,
  input: { amount: number; note: string }
): Promise<SavingsRow> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.contributions.findIndex(
        (c) => c.id === id && c.room_code === roomCode && c.user_id === memberRole
      );
      if (idx === -1) {
        throw new AppError(
          404,
          'NOT_FOUND_OR_FORBIDDEN',
          'Setoran tidak ditemukan pada Room ini atau bukan milik Anda.'
        );
      }
      const updated: SavingsRow = {
        ...store.contributions[idx],
        amount: input.amount,
        note: input.note,
      };
      store.contributions[idx] = updated;
      await writeLocalStore(store);
      return updated;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_update_savings_atomic', {
    p_id: id,
    p_room_code: roomCode,
    p_user_id: memberRole,
    p_amount: input.amount,
    p_note: input.note,
  });

  if (error) throw mapSupabaseError(error);
  const row = data as SavingsRow;
  return { ...row, amount: Number(row.amount) };
}

export async function deleteContribution(
  roomCode: string,
  memberRole: UserId,
  id: string
): Promise<string> {
  if (!supabaseAdmin) {
    return withLocalLock(async () => {
      const store = await readLocalStore();
      const idx = store.contributions.findIndex(
        (c) => c.id === id && c.room_code === roomCode && c.user_id === memberRole
      );
      if (idx === -1) {
        throw new AppError(
          404,
          'NOT_FOUND_OR_FORBIDDEN',
          'Setoran tidak ditemukan pada Room ini atau bukan milik Anda.'
        );
      }
      store.contributions.splice(idx, 1);
      await writeLocalStore(store);
      return id;
    });
  }

  const { data, error } = await supabaseAdmin.rpc('duokas_delete_savings_atomic', {
    p_id: id,
    p_room_code: roomCode,
    p_user_id: memberRole,
  });

  if (error) throw mapSupabaseError(error);
  return String(data ?? id);
}
