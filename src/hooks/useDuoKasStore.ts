import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  AppSettings,
  MutationResult,
  SavingsContribution,
  SavingsGoal,
  SyncStatus,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';
import { hashPin } from '../utils/format';

const LOCAL_STORAGE_DATA_KEY = 'duokas_local_db_v1';
const BROADCAST_CHANNEL_NAME = 'duokas_local_sync_channel';

interface LocalDbSnapshot {
  appSettings: AppSettings | null;
  profiles: UserProfile[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
}

const DEFAULT_PROFILES: UserProfile[] = [
  { id: 'user_1', display_name: 'Pengguna 1', updated_at: new Date().toISOString() },
  { id: 'user_2', display_name: 'Pengguna 2', updated_at: new Date().toISOString() },
];

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readLocalDb(): LocalDbSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DATA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDbSnapshot>;
      return {
        appSettings: parsed.appSettings ?? null,
        profiles:
          Array.isArray(parsed.profiles) && parsed.profiles.length === 2
            ? parsed.profiles
            : DEFAULT_PROFILES,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        contributions: Array.isArray(parsed.contributions) ? parsed.contributions : [],
      };
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    appSettings: null,
    profiles: DEFAULT_PROFILES,
    transactions: [],
    goals: [],
    contributions: [],
  };
}

function writeLocalDb(snapshot: LocalDbSnapshot): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_DATA_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

function sortTransactions(list: Transaction[]): Transaction[] {
  return [...list].sort((a, b) => {
    const dateCmp = b.transaction_date.localeCompare(a.transaction_date);
    if (dateCmp !== 0) return dateCmp;
    return b.created_at.localeCompare(a.created_at);
  });
}

