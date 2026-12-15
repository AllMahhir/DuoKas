import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  addContribution,
  addSavingsGoal,
  addTransaction,
  AppError,
  bindSessionRole,
  checkPinRateLimit,
  clearPinRateLimit,
  createRoom,
  createSession,
  deleteContribution,
  deleteSavingsGoal,
  deleteTransaction,
  getRoomState,
  getRoomWithPinHash,
  getStorageMode,
  getValidSession,
  recordPinFailure,
  revokeSession,
  updateContribution,
  updateRoomMemberName,
  updateRoomName,
  updateRoomPinHash,
  updateSavingsGoal,
  updateTransaction,
} from './repository.ts';
import {
  hashPinArgon2,
  sanitizeRoomRow,
  validateAmount,
  validateCategory,
  validateDisplayName,
  validateGoalTitle,
  validateIdempotencyKey,
  validateIsoDate,
  validateNote,
  validateOptionalAmount,
  validatePin,
  validateRoomCode,
  validateRoomName,
  validateTransactionType,
  validateUserId,
  validateUuid,
  verifyPinWithMigration,
} from './security.ts';
import {
  broadcastRoomUpdate,
  disconnectSessionStreams,
  registerSseClient,
  unregisterSseClient,
} from './sse.ts';
import type { RoomRow, RoomSessionRow } from './types.ts';

interface AuthenticatedRequest extends Request {
  auth?: {
    session: RoomSessionRow;
    room: RoomRow;
  };
}

interface IpWindowEntry {
  count: number;
  resetAt: number;
}

function createIpRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, IpWindowEntry>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const existing = hits.get(ip);

    if (!existing || existing.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (v.resetAt <= now) hits.delete(k);
        }
      }
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Terlalu banyak permintaan. Coba lagi dalam ${retryAfter} detik.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

function getAllowedOrigin(req: Request): string | null {
  const origin = req.headers.origin;
  if (!origin) return null;

  try {
    const parsedOrigin = new URL(origin);
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        const parsedApp = new URL(appUrl);
        if (parsedOrigin.origin === parsedApp.origin) {
          return parsedOrigin.origin;
        }
      } catch {
        // ignore invalid APP_URL
      }
    }

    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    if (host && parsedOrigin.host === host) {
      return parsedOrigin.origin;
    }
  } catch {
    return null;
  }

  return null;
}

function getClientIpKey(req: Request): string {
  const raw = (req.ip || 'unknown').replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 64);
  return raw || 'unknown';
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length >= 24 && token.length <= 256 ? token : null;
}

async function requireSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Sesi autentikasi tidak ditemukan. Silakan masuk dengan Kode Room dan PIN.',
      });
      return;
    }

    const active = await getValidSession(token);
    if (!active) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_EXPIRED',
        error: 'Sesi Anda tidak valid atau telah berakhir. Silakan masuk ulang.',
      });
      return;
    }

    req.auth = active;
    next();
  } catch (err) {
    next(err);
  }
}

function requireMemberRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.auth?.session.member_role) {
    res.status(403).json({
      ok: false,
      code: 'ROLE_REQUIRED',
      error: 'Pilih identitas Pengguna 1 atau Pengguna 2 terlebih dahulu.',
    });
    return;
  }
  next();
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers across all responses (keep iframe compatibility by not sending X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Strict same-origin / allowlisted Origin check for /api/* (no wildcard CORS)
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Vary', 'Origin');

    const originHeader = req.headers.origin;
    if (originHeader) {
      const allowed = getAllowedOrigin(req);
      if (!allowed) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          error: 'Origin tidak diizinkan mengakses API ini.',
        });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', allowed);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Idempotency-Key'
      );
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });

  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', createIpRateLimiter(180, 60_000));

  const authRateLimiter = createIpRateLimiter(25, 60_000);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: getStorageMode(),
    });
  });

  // 1. Create Room
  app.post('/api/rooms/create', authRateLimiter, async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const roomName = validateRoomName(body.room_name, true);
      const u1 = validateDisplayName(body.user_1_name);
      const u2 = validateDisplayName(body.user_2_name);
      const pin = validatePin(body.pin);
      const goalTitle = validateGoalTitle(body.initial_goal_title, true);
      const goalTarget = validateOptionalAmount(body.initial_goal_target);

      if (!roomName || !u1 || !u2) {
        res.status(400).json({
          ok: false,
          error: 'Nama Room, Pengguna 1, dan Pengguna 2 wajib diisi dengan format valid.',
        });
        return;
      }
      if (!pin) {
        res.status(400).json({
          ok: false,
          error: 'PIN Room harus terdiri dari 4 hingga 6 digit angka.',
        });
        return;
      }
      if (goalTarget === null || !goalTitle) {
        res.status(400).json({
          ok: false,
          error: 'Target tabungan awal tidak valid.',
        });
        return;
      }

      const pinHash = await hashPinArgon2(pin);
      const room = await createRoom({
        room_name: roomName,
        user_1_name: u1,
        user_2_name: u2,
        pin_hash: pinHash,
        initial_goal_title: goalTitle,
        initial_goal_target: goalTarget,
      });

      const { token } = await createSession(room.room_code, null);
      res.status(201).json({
        ok: true,
        room,
        sessionToken: token,
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Join / Open Existing Room with Rate-Limited PIN Verification
  app.post('/api/rooms/join', authRateLimiter, async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const roomCode = validateRoomCode(body.room_code);
      const pin = validatePin(body.pin);

      if (!roomCode) {
        res.status(400).json({
          ok: false,
          error: 'Kode Room harus 6 karakter alfanumerik (contoh: DK8492).',
        });
        return;
      }
      if (!pin) {
        res.status(400).json({
          ok: false,
          error: 'Masukkan PIN 4 hingga 6 digit angka.',
        });
        return;
      }

      const ipKey = getClientIpKey(req);
      const roomScope = `join:${ipKey}:${roomCode}`;
      const globalScope = `join_ip:${ipKey}`;

      const [roomLimit, ipLimit] = await Promise.all([
        checkPinRateLimit(roomScope),
        checkPinRateLimit(globalScope),
      ]);

      if (!roomLimit.allowed || !ipLimit.allowed) {
        const wait = Math.max(roomLimit.retryAfterSeconds, ipLimit.retryAfterSeconds);
        res.setHeader('Retry-After', String(wait));
        res.status(429).json({
          ok: false,
          code: 'PIN_RATE_LIMITED',
          retryAfterSeconds: wait,
          error: `Terlalu banyak percobaan gagal. Tunggu ${wait} detik sebelum mencoba lagi.`,
        });
        return;
      }

      const roomRow = await getRoomWithPinHash(roomCode);
      if (!roomRow) {
        const failure = await recordPinFailure(globalScope);
        if (failure.locked) {
          res.setHeader('Retry-After', String(failure.retryAfterSeconds));
        }
        res.status(401).json({
          ok: false,
          code: 'INVALID_ROOM_CREDENTIALS',
          error: 'Kode Room atau PIN tidak valid.',
        });
        return;
      }

      const verified = await verifyPinWithMigration(pin, roomRow.pin_hash);
      if (!verified.valid) {
        const [rFail, gFail] = await Promise.all([
          recordPinFailure(roomScope),
          recordPinFailure(globalScope),
        ]);
        const wait = Math.max(rFail.retryAfterSeconds, gFail.retryAfterSeconds);
        if (wait > 0) {
          res.setHeader('Retry-After', String(wait));
          res.status(429).json({
            ok: false,
            code: 'PIN_RATE_LIMITED',
            retryAfterSeconds: wait,
            error: `PIN salah berulang kali. Coba lagi dalam ${wait} detik.`,
          });
          return;
        }
        res.status(401).json({
          ok: false,
          code: 'INVALID_ROOM_CREDENTIALS',
          error: 'Kode Room atau PIN tidak valid.',
        });
        return;
      }

      await Promise.all([
        clearPinRateLimit(roomScope),
        clearPinRateLimit(globalScope),
        verified.upgradedHash
          ? updateRoomPinHash(roomCode, verified.upgradedHash)
          : Promise.resolve(null),
      ]);

      const { token } = await createSession(roomCode, null);
      res.json({
        ok: true,
        room: sanitizeRoomRow(roomRow),
        sessionToken: token,
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Verify Current Session
  app.get('/api/auth/session', requireSession, async (req: AuthenticatedRequest, res) => {
    const { session, room } = req.auth!;
    res.json({
      ok: true,
      room: sanitizeRoomRow(room),
      memberRole: session.member_role,
      storageMode: getStorageMode(),
    });
  });

  // 4. Logout (Server-side session revocation)
  app.post('/api/auth/logout', requireSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { session } = req.auth!;
      await revokeSession(session.id);
      disconnectSessionStreams(session.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // 5. Re-verify PIN for active session (rate-limited)
  app.post(
    '/api/rooms/verify-pin',
    authRateLimiter,
    requireSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { room } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const pin = validatePin(body.pin);
        if (!pin) {
          res.status(400).json({ ok: false, error: 'PIN harus 4 hingga 6 digit angka.' });
          return;
        }

        const scope = `verify:${getClientIpKey(req)}:${room.room_code}`;
        const limit = await checkPinRateLimit(scope);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSeconds));
          res.status(429).json({
            ok: false,
            code: 'PIN_RATE_LIMITED',
            error: `Terlalu banyak percobaan gagal. Tunggu ${limit.retryAfterSeconds} detik.`,
          });
          return;
        }

        const verified = await verifyPinWithMigration(pin, room.pin_hash);
        if (!verified.valid) {
          const fail = await recordPinFailure(scope);
          if (fail.locked) {
            res.setHeader('Retry-After', String(fail.retryAfterSeconds));
            res.status(429).json({
              ok: false,
              code: 'PIN_RATE_LIMITED',
              error: `Terlalu banyak percobaan gagal. Tunggu ${fail.retryAfterSeconds} detik.`,
            });
            return;
          }
          res.status(401).json({ ok: false, error: 'PIN tidak sesuai.' });
          return;
        }

        await clearPinRateLimit(scope);
        if (verified.upgradedHash) {
          await updateRoomPinHash(room.room_code, verified.upgradedHash);
        }
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // 6. Bind Member Role (user_1 or user_2) to Server Session
  app.post('/api/rooms/select-role', requireSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { session } = req.auth!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const role = validateUserId(body.role);
      if (!role) {
        res.status(400).json({ ok: false, error: 'Pilihan identitas pengguna tidak valid.' });
        return;
      }

      const updated = await bindSessionRole(session.id, session.room_code, role);
      res.json({
        ok: true,
        memberRole: updated.member_role,
      });
    } catch (err) {
      next(err);
    }
  });

  // 7. Get Authoritative Room State + Server-Calculated Balances
  app.get('/api/rooms/state', requireSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { session } = req.auth!;
      const qMonth = req.query.month !== undefined ? Number(req.query.month) : undefined;
      const qYear = req.query.year !== undefined ? Number(req.query.year) : undefined;
      const month =
        qMonth !== undefined && Number.isInteger(qMonth) && qMonth >= 0 && qMonth <= 11
          ? qMonth
          : undefined;
      const year =
        qYear !== undefined && Number.isInteger(qYear) && qYear >= 2000 && qYear <= 2100
          ? qYear
          : undefined;

      const state = await getRoomState(session.room_code, session.member_role, month, year);
      res.json({ ok: true, ...state });
    } catch (err) {
      next(err);
    }
  });

  // 8. Authenticated SSE Stream scoped strictly to session.room_code
  app.get('/api/rooms/events', requireSession, (req: AuthenticatedRequest, res) => {
    const { session } = req.auth!;
    const clientId = crypto.randomUUID();

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ room_code: session.room_code })}\n\n`);
    registerSseClient(clientId, session.room_code, session.id, res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        unregisterSseClient(clientId);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unregisterSseClient(clientId);
    });
  });

  // 9. Update Room Name
  app.patch(
    '/api/rooms/name',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const roomName = validateRoomName(body.room_name, false);
        if (!roomName) {
          res.status(400).json({ ok: false, error: 'Nama Room harus 1 hingga 60 karakter.' });
          return;
        }
        const room = await updateRoomName(session.room_code, roomName);
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, room });
      } catch (err) {
        next(err);
      }
    }
  );

  // 10. Update Own Profile Name (strictly uses session.member_role)
  app.patch(
    '/api/rooms/profile',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const displayName = validateDisplayName(body.display_name);
        if (!displayName) {
          res.status(400).json({
            ok: false,
            error: 'Nama tampilan harus diisi (maksimal 40 karakter).',
          });
          return;
        }
        const room = await updateRoomMemberName(
          session.room_code,
          session.member_role!,
          displayName
        );
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, room });
      } catch (err) {
        next(err);
      }
    }
  );

  // 11. Change Shared PIN (requires current PIN verification + rate limiting)
  app.patch(
    '/api/rooms/pin',
    authRateLimiter,
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { room } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const currentPin = validatePin(body.current_pin);
        const newPin = validatePin(body.new_pin);

        if (!currentPin) {
          res.status(400).json({
            ok: false,
            error: 'Masukkan PIN Room saat ini (4–6 digit angka).',
          });
          return;
        }
        if (!newPin) {
          res.status(400).json({
            ok: false,
            error: 'PIN baru harus terdiri dari 4 hingga 6 digit angka.',
          });
          return;
        }

        const scope = `changepin:${getClientIpKey(req)}:${room.room_code}`;
        const limit = await checkPinRateLimit(scope);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSeconds));
          res.status(429).json({
            ok: false,
            error: `Terlalu banyak percobaan PIN gagal. Tunggu ${limit.retryAfterSeconds} detik.`,
          });
          return;
        }

        const verified = await verifyPinWithMigration(currentPin, room.pin_hash);
        if (!verified.valid) {
          const fail = await recordPinFailure(scope);
          if (fail.locked) {
            res.setHeader('Retry-After', String(fail.retryAfterSeconds));
          }
          res.status(401).json({
            ok: false,
            error: 'PIN saat ini tidak sesuai.',
          });
          return;
        }

        await clearPinRateLimit(scope);
        const nextHash = await hashPinArgon2(newPin);
        const updatedRoom = await updateRoomPinHash(room.room_code, nextHash);
        broadcastRoomUpdate(room.room_code);
        res.json({ ok: true, room: updatedRoom });
      } catch (err) {
        next(err);
      }
    }
  );

  // 12. Transactions CRUD (room_code & user_id strictly derived from verified server session)
  app.post(
    '/api/transactions',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const type = validateTransactionType(body.type);
        const category = type ? validateCategory(body.category, type) : null;
        const amount = validateAmount(body.amount);
        const note = validateNote(body.note);
        const transactionDate = validateIsoDate(body.transaction_date);
        const idempotencyKey = validateIdempotencyKey(
          req.headers['idempotency-key'] ?? body.idempotency_key
        );

        if (!type || !category || amount === null || note === null || !transactionDate) {
          res.status(400).json({
            ok: false,
            error: 'Data transaksi tidak valid. Periksa nominal, jenis, kategori, dan tanggal.',
          });
          return;
        }

        const created = await addTransaction(session.room_code, session.member_role!, {
          type,
          category,
          amount,
          note,
          transaction_date: transactionDate,
          idempotency_key: idempotencyKey,
        });
        broadcastRoomUpdate(session.room_code);
        res.status(201).json({ ok: true, transaction: created });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/transactions/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID transaksi tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const type = validateTransactionType(body.type);
        const category = type ? validateCategory(body.category, type) : null;
        const amount = validateAmount(body.amount);
        const note = validateNote(body.note);
        const transactionDate = validateIsoDate(body.transaction_date);

        if (!type || !category || amount === null || note === null || !transactionDate) {
          res.status(400).json({
            ok: false,
            error: 'Data pembaruan transaksi tidak valid.',
          });
          return;
        }

        const updated = await updateTransaction(session.room_code, session.member_role!, id, {
          type,
          category,
          amount,
          note,
          transaction_date: transactionDate,
        });
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, transaction: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/transactions/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID transaksi tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const confirmText =
          typeof body.confirmText === 'string' ? body.confirmText.trim().toLowerCase() : '';
        if (confirmText !== 'hapus') {
          res.status(400).json({
            ok: false,
            error: 'Konfirmasi wajib dengan mengetik kata "hapus".',
          });
          return;
        }

        await deleteTransaction(session.room_code, session.member_role!, id);
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, id });
      } catch (err) {
        next(err);
      }
    }
  );

  // 13. Savings Goals CRUD
  app.post(
    '/api/goals',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const title = validateGoalTitle(body.title, false);
        const targetAmount = validateAmount(body.target_amount);

        if (!title || targetAmount === null) {
          res.status(400).json({
            ok: false,
            error: 'Nama dan nominal target tabungan tidak valid.',
          });
          return;
        }

        const goal = await addSavingsGoal(session.room_code, {
          title,
          target_amount: targetAmount,
        });
        broadcastRoomUpdate(session.room_code);
        res.status(201).json({ ok: true, goal });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/goals/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID target tabungan tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const title = validateGoalTitle(body.title, false);
        const targetAmount = validateAmount(body.target_amount);

        if (!title || targetAmount === null) {
          res.status(400).json({
            ok: false,
            error: 'Nama dan nominal target tabungan tidak valid.',
          });
          return;
        }

        const goal = await updateSavingsGoal(session.room_code, id, {
          title,
          target_amount: targetAmount,
        });
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, goal });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/goals/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID target tabungan tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const confirmText =
          typeof body.confirmText === 'string' ? body.confirmText.trim().toLowerCase() : '';
        if (confirmText !== 'hapus') {
          res.status(400).json({
            ok: false,
            error: 'Konfirmasi wajib dengan mengetik kata "hapus".',
          });
          return;
        }

        await deleteSavingsGoal(session.room_code, id);
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, id });
      } catch (err) {
        next(err);
      }
    }
  );

  // 14. Savings Deposits CRUD (strictly derived room_code + user_id + goal ownership verified)
  app.post(
    '/api/savings',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const body = (req.body ?? {}) as Record<string, unknown>;
        const goalId = validateUuid(body.goal_id);
        const amount = validateAmount(body.amount);
        const note = validateNote(body.note);
        const idempotencyKey = validateIdempotencyKey(
          req.headers['idempotency-key'] ?? body.idempotency_key
        );

        if (!goalId || amount === null || note === null) {
          res.status(400).json({
            ok: false,
            error: 'Data setoran tabungan tidak valid.',
          });
          return;
        }

        const contribution = await addContribution(session.room_code, session.member_role!, {
          goal_id: goalId,
          amount,
          note,
          idempotency_key: idempotencyKey,
        });
        broadcastRoomUpdate(session.room_code);
        res.status(201).json({ ok: true, contribution });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/savings/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID setoran tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const amount = validateAmount(body.amount);
        const note = validateNote(body.note);

        if (amount === null || note === null) {
          res.status(400).json({
            ok: false,
            error: 'Data pembaruan setoran tidak valid.',
          });
          return;
        }

        const contribution = await updateContribution(
          session.room_code,
          session.member_role!,
          id,
          { amount, note }
        );
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, contribution });
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/savings/:id',
    requireSession,
    requireMemberRole,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const { session } = req.auth!;
        const id = validateUuid(req.params.id);
        if (!id) {
          res.status(400).json({ ok: false, error: 'ID setoran tidak valid.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const confirmText =
          typeof body.confirmText === 'string' ? body.confirmText.trim().toLowerCase() : '';
        if (confirmText !== 'hapus') {
          res.status(400).json({
            ok: false,
            error: 'Konfirmasi wajib dengan mengetik kata "hapus".',
          });
          return;
        }

        await deleteContribution(session.room_code, session.member_role!, id);
        broadcastRoomUpdate(session.room_code);
        res.json({ ok: true, id });
      } catch (err) {
        next(err);
      }
    }
  );

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
  });

  // Centralized non-leaking error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        ok: false,
        code: err.code,
        error: err.message,
      });
      return;
    }

    if (err instanceof SyntaxError && 'status' in err) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_JSON',
        error: 'Format JSON permintaan tidak valid.',
      });
      return;
    }

    res.status(500).json({
      ok: false,
      code: 'INTERNAL_ERROR',
      error: 'Terjadi kesalahan internal pada server.',
    });
  });

  return app;
}
