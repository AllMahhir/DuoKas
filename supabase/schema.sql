-- ============================================================
-- DuoKas Security-Hardened Multi-Room Schema, RLS & Atomic RPCs
-- Aman dijalankan ulang (idempotent) tanpa menghapus data yang ada
-- ============================================================
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS "pgcrypto";
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 1. Tabel Rooms (konfigurasi per room berdasarkan room_code)
CREATE TABLE IF NOT EXISTS public.rooms (
  room_code TEXT PRIMARY KEY CHECK (room_code ~ '^[A-Z0-9]{6}$'),
  room_name TEXT NOT NULL DEFAULT 'Kas Berdua' CHECK (length(trim(room_name)) BETWEEN 1 AND 60),
  user_1_name TEXT NOT NULL DEFAULT 'Pengguna 1' CHECK (length(trim(user_1_name)) BETWEEN 1 AND 40),
  user_2_name TEXT NOT NULL DEFAULT 'Pengguna 2' CHECK (length(trim(user_2_name)) BETWEEN 1 AND 40),
  pin_hash TEXT NOT NULL CHECK (length(pin_hash) >= 16),
  savings_target BIGINT NOT NULL DEFAULT 0 CHECK (savings_target >= 0 AND savings_target <= 1000000000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Transaksi (terisolasi ketat per room_code)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id TEXT NOT NULL CHECK (user_id IN ('user_1', 'user_2')),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category TEXT NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 60),
  amount BIGINT NOT NULL CHECK (amount > 0 AND amount <= 1000000000000),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Target Tabungan Bersama (terisolasi ketat per room_code)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
  target_amount BIGINT NOT NULL CHECK (target_amount > 0 AND target_amount <= 1000000000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Setoran Tabungan (savings, terisolasi ketat per room_code)
CREATE TABLE IF NOT EXISTS public.savings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  goal_id UUID REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL CHECK (user_id IN ('user_1', 'user_2')),
  amount BIGINT NOT NULL CHECK (amount > 0 AND amount <= 1000000000000),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel Sesi Server-Side Room (token hash HMAC-SHA256, tidak pernah menyimpan token asli)
CREATE TABLE IF NOT EXISTS public.room_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  member_role TEXT CHECK (member_role IN ('user_1', 'user_2')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Tabel Rate Limiting Percobaan PIN Server-Side
CREATE TABLE IF NOT EXISTS public.pin_rate_limits (
  scope_key TEXT PRIMARY KEY CHECK (length(scope_key) BETWEEN 3 AND 160),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  first_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- MIGRASI AMAN TANPA MENGHAPUS DATA LAMA
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'room_name'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN room_name TEXT NOT NULL DEFAULT 'Kas Berdua';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'user_1_name'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN user_1_name TEXT NOT NULL DEFAULT 'Pengguna 1';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'user_2_name'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN user_2_name TEXT NOT NULL DEFAULT 'Pengguna 2';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'pin_hash'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN pin_hash TEXT NOT NULL DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'savings_target'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN savings_target BIGINT NOT NULL DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'rooms' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.rooms ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'room_code'
  ) THEN
    ALTER TABLE public.transactions ADD COLUMN room_code TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'idempotency_key'
  ) THEN
    ALTER TABLE public.transactions ADD COLUMN idempotency_key TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'savings_goals' AND column_name = 'room_code'
  ) THEN
    ALTER TABLE public.savings_goals ADD COLUMN room_code TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'savings' AND column_name = 'idempotency_key'
  ) THEN
    ALTER TABLE public.savings ADD COLUMN idempotency_key TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'transactions' AND constraint_name = 'transactions_user_id_fkey'
  ) THEN
    ALTER TABLE public.transactions DROP CONSTRAINT transactions_user_id_fkey;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_room_date
  ON public.transactions (room_code, transaction_date DESC, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_room_idempotency
  ON public.transactions (room_code, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_savings_goals_room
  ON public.savings_goals (room_code, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_savings_room_goal
  ON public.savings (room_code, goal_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_savings_room_idempotency
  ON public.savings (room_code, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_room_sessions_room_expires
  ON public.room_sessions (room_code, expires_at);

-- ============================================================
-- LOCKDOWN HAK AKSES (GRANT / REVOKE) & ROW LEVEL SECURITY (RLS)
-- Hanya backend server menggunakan service_role yang diizinkan mengakses tabel.
-- Klien anon/authenticated TIDAK memiliki akses baca/tulis langsung ke tabel mana pun.
-- ============================================================
REVOKE ALL PRIVILEGES ON TABLE public.rooms FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.transactions FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.savings_goals FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.savings FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.room_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.pin_rate_limits FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC, anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE ALL PRIVILEGES ON SEQUENCES FROM PUBLIC, anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE ALL PRIVILEGES ON ROUTINES FROM PUBLIC, anon, authenticated;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

GRANT USAGE ON SCHEMA public TO postgres, service_role;
GRANT ALL PRIVILEGES ON TABLE
  public.rooms,
  public.transactions,
  public.savings_goals,
  public.savings,
  public.room_sessions,
  public.pin_rate_limits
  TO postgres, service_role;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pin_rate_limits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rooms FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.savings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.room_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.pin_rate_limits FORCE ROW LEVEL SECURITY;

-- Hapus seluruh policy lama yang permisif dan ganti dengan kebijakan tolak-semua untuk anon/authenticated
DROP POLICY IF EXISTS "rooms_select" ON public.rooms;
DROP POLICY IF EXISTS "rooms_insert" ON public.rooms;
DROP POLICY IF EXISTS "rooms_update" ON public.rooms;
DROP POLICY IF EXISTS "rooms_deny_client" ON public.rooms;
CREATE POLICY "rooms_deny_client" ON public.rooms
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "transactions_select" ON public.transactions;
DROP POLICY IF EXISTS "transactions_insert" ON public.transactions;
DROP POLICY IF EXISTS "transactions_update" ON public.transactions;
DROP POLICY IF EXISTS "transactions_delete" ON public.transactions;
DROP POLICY IF EXISTS "transactions_deny_client" ON public.transactions;
CREATE POLICY "transactions_deny_client" ON public.transactions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "savings_goals_select" ON public.savings_goals;
DROP POLICY IF EXISTS "savings_goals_insert" ON public.savings_goals;
DROP POLICY IF EXISTS "savings_goals_update" ON public.savings_goals;
DROP POLICY IF EXISTS "savings_goals_delete" ON public.savings_goals;
DROP POLICY IF EXISTS "savings_goals_deny_client" ON public.savings_goals;
CREATE POLICY "savings_goals_deny_client" ON public.savings_goals
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "savings_select" ON public.savings;
DROP POLICY IF EXISTS "savings_insert" ON public.savings;
DROP POLICY IF EXISTS "savings_update" ON public.savings;
DROP POLICY IF EXISTS "savings_delete" ON public.savings;
DROP POLICY IF EXISTS "savings_deny_client" ON public.savings;
CREATE POLICY "savings_deny_client" ON public.savings
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "room_sessions_deny_client" ON public.room_sessions;
CREATE POLICY "room_sessions_deny_client" ON public.room_sessions
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "pin_rate_limits_deny_client" ON public.pin_rate_limits;
CREATE POLICY "pin_rate_limits_deny_client" ON public.pin_rate_limits
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Lockdown tabel legacy bila masih tersisa dari versi lama
DO $$
DECLARE
  legacy_tbl TEXT;
BEGIN
  FOREACH legacy_tbl IN ARRAY ARRAY['app_settings', 'users_profile', 'savings_contributions']
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = legacy_tbl
    ) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', legacy_tbl);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', legacy_tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', legacy_tbl);
      EXECUTE format('DROP POLICY IF EXISTS "legacy_deny_client" ON public.%I', legacy_tbl);
      EXECUTE format(
        'CREATE POLICY "legacy_deny_client" ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
        legacy_tbl
      );
    END IF;
  END LOOP;
END $$;

-- Nonaktifkan broadcast publik supabase_realtime untuk tabel sensitif agar klien anon tidak dapat mengintip event
DO $$
DECLARE
  pub_tbl TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication
    WHERE pubname = 'supabase_realtime' AND NOT puballtables
  ) THEN
    FOREACH pub_tbl IN ARRAY ARRAY['rooms', 'transactions', 'savings_goals', 'savings']
    LOOP
      IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = pub_tbl
      ) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', pub_tbl);
        EXCEPTION WHEN OTHERS THEN
          NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

-- ============================================================
-- FUNGSI TRANSAKSI ATOMIK (Hanya dieksekusi oleh service_role)
-- ============================================================
CREATE OR REPLACE FUNCTION public.duokas_create_room_atomic(
  p_room_code TEXT,
  p_room_name TEXT,
  p_user_1_name TEXT,
  p_user_2_name TEXT,
  p_pin_hash TEXT,
  p_goal_title TEXT DEFAULT NULL,
  p_goal_target BIGINT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room public.rooms%ROWTYPE;
BEGIN
  INSERT INTO public.rooms (
    room_code, room_name, user_1_name, user_2_name, pin_hash, savings_target, updated_at
  )
  VALUES (
    p_room_code,
    trim(p_room_name),
    trim(p_user_1_name),
    trim(p_user_2_name),
    p_pin_hash,
    GREATEST(COALESCE(p_goal_target, 0), 0),
    NOW()
  )
  RETURNING * INTO v_room;

  IF COALESCE(p_goal_target, 0) > 0 THEN
    INSERT INTO public.savings_goals (room_code, title, target_amount)
    VALUES (
      p_room_code,
      COALESCE(NULLIF(trim(p_goal_title), ''), 'Tabungan Bersama'),
      p_goal_target
    );
  END IF;

  RETURN to_jsonb(v_room) - 'pin_hash';
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_add_transaction_atomic(
  p_room_code TEXT,
  p_user_id TEXT,
  p_type TEXT,
  p_category TEXT,
  p_amount BIGINT,
  p_note TEXT,
  p_transaction_date DATE,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.transactions%ROWTYPE;
  v_created public.transactions%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE room_code = p_room_code) THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.transactions
    WHERE room_code = p_room_code AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;

    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    room_code, user_id, type, category, amount, note, transaction_date, idempotency_key
  )
  VALUES (
    p_room_code,
    p_user_id,
    p_type,
    trim(p_category),
    p_amount,
    COALESCE(trim(p_note), ''),
    p_transaction_date,
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_update_transaction_atomic(
  p_id UUID,
  p_room_code TEXT,
  p_user_id TEXT,
  p_type TEXT,
  p_category TEXT,
  p_amount BIGINT,
  p_note TEXT,
  p_transaction_date DATE
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated public.transactions%ROWTYPE;
BEGIN
  UPDATE public.transactions
  SET
    type = p_type,
    category = trim(p_category),
    amount = p_amount,
    note = COALESCE(trim(p_note), ''),
    transaction_date = p_transaction_date
  WHERE id = p_id
    AND room_code = p_room_code
    AND user_id = p_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRANSACTION_NOT_FOUND_OR_FORBIDDEN';
  END IF;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_delete_transaction_atomic(
  p_id UUID,
  p_room_code TEXT,
  p_user_id TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted_id UUID;
BEGIN
  DELETE FROM public.transactions
  WHERE id = p_id
    AND room_code = p_room_code
    AND user_id = p_user_id
  RETURNING id INTO v_deleted_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRANSACTION_NOT_FOUND_OR_FORBIDDEN';
  END IF;

  RETURN v_deleted_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_add_savings_atomic(
  p_room_code TEXT,
  p_goal_id UUID,
  p_user_id TEXT,
  p_amount BIGINT,
  p_note TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.savings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.savings%ROWTYPE;
  v_created public.savings%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.savings_goals
    WHERE id = p_goal_id AND room_code = p_room_code
  ) THEN
    RAISE EXCEPTION 'GOAL_NOT_FOUND_IN_ROOM';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.savings
    WHERE room_code = p_room_code AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;

    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  INSERT INTO public.savings (
    room_code, goal_id, user_id, amount, note, idempotency_key
  )
  VALUES (
    p_room_code,
    p_goal_id,
    p_user_id,
    p_amount,
    COALESCE(trim(p_note), ''),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_update_savings_atomic(
  p_id UUID,
  p_room_code TEXT,
  p_user_id TEXT,
  p_amount BIGINT,
  p_note TEXT
)
RETURNS public.savings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated public.savings%ROWTYPE;
BEGIN
  UPDATE public.savings
  SET
    amount = p_amount,
    note = COALESCE(trim(p_note), '')
  WHERE id = p_id
    AND room_code = p_room_code
    AND user_id = p_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SAVINGS_NOT_FOUND_OR_FORBIDDEN';
  END IF;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_delete_savings_atomic(
  p_id UUID,
  p_room_code TEXT,
  p_user_id TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted_id UUID;
BEGIN
  DELETE FROM public.savings
  WHERE id = p_id
    AND room_code = p_room_code
    AND user_id = p_user_id
  RETURNING id INTO v_deleted_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SAVINGS_NOT_FOUND_OR_FORBIDDEN';
  END IF;

  RETURN v_deleted_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.duokas_delete_goal_atomic(
  p_id UUID,
  p_room_code TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted_id UUID;
BEGIN
  DELETE FROM public.savings
  WHERE goal_id = p_id AND room_code = p_room_code;

  DELETE FROM public.savings_goals
  WHERE id = p_id AND room_code = p_room_code
  RETURNING id INTO v_deleted_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GOAL_NOT_FOUND_IN_ROOM';
  END IF;

  RETURN v_deleted_id;
END;
$$;

REVOKE ALL ON FUNCTION public.duokas_create_room_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_add_transaction_atomic(TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT, DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_update_transaction_atomic(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_delete_transaction_atomic(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_add_savings_atomic(TEXT, UUID, TEXT, BIGINT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_update_savings_atomic(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_delete_savings_atomic(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duokas_delete_goal_atomic(UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.duokas_create_room_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BIGINT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_add_transaction_atomic(TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT, DATE, TEXT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_update_transaction_atomic(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT, DATE) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_delete_transaction_atomic(UUID, TEXT, TEXT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_add_savings_atomic(TEXT, UUID, TEXT, BIGINT, TEXT, TEXT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_update_savings_atomic(UUID, TEXT, TEXT, BIGINT, TEXT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_delete_savings_atomic(UUID, TEXT, TEXT) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.duokas_delete_goal_atomic(UUID, TEXT) TO postgres, service_role;

NOTIFY pgrst, 'reload schema';