function sortGoals(list: SavingsGoal[]): SavingsGoal[] {
  return [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function sortContributions(list: SavingsContribution[]): SavingsContribution[] {
  return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function useDuoKasStore() {
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'syncing' : 'local'
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [profiles, setProfiles] = useState<UserProfile[]>(DEFAULT_PROFILES);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);

  const broadcastRef = useRef<BroadcastChannel | null>(null);

  const persistLocalAndBroadcast = useCallback((next: LocalDbSnapshot) => {
    writeLocalDb(next);
    if (broadcastRef.current) {
      broadcastRef.current.postMessage({ type: 'SYNC_SNAPSHOT', payload: next });
    }
  }, []);

  const fetchAllFromSupabase = useCallback(async () => {
    if (!supabase) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const [settingsRes, profilesRes, txRes, goalsRes, contribRes] = await Promise.all([
        supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('users_profile').select('*').order('id', { ascending: true }),
        supabase
          .from('transactions')
          .select('*')
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('savings_goals').select('*').order('created_at', { ascending: true }),
        supabase
          .from('savings_contributions')
          .select('*')
          .order('created_at', { ascending: false }),
      ]);

      const firstError =
        settingsRes.error ||
        profilesRes.error ||
        txRes.error ||
        goalsRes.error ||
        contribRes.error;

      if (firstError) {
        throw firstError;
      }

      setAppSettings((settingsRes.data as AppSettings | null) ?? null);

      const loadedProfiles = (profilesRes.data as UserProfile[] | null) ?? [];
      const missingProfiles = DEFAULT_PROFILES.filter(
        (def) => !loadedProfiles.some((p) => p.id === def.id)
      );
      if (missingProfiles.length > 0) {
        const { error: seedError } = await supabase
          .from('users_profile')
          .upsert(
            missingProfiles.map((p) => ({ id: p.id, display_name: p.display_name })),
            { onConflict: 'id' }
          );
        if (seedError) throw seedError;
        const merged = [...loadedProfiles, ...missingProfiles].sort((a, b) =>
          a.id.localeCompare(b.id)
        );
        setProfiles(merged);
      } else {
        setProfiles(loadedProfiles);
      }

      setTransactions(
        sortTransactions(
          ((txRes.data as Transaction[] | null) ?? []).map((t) => ({
            ...t,
            amount: Number(t.amount),
          }))
        )
      );
      setGoals(
        sortGoals(
          ((goalsRes.data as SavingsGoal[] | null) ?? []).map((g) => ({
            ...g,
            target_amount: Number(g.target_amount),
          }))
        )
      );
      setContributions(
        sortContributions(
          ((contribRes.data as SavingsContribution[] | null) ?? []).map((c) => ({
            ...c,
            amount: Number(c.amount),
          }))
        )
      );

      setSyncStatus('synced');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Gagal memuat data dari Supabase.';
      setSyncStatus('error');
      setSyncError(`Gagal terhubung ke database Supabase: ${msg}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      const snap = readLocalDb();
      setAppSettings(snap.appSettings);
      setProfiles(snap.profiles);
      setTransactions(sortTransactions(snap.transactions));
      setGoals(sortGoals(snap.goals));
      setContributions(sortContributions(snap.contributions));
      setSyncStatus('local');
      setLoading(false);

      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        broadcastRef.current = bc;
        bc.onmessage = (event) => {
          if (event.data?.type === 'SYNC_SNAPSHOT' && event.data.payload) {
            const incoming = event.data.payload as LocalDbSnapshot;
            setAppSettings(incoming.appSettings);
            setProfiles(incoming.profiles);
            setTransactions(sortTransactions(incoming.transactions));
            setGoals(sortGoals(incoming.goals));
            setContributions(sortContributions(incoming.contributions));
          }
        };
        return () => {
          bc.close();
          broadcastRef.current = null;
        };
      }
      return;
    }

    fetchAllFromSupabase();

    const channel = supabase
      .channel('duokas-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setAppSettings(null);
          } else {
            setAppSettings(payload.new as AppSettings);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users_profile' },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const updated = payload.new as UserProfile;
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === updated.id);
            const next = exists
              ? prev.map((p) => (p.id === updated.id ? updated : p))
              : [...prev, updated];
            return [...next].sort((a, b) => a.id.localeCompare(b.id));
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (oldId) {
              setTransactions((prev) => prev.filter((t) => t.id !== oldId));
            }
          } else {
            const item = payload.new as Transaction;
            const normalized = { ...item, amount: Number(item.amount) };
            setTransactions((prev) => {
              const exists = prev.some((t) => t.id === normalized.id);
              const next = exists
                ? prev.map((t) => (t.id === normalized.id ? normalized : t))
                : [normalized, ...prev];
              return sortTransactions(next);
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'savings_goals' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (oldId) {
              setGoals((prev) => prev.filter((g) => g.id !== oldId));
              setContributions((prev) => prev.filter((c) => c.goal_id !== oldId));
            }
          } else {
            const item = payload.new as SavingsGoal;
            const normalized = { ...item, target_amount: Number(item.target_amount) };
            setGoals((prev) => {
              const exists = prev.some((g) => g.id === normalized.id);
              const next = exists
                ? prev.map((g) => (g.id === normalized.id ? normalized : g))
                : [...prev, normalized];
              return sortGoals(next);
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'savings_contributions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string })?.id;
            if (oldId) {
              setContributions((prev) => prev.filter((c) => c.id !== oldId));
            }
          } else {
            const item = payload.new as SavingsContribution;
            const normalized = { ...item, amount: Number(item.amount) };
            setContributions((prev) => {
              const exists = prev.some((c) => c.id === normalized.id);
              const next = exists
                ? prev.map((c) => (c.id === normalized.id ? normalized : c))
                : [normalized, ...prev];
              return sortContributions(next);
            });
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setSyncStatus('synced');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setSyncStatus('error');
          setSyncError('Koneksi real-time Supabase terganggu. Pastikan Realtime diaktifkan.');
        }
      });

    const handleOffline = () => {
      setSyncStatus('error');
      setSyncError('Koneksi internet terputus. Data baru tidak dapat dikirim sampai koneksi pulih.');
    };
    const handleOnline = () => {
      fetchAllFromSupabase();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      supabase?.removeChannel(channel);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [fetchAllFromSupabase]);

  const setSharedPin = useCallback(
    async (newPin: string): Promise<MutationResult> => {
      const clean = newPin.trim();
      if (!/^\d{4,6}$/.test(clean)) {
        return { ok: false, error: 'PIN harus berupa 4 hingga 6 digit angka.' };
      }
      const pinHash = await hashPin(clean);
      const now = new Date().toISOString();
      const nextSettings: AppSettings = { id: 1, pin_hash: pinHash, updated_at: now };

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const updated = { ...snap, appSettings: nextSettings };
        persistLocalAndBroadcast(updated);
        setAppSettings(nextSettings);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('app_settings')
        .upsert({ id: 1, pin_hash: pinHash, updated_at: now }, { onConflict: 'id' })
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menyimpan PIN ke database: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }
      setAppSettings(data as AppSettings);
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const verifySharedPin = useCallback(
    async (pinAttempt: string): Promise<boolean> => {
      if (!appSettings?.pin_hash) return false;
      const attemptHash = await hashPin(pinAttempt.trim());
      return attemptHash === appSettings.pin_hash;
    },
    [appSettings]
  );

  const updateUserProfile = useCallback(
    async (userId: UserId, displayName: string): Promise<MutationResult> => {
      const trimmed = displayName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Nama pengguna tidak boleh kosong.' };
      }
      const now = new Date().toISOString();

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextProfiles = snap.profiles.map((p) =>
          p.id === userId ? { ...p, display_name: trimmed, updated_at: now } : p
        );
        persistLocalAndBroadcast({ ...snap, profiles: nextProfiles });
        setProfiles(nextProfiles);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('users_profile')
        .upsert({ id: userId, display_name: trimmed, updated_at: now }, { onConflict: 'id' })
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui nama pengguna: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const updated = data as UserProfile;
      setProfiles((prev) => prev.map((p) => (p.id === userId ? updated : p)));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const addTransaction = useCallback(
    async (input: {
      user_id: UserId;
      type: TransactionType;
      category: string;
      amount: number;
      note: string;
      transaction_date: string;
    }): Promise<MutationResult> => {
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal transaksi harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const item: Transaction = {
          id: createUuid(),
          user_id: input.user_id,
          type: input.type,
          category: input.category,
          amount: input.amount,
          note: input.note.trim(),
          transaction_date: input.transaction_date,
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextTx = sortTransactions([item, ...snap.transactions]);
        persistLocalAndBroadcast({ ...snap, transactions: nextTx });
        setTransactions(nextTx);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('transactions')
        .insert({
          user_id: input.user_id,
          type: input.type,
          category: input.category,
          amount: input.amount,
          note: input.note.trim(),
          transaction_date: input.transaction_date,
        })
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menyimpan transaksi: ${error.message}. Input Anda tetap aman.`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const created = { ...(data as Transaction), amount: Number((data as Transaction).amount) };
      setTransactions((prev) => {
        if (prev.some((t) => t.id === created.id)) return prev;
        return sortTransactions([created, ...prev]);
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const updateTransaction = useCallback(
    async (
      id: string,
      input: {
        user_id: UserId;
        type: TransactionType;
        category: string;
        amount: number;
        note: string;
        transaction_date: string;
      }
    ): Promise<MutationResult> => {
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal transaksi harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextTx = sortTransactions(
          snap.transactions.map((t) =>
            t.id === id ? { ...t, ...input, note: input.note.trim() } : t
          )
        );
        persistLocalAndBroadcast({ ...snap, transactions: nextTx });
        setTransactions(nextTx);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('transactions')
        .update({
          user_id: input.user_id,
          type: input.type,
          category: input.category,
          amount: input.amount,
          note: input.note.trim(),
          transaction_date: input.transaction_date,
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui transaksi: ${error.message}. Perubahan Anda belum terkirim.`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const updated = { ...(data as Transaction), amount: Number((data as Transaction).amount) };
      setTransactions((prev) => sortTransactions(prev.map((t) => (t.id === id ? updated : t))));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const deleteTransaction = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextTx = snap.transactions.filter((t) => t.id !== id);
        persistLocalAndBroadcast({ ...snap, transactions: nextTx });
        setTransactions(nextTx);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase.from('transactions').delete().eq('id', id);

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menghapus transaksi: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      setTransactions((prev) => prev.filter((t) => t.id !== id));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const addSavingsGoal = useCallback(
    async (input: { title: string; target_amount: number }): Promise<MutationResult> => {
      const title = input.title.trim();
      if (!title) return { ok: false, error: 'Nama target tabungan wajib diisi.' };
      if (input.target_amount <= 0) {
        return { ok: false, error: 'Nominal target harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const goal: SavingsGoal = {
          id: createUuid(),
          title,
          target_amount: input.target_amount,
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextGoals = sortGoals([...snap.goals, goal]);
        persistLocalAndBroadcast({ ...snap, goals: nextGoals });
        setGoals(nextGoals);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_goals')
        .insert({ title, target_amount: input.target_amount })
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal membuat target tabungan: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const created = {
        ...(data as SavingsGoal),
        target_amount: Number((data as SavingsGoal).target_amount),
      };
      setGoals((prev) => {
        if (prev.some((g) => g.id === created.id)) return prev;
        return sortGoals([...prev, created]);
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const updateSavingsGoal = useCallback(
    async (id: string, input: { title: string; target_amount: number }): Promise<MutationResult> => {
      const title = input.title.trim();
      if (!title) return { ok: false, error: 'Nama target tabungan wajib diisi.' };
      if (input.target_amount <= 0) {
        return { ok: false, error: 'Nominal target harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextGoals = snap.goals.map((g) =>
          g.id === id ? { ...g, title, target_amount: input.target_amount } : g
        );
        persistLocalAndBroadcast({ ...snap, goals: nextGoals });
        setGoals(nextGoals);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_goals')
        .update({ title, target_amount: input.target_amount })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui target tabungan: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const updated = {
        ...(data as SavingsGoal),
        target_amount: Number((data as SavingsGoal).target_amount),
      };
      setGoals((prev) => prev.map((g) => (g.id === id ? updated : g)));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextGoals = snap.goals.filter((g) => g.id !== id);
        const nextContrib = snap.contributions.filter((c) => c.goal_id !== id);
        persistLocalAndBroadcast({ ...snap, goals: nextGoals, contributions: nextContrib });
        setGoals(nextGoals);
        setContributions(nextContrib);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase.from('savings_goals').delete().eq('id', id);

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menghapus target tabungan: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      setGoals((prev) => prev.filter((g) => g.id !== id));
      setContributions((prev) => prev.filter((c) => c.goal_id !== id));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const addContribution = useCallback(
    async (input: {
      goal_id: string;
      user_id: UserId;
      amount: number;
      note: string;
    }): Promise<MutationResult> => {
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal setoran harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const item: SavingsContribution = {
          id: createUuid(),
          goal_id: input.goal_id,
          user_id: input.user_id,
          amount: input.amount,
          note: input.note.trim(),
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextContrib = sortContributions([item, ...snap.contributions]);
        persistLocalAndBroadcast({ ...snap, contributions: nextContrib });
        setContributions(nextContrib);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_contributions')
        .insert({
          goal_id: input.goal_id,
          user_id: input.user_id,
          amount: input.amount,
          note: input.note.trim(),
        })
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menyimpan setoran tabungan: ${error.message}. Data Anda tetap aman.`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const created = {
        ...(data as SavingsContribution),
        amount: Number((data as SavingsContribution).amount),
      };
      setContributions((prev) => {
        if (prev.some((c) => c.id === created.id)) return prev;
        return sortContributions([created, ...prev]);
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const updateContribution = useCallback(
    async (
      id: string,
      input: { user_id: UserId; amount: number; note: string }
    ): Promise<MutationResult> => {
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal setoran harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextContrib = snap.contributions.map((c) =>
          c.id === id
            ? { ...c, user_id: input.user_id, amount: input.amount, note: input.note.trim() }
            : c
        );
        persistLocalAndBroadcast({ ...snap, contributions: nextContrib });
        setContributions(nextContrib);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_contributions')
        .update({
          user_id: input.user_id,
          amount: input.amount,
          note: input.note.trim(),
        })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui setoran: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      const updated = {
        ...(data as SavingsContribution),
        amount: Number((data as SavingsContribution).amount),
      };
      setContributions((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  const deleteContribution = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextContrib = snap.contributions.filter((c) => c.id !== id);
        persistLocalAndBroadcast({ ...snap, contributions: nextContrib });
        setContributions(nextContrib);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase.from('savings_contributions').delete().eq('id', id);

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menghapus setoran: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      setContributions((prev) => prev.filter((c) => c.id !== id));
      setSyncStatus('synced');
      return { ok: true };
    },
    [persistLocalAndBroadcast]
  );

  return {
    loading,
    syncStatus,
    syncError,
    clearSyncError: () => setSyncError(null),
    refreshSync: fetchAllFromSupabase,
    appSettings,
    profiles,
    transactions,
    goals,
    contributions,
    setSharedPin,
    verifySharedPin,
    updateUserProfile,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    addContribution,
    updateContribution,
    deleteContribution,
  };
}
