-- ============================================================
-- DuoKas Multi-Room Supabase Database Schema, Grants & RLS Policies
-- Jalankan skrip ini di SQL Editor proyek Supabase Anda.
-- Aman dijalankan ulang (idempoten) baik untuk proyek baru maupun upgrade.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Pastikan schema public dapat diakses oleh role API Supabase
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

-- 1. Tabel Rooms (konfigurasi room, nama user 1 & 2, PIN hash, dan target tabungan)
CREATE TABLE IF NOT EXISTS public.rooms (
  room_code TEXT PRIMARY KEY CHECK (room_code ~ '^[A-Z0-9]{6}$'),
  room_name TEXT NOT NULL DEFAULT 'Kas Berdua',
  user_1_name TEXT NOT NULL DEFAULT 'Pengguna 1',
  user_2_name TEXT NOT NULL DEFAULT 'Pengguna 2',
  pin_hash TEXT NOT NULL,
  savings_target BIGINT NOT NULL DEFAULT 0 CHECK (savings_target >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Transaksi Keuangan (terisolasi per room_code)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id TEXT NOT NULL CHECK (user_id IN ('user_1', 'user_2')),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Target Tabungan Bersama (terisolasi per room_code)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  title TEXT NOT NULL,
  target_amount BIGINT NOT NULL CHECK (target_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Setoran Tabungan (savings) terisolasi per room_code
CREATE TABLE IF NOT EXISTS public.savings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE ON UPDATE CASCADE,
  goal_id UUID REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL CHECK (user_id IN ('user_1', 'user_2')),
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrasi aman bila proyek sebelumnya memakai skema single-room v1
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'room_code'
  ) THEN
    ALTER TABLE public.transactions ADD COLUMN room_code TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'savings_goals' AND column_name = 'room_code'
  ) THEN
    ALTER TABLE public.savings_goals ADD COLUMN room_code TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'transactions' AND constraint_name = 'transactions_user_id_fkey'
  ) THEN
    ALTER TABLE public.transactions DROP CONSTRAINT transactions_user_id_fkey;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_room_date ON public.transactions (room_code, transaction_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_savings_goals_room ON public.savings_goals (room_code, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_savings_room_goal ON public.savings (room_code, goal_id, created_at DESC);

-- ============================================================
-- TABLE GRANTS FOR SUPABASE API ROLES
-- ============================================================
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO postgres, anon, authenticated, service_role;

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings ENABLE ROW LEVEL SECURITY;

-- Policies: rooms
DROP POLICY IF EXISTS "rooms_select" ON public.rooms;
CREATE POLICY "rooms_select" ON public.rooms
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "rooms_insert" ON public.rooms;
CREATE POLICY "rooms_insert" ON public.rooms
  FOR INSERT TO anon, authenticated
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND length(pin_hash) >= 16);

DROP POLICY IF EXISTS "rooms_update" ON public.rooms;
CREATE POLICY "rooms_update" ON public.rooms
  FOR UPDATE TO anon, authenticated
  USING (room_code ~ '^[A-Z0-9]{6}$')
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND length(pin_hash) >= 16);

-- Policies: transactions
DROP POLICY IF EXISTS "transactions_select" ON public.transactions;
CREATE POLICY "transactions_select" ON public.transactions
  FOR SELECT TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

DROP POLICY IF EXISTS "transactions_insert" ON public.transactions;
CREATE POLICY "transactions_insert" ON public.transactions
  FOR INSERT TO anon, authenticated
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND amount > 0 AND type IN ('income', 'expense') AND user_id IN ('user_1', 'user_2'));

DROP POLICY IF EXISTS "transactions_update" ON public.transactions;
CREATE POLICY "transactions_update" ON public.transactions
  FOR UPDATE TO anon, authenticated
  USING (room_code ~ '^[A-Z0-9]{6}$')
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND amount > 0 AND type IN ('income', 'expense') AND user_id IN ('user_1', 'user_2'));

DROP POLICY IF EXISTS "transactions_delete" ON public.transactions;
CREATE POLICY "transactions_delete" ON public.transactions
  FOR DELETE TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

-- Policies: savings_goals
DROP POLICY IF EXISTS "savings_goals_select" ON public.savings_goals;
CREATE POLICY "savings_goals_select" ON public.savings_goals
  FOR SELECT TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

DROP POLICY IF EXISTS "savings_goals_insert" ON public.savings_goals;
CREATE POLICY "savings_goals_insert" ON public.savings_goals
  FOR INSERT TO anon, authenticated
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND target_amount > 0 AND length(trim(title)) > 0);

DROP POLICY IF EXISTS "savings_goals_update" ON public.savings_goals;
CREATE POLICY "savings_goals_update" ON public.savings_goals
  FOR UPDATE TO anon, authenticated
  USING (room_code ~ '^[A-Z0-9]{6}$')
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND target_amount > 0 AND length(trim(title)) > 0);

DROP POLICY IF EXISTS "savings_goals_delete" ON public.savings_goals;
CREATE POLICY "savings_goals_delete" ON public.savings_goals
  FOR DELETE TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

-- Policies: savings
DROP POLICY IF EXISTS "savings_select" ON public.savings;
CREATE POLICY "savings_select" ON public.savings
  FOR SELECT TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

DROP POLICY IF EXISTS "savings_insert" ON public.savings;
CREATE POLICY "savings_insert" ON public.savings
  FOR INSERT TO anon, authenticated
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND amount > 0 AND user_id IN ('user_1', 'user_2'));

DROP POLICY IF EXISTS "savings_update" ON public.savings;
CREATE POLICY "savings_update" ON public.savings
  FOR UPDATE TO anon, authenticated
  USING (room_code ~ '^[A-Z0-9]{6}$')
  WITH CHECK (room_code ~ '^[A-Z0-9]{6}$' AND amount > 0 AND user_id IN ('user_1', 'user_2'));

DROP POLICY IF EXISTS "savings_delete" ON public.savings;
CREATE POLICY "savings_delete" ON public.savings
  FOR DELETE TO anon, authenticated USING (room_code ~ '^[A-Z0-9]{6}$');

-- ============================================================
-- SUPABASE REALTIME PUBLICATION
-- ============================================================
ALTER TABLE public.rooms REPLICA IDENTITY FULL;
ALTER TABLE public.transactions REPLICA IDENTITY FULL;
ALTER TABLE public.savings_goals REPLICA IDENTITY FULL;
ALTER TABLE public.savings REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'savings_goals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.savings_goals;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'savings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.savings;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
