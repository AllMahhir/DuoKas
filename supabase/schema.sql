-- ============================================================
-- DuoKas Supabase Database Schema, Grants & RLS Policies
-- Jalankan skrip ini di SQL Editor proyek Supabase Anda.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Pastikan schema public dapat diakses oleh role API Supabase
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

-- 1. Tabel Pengaturan Aplikasi (PIN akses bersama 4-6 digit tersimpan sebagai hash SHA-256)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Profil Pengguna (2 profil tetap: user_1 dan user_2)
CREATE TABLE IF NOT EXISTS public.users_profile (
  id TEXT PRIMARY KEY CHECK (id IN ('user_1', 'user_2')),
  display_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.users_profile (id, display_name)
VALUES
  ('user_1', 'Pengguna 1'),
  ('user_2', 'Pengguna 2')
ON CONFLICT (id) DO NOTHING;

-- 3. Tabel Transaksi Keuangan Bersama
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users_profile(id) ON UPDATE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_date ON public.transactions (transaction_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON public.transactions (user_id);

-- 4. Tabel Target Tabungan Bersama (Shared Goals)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  target_amount BIGINT NOT NULL CHECK (target_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel Kontribusi / Setoran Tabungan Bersama
CREATE TABLE IF NOT EXISTS public.savings_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users_profile(id) ON UPDATE CASCADE,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contributions_goal ON public.savings_contributions (goal_id, created_at DESC);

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
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read app_settings" ON public.app_settings;
CREATE POLICY "Allow read app_settings" ON public.app_settings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert app_settings" ON public.app_settings;
CREATE POLICY "Allow insert app_settings" ON public.app_settings
  FOR INSERT TO anon, authenticated WITH CHECK (id = 1 AND length(pin_hash) >= 16);

DROP POLICY IF EXISTS "Allow update app_settings" ON public.app_settings;
CREATE POLICY "Allow update app_settings" ON public.app_settings
  FOR UPDATE TO anon, authenticated USING (id = 1) WITH CHECK (id = 1 AND length(pin_hash) >= 16);

DROP POLICY IF EXISTS "Allow access users_profile" ON public.users_profile;
CREATE POLICY "Allow access users_profile" ON public.users_profile
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (id IN ('user_1', 'user_2') AND length(trim(display_name)) > 0);

DROP POLICY IF EXISTS "Allow access transactions" ON public.transactions;
CREATE POLICY "Allow access transactions" ON public.transactions
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (amount > 0 AND type IN ('income', 'expense') AND user_id IN ('user_1', 'user_2'));

DROP POLICY IF EXISTS "Allow access savings_goals" ON public.savings_goals;
CREATE POLICY "Allow access savings_goals" ON public.savings_goals
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (target_amount > 0 AND length(trim(title)) > 0);

DROP POLICY IF EXISTS "Allow access savings_contributions" ON public.savings_contributions;
CREATE POLICY "Allow access savings_contributions" ON public.savings_contributions
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (amount > 0 AND user_id IN ('user_1', 'user_2'));

-- ============================================================
-- SUPABASE REALTIME PUBLICATION
-- ============================================================
ALTER TABLE public.app_settings REPLICA IDENTITY FULL;
ALTER TABLE public.users_profile REPLICA IDENTITY FULL;
ALTER TABLE public.transactions REPLICA IDENTITY FULL;
ALTER TABLE public.savings_goals REPLICA IDENTITY FULL;
ALTER TABLE public.savings_contributions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'users_profile'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.users_profile;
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
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'savings_contributions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.savings_contributions;
  END IF;
END $$;
