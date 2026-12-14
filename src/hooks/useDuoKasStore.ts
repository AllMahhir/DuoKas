import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  CreateRoomResult,
  MutationResult,
  RoomConfig,
  SavingsContribution,
  SavingsGoal,
  SyncStatus,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';
import { generateRoomCode, hashPin, normalizeRoomCode } from '../utils/format';

const LOCAL_STORAGE_DATA_KEY = 'duokas_multiroom_local_db_v1';
const BROADCAST_CHANNEL_NAME = 'duokas_multiroom_local_sync';

interface LocalMultiRoomSnapshot {
  rooms: Record<string, RoomConfig>;
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
}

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

function readLocalDb(): LocalMultiRoomSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DATA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalMultiRoomSnapshot>;
      return {
        rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        contributions: Array.isArray(parsed.contributions) ? parsed.contributions : [],
      };
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    rooms: {},
    transactions: [],
    goals: [],
    contributions: [],
  };
}

function writeLocalDb(snapshot: LocalMultiRoomSnapshot): void {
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

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return fallback;
}

export function useDuoKasStore(activeRoomCode: string | null) {
  const [loading, setLoading] = useState(Boolean(activeRoomCode));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'synced' : 'local'
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeRoom, setActiveRoom] = useState<RoomConfig | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);

  const broadcastRef = useRef<BroadcastChannel | null>(null);

  const persistLocalAndBroadcast = useCallback((next: LocalMultiRoomSnapshot) => {
    writeLocalDb(next);
    if (broadcastRef.current) {
      broadcastRef.current.postMessage({ type: 'SYNC_MULTIROOM_SNAPSHOT', payload: next });
    }
  }, []);

  const applyLocalRoomSlice = useCallback(
    (snap: LocalMultiRoomSnapshot, roomCode: string) => {
      const room = snap.rooms[roomCode] ?? null;
      setActiveRoom(room);
      setTransactions(
        sortTransactions(snap.transactions.filter((t) => t.room_code === roomCode))
      );
      setGoals(sortGoals(snap.goals.filter((g) => g.room_code === roomCode)));
      setContributions(
        sortContributions(snap.contributions.filter((c) => c.room_code === roomCode))
      );
    },
    []
  );

  const fetchRoomFromSupabase = useCallback(async () => {
    if (!supabase || !activeRoomCode) return;
    setLoading(true);
    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const [roomRes, txRes, goalsRes, savingsRes] = await Promise.all([
        supabase
          .from('rooms')
          .select('*')
          .eq('room_code', activeRoomCode)
          .maybeSingle(),
        supabase
          .from('transactions')
          .select('*')
          .eq('room_code', activeRoomCode)
          .order('transaction_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('savings_goals')
          .select('*')
          .eq('room_code', activeRoomCode)
          .order('created_at', { ascending: true }),
        supabase
          .from('savings')
          .select('*')
          .eq('room_code', activeRoomCode)
          .order('created_at', { ascending: false }),
      ]);

      const firstError =
        roomRes.error || txRes.error || goalsRes.error || savingsRes.error;
      if (firstError) throw firstError;

      const roomRow = (roomRes.data as RoomConfig | null) ?? null;
      if (!roomRow) {
        setActiveRoom(null);
        setTransactions([]);
        setGoals([]);
        setContributions([]);
        setSyncStatus('error');
        setSyncError(`Room ${activeRoomCode} tidak ditemukan di database.`);
        return;
      }

      setActiveRoom({
        ...roomRow,
        savings_target: Number(roomRow.savings_target ?? 0),
      });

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
          ((savingsRes.data as SavingsContribution[] | null) ?? []).map((c) => ({
            ...c,
            amount: Number(c.amount),
          }))
        )
      );

      setSyncStatus('synced');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Gagal memuat data room dari Supabase.');
      setSyncStatus('error');
      setSyncError(`Gagal terhubung ke database Supabase: ${msg}`);
    } finally {
      setLoading(false);
    }
  }, [activeRoomCode]);

  useEffect(() => {
    if (!activeRoomCode) {
      setActiveRoom(null);
      setTransactions([]);
      setGoals([]);
      setContributions([]);
      setSyncError(null);
      setSyncStatus(isSupabaseConfigured ? 'synced' : 'local');
      setLoading(false);
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setLoading(true);
      const snap = readLocalDb();
      applyLocalRoomSlice(snap, activeRoomCode);
      setSyncStatus('local');
      setSyncError(null);
      setLoading(false);

      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        broadcastRef.current = bc;
        bc.onmessage = (event) => {
          if (event.data?.type === 'SYNC_MULTIROOM_SNAPSHOT' && event.data.payload) {
            applyLocalRoomSlice(event.data.payload as LocalMultiRoomSnapshot, activeRoomCode);
          }
        };
        return () => {
          bc.close();
          broadcastRef.current = null;
        };
      }
      return;
    }

    fetchRoomFromSupabase();

    const channel = supabase
      .channel(`duokas-room-${activeRoomCode}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rooms',
          filter: `room_code=eq.${activeRoomCode}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setActiveRoom(null);
            return;
          }
          const updated = payload.new as RoomConfig;
          if (updated.room_code !== activeRoomCode) return;
          setActiveRoom({
            ...updated,
            savings_target: Number(updated.savings_target ?? 0),
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'transactions',
          filter: `room_code=eq.${activeRoomCode}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string; room_code?: string };
            if (oldRow?.room_code && oldRow.room_code !== activeRoomCode) return;
            if (oldRow?.id) {
              setTransactions((prev) => prev.filter((t) => t.id !== oldRow.id));
            }
          } else {
            const item = payload.new as Transaction;
            if (item.room_code !== activeRoomCode) return;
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
        {
          event: '*',
          schema: 'public',
          table: 'savings_goals',
          filter: `room_code=eq.${activeRoomCode}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string; room_code?: string };
            if (oldRow?.room_code && oldRow.room_code !== activeRoomCode) return;
            if (oldRow?.id) {
              setGoals((prev) => prev.filter((g) => g.id !== oldRow.id));
              setContributions((prev) => prev.filter((c) => c.goal_id !== oldRow.id));
            }
          } else {
            const item = payload.new as SavingsGoal;
            if (item.room_code !== activeRoomCode) return;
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
        {
          event: '*',
          schema: 'public',
          table: 'savings',
          filter: `room_code=eq.${activeRoomCode}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string; room_code?: string };
            if (oldRow?.room_code && oldRow.room_code !== activeRoomCode) return;
            if (oldRow?.id) {
              setContributions((prev) => prev.filter((c) => c.id !== oldRow.id));
            }
          } else {
            const item = payload.new as SavingsContribution;
            if (item.room_code !== activeRoomCode) return;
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
      fetchRoomFromSupabase();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      supabase?.removeChannel(channel);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [activeRoomCode, applyLocalRoomSlice, fetchRoomFromSupabase]);

  const profiles = useMemo<UserProfile[]>(() => {
    const updated = activeRoom?.updated_at ?? new Date().toISOString();
    return [
      {
        id: 'user_1',
        display_name: activeRoom?.user_1_name || 'Pengguna 1',
        updated_at: updated,
      },
      {
        id: 'user_2',
        display_name: activeRoom?.user_2_name || 'Pengguna 2',
        updated_at: updated,
      },
    ];
  }, [activeRoom]);

  // Lobby: Create a brand new isolated room with unique 6-char room_code
  const createRoom = useCallback(
    async (input: {
      room_name: string;
      user_1_name: string;
      user_2_name: string;
      pin: string;
      initial_goal_title?: string;
      initial_goal_target?: number;
    }): Promise<CreateRoomResult> => {
      const roomName = input.room_name.trim() || 'Kas Berdua';
      const u1 = input.user_1_name.trim();
      const u2 = input.user_2_name.trim();
      const cleanPin = input.pin.trim();

      if (!u1 || !u2) {
        return { ok: false, error: 'Nama Pengguna 1 dan Pengguna 2 wajib diisi.' };
      }
      if (!/^\d{4,6}$/.test(cleanPin)) {
        return { ok: false, error: 'PIN Room harus terdiri dari 4 hingga 6 digit angka.' };
      }

      const pinHash = await hashPin(cleanPin);
      const now = new Date().toISOString();
      const initialTarget =
        input.initial_goal_target && input.initial_goal_target > 0
          ? input.initial_goal_target
          : 0;

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        let code = generateRoomCode();
        let guard = 0;
        while (snap.rooms[code] && guard < 10) {
          code = generateRoomCode();
          guard++;
        }

        const room: RoomConfig = {
          room_code: code,
          room_name: roomName,
          user_1_name: u1,
          user_2_name: u2,
          pin_hash: pinHash,
          savings_target: initialTarget,
          created_at: now,
          updated_at: now,
        };

        const nextGoals = [...snap.goals];
        if (initialTarget > 0) {
          nextGoals.push({
            id: createUuid(),
            room_code: code,
            title: input.initial_goal_title?.trim() || 'Tabungan Bersama',
            target_amount: initialTarget,
            created_at: now,
          });
        }

        persistLocalAndBroadcast({
          ...snap,
          rooms: { ...snap.rooms, [code]: room },
          goals: nextGoals,
        });
        return { ok: true, room };
      }

      setSyncStatus('syncing');
      setSyncError(null);

      // Generate unique room_code verified against Supabase
      let uniqueCode = generateRoomCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateRoomCode();
        const { data: existing, error: checkErr } = await supabase
          .from('rooms')
          .select('room_code')
          .eq('room_code', candidate)
          .maybeSingle();
        if (checkErr) {
          setSyncStatus('error');
          return {
            ok: false,
            error: `Gagal memeriksa ketersediaan Kode Room: ${checkErr.message}`,
          };
        }
        if (!existing) {
          uniqueCode = candidate;
          break;
        }
      }

      const { data: createdRoom, error: createErr } = await supabase
        .from('rooms')
        .insert({
          room_code: uniqueCode,
          room_name: roomName,
          user_1_name: u1,
          user_2_name: u2,
          pin_hash: pinHash,
          savings_target: initialTarget,
          updated_at: now,
        })
        .select()
        .single();

      if (createErr) {
        setSyncStatus('error');
        return {
          ok: false,
          error: `Gagal membuat Room di Supabase: ${createErr.message}`,
        };
      }

      if (initialTarget > 0) {
        await supabase.from('savings_goals').insert({
          room_code: uniqueCode,
          title: input.initial_goal_title?.trim() || 'Tabungan Bersama',
          target_amount: initialTarget,
        });
      }

      setSyncStatus('synced');
      return {
        ok: true,
        room: {
          ...(createdRoom as RoomConfig),
          savings_target: Number((createdRoom as RoomConfig).savings_target ?? 0),
        },
      };
    },
    [persistLocalAndBroadcast]
  );

  // Lobby: Join / Open an existing room using room_code + PIN
  const joinRoom = useCallback(
    async (input: { room_code: string; pin: string }): Promise<CreateRoomResult> => {
      const code = normalizeRoomCode(input.room_code);
      const cleanPin = input.pin.trim();

      if (code.length !== 6) {
        return { ok: false, error: 'Masukkan Kode Room 6 karakter yang valid (misal: DK8492).' };
      }
      if (!/^\d{4,6}$/.test(cleanPin)) {
        return { ok: false, error: 'Masukkan PIN 4 hingga 6 digit angka.' };
      }

      const pinHash = await hashPin(cleanPin);

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const found = snap.rooms[code];
        if (!found) {
          return {
            ok: false,
            error: `Room ${code} tidak ditemukan di perangkat ini.`,
          };
        }
        if (found.pin_hash !== pinHash) {
          return { ok: false, error: 'PIN salah untuk Room tersebut.' };
        }
        return { ok: true, room: found };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('rooms')
        .select('*')
        .eq('room_code', code)
        .maybeSingle();

      if (error) {
        setSyncStatus('error');
        return {
          ok: false,
          error: `Gagal mencari Room di Supabase: ${error.message}`,
        };
      }

      const roomRow = (data as RoomConfig | null) ?? null;
      if (!roomRow) {
        setSyncStatus('synced');
        return {
          ok: false,
          error: `Kode Room "${code}" tidak ditemukan. Periksa kembali kode Anda.`,
        };
      }

      if (roomRow.pin_hash !== pinHash) {
        setSyncStatus('synced');
        return {
          ok: false,
          error: 'PIN tidak cocok untuk Room tersebut.',
        };
      }

      setSyncStatus('synced');
      return {
        ok: true,
        room: {
          ...roomRow,
          savings_target: Number(roomRow.savings_target ?? 0),
        },
      };
    },
    []
  );

  const setSharedPin = useCallback(
    async (newPin: string): Promise<MutationResult> => {
      if (!activeRoomCode || !activeRoom) {
        return { ok: false, error: 'Tidak ada Room aktif.' };
      }
      const clean = newPin.trim();
      if (!/^\d{4,6}$/.test(clean)) {
        return { ok: false, error: 'PIN harus berupa 4 hingga 6 digit angka.' };
      }
      const pinHash = await hashPin(clean);
      const now = new Date().toISOString();

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const current = snap.rooms[activeRoomCode];
        if (!current) return { ok: false, error: 'Room tidak ditemukan.' };
        const updatedRoom = { ...current, pin_hash: pinHash, updated_at: now };
        persistLocalAndBroadcast({
          ...snap,
          rooms: { ...snap.rooms, [activeRoomCode]: updatedRoom },
        });
        setActiveRoom(updatedRoom);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('rooms')
        .update({ pin_hash: pinHash, updated_at: now })
        .eq('room_code', activeRoomCode)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal menyimpan PIN ke database: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }
      setActiveRoom({
        ...(data as RoomConfig),
        savings_target: Number((data as RoomConfig).savings_target ?? 0),
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [activeRoomCode, activeRoom, persistLocalAndBroadcast]
  );

  const verifySharedPin = useCallback(
    async (pinAttempt: string): Promise<boolean> => {
      if (!activeRoom?.pin_hash) return false;
      const attemptHash = await hashPin(pinAttempt.trim());
      return attemptHash === activeRoom.pin_hash;
    },
    [activeRoom]
  );

  const updateUserProfile = useCallback(
    async (userId: UserId, displayName: string): Promise<MutationResult> => {
      if (!activeRoomCode || !activeRoom) {
        return { ok: false, error: 'Tidak ada Room aktif.' };
      }
      const trimmed = displayName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Nama pengguna tidak boleh kosong.' };
      }
      const now = new Date().toISOString();
      const patch =
        userId === 'user_1'
          ? { user_1_name: trimmed, updated_at: now }
          : { user_2_name: trimmed, updated_at: now };

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const current = snap.rooms[activeRoomCode];
        if (!current) return { ok: false, error: 'Room tidak ditemukan.' };
        const updatedRoom = { ...current, ...patch };
        persistLocalAndBroadcast({
          ...snap,
          rooms: { ...snap.rooms, [activeRoomCode]: updatedRoom },
        });
        setActiveRoom(updatedRoom);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('rooms')
        .update(patch)
        .eq('room_code', activeRoomCode)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui nama pengguna: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      setActiveRoom({
        ...(data as RoomConfig),
        savings_target: Number((data as RoomConfig).savings_target ?? 0),
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [activeRoomCode, activeRoom, persistLocalAndBroadcast]
  );

  const updateRoomName = useCallback(
    async (roomName: string): Promise<MutationResult> => {
      if (!activeRoomCode || !activeRoom) {
        return { ok: false, error: 'Tidak ada Room aktif.' };
      }
      const trimmed = roomName.trim();
      if (!trimmed) {
        return { ok: false, error: 'Nama Room tidak boleh kosong.' };
      }
      const now = new Date().toISOString();

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const current = snap.rooms[activeRoomCode];
        if (!current) return { ok: false, error: 'Room tidak ditemukan.' };
        const updatedRoom = { ...current, room_name: trimmed, updated_at: now };
        persistLocalAndBroadcast({
          ...snap,
          rooms: { ...snap.rooms, [activeRoomCode]: updatedRoom },
        });
        setActiveRoom(updatedRoom);
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('rooms')
        .update({ room_name: trimmed, updated_at: now })
        .eq('room_code', activeRoomCode)
        .select()
        .single();

      if (error) {
        setSyncStatus('error');
        const msg = `Gagal memperbarui nama Room: ${error.message}`;
        setSyncError(msg);
        return { ok: false, error: msg };
      }

      setActiveRoom({
        ...(data as RoomConfig),
        savings_target: Number((data as RoomConfig).savings_target ?? 0),
      });
      setSyncStatus('synced');
      return { ok: true };
    },
    [activeRoomCode, activeRoom, persistLocalAndBroadcast]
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
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal transaksi harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const item: Transaction = {
          id: createUuid(),
          room_code: activeRoomCode,
          user_id: input.user_id,
          type: input.type,
          category: input.category,
          amount: input.amount,
          note: input.note.trim(),
          transaction_date: input.transaction_date,
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextAll = [item, ...snap.transactions];
        persistLocalAndBroadcast({ ...snap, transactions: nextAll });
        setTransactions(sortTransactions(nextAll.filter((t) => t.room_code === activeRoomCode)));
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('transactions')
        .insert({
          room_code: activeRoomCode,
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
    [activeRoomCode, persistLocalAndBroadcast]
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
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal transaksi harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextAll = snap.transactions.map((t) =>
          t.id === id && t.room_code === activeRoomCode
            ? { ...t, ...input, note: input.note.trim() }
            : t
        );
        persistLocalAndBroadcast({ ...snap, transactions: nextAll });
        setTransactions(sortTransactions(nextAll.filter((t) => t.room_code === activeRoomCode)));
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
        .eq('room_code', activeRoomCode)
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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const deleteTransaction = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextAll = snap.transactions.filter(
          (t) => !(t.id === id && t.room_code === activeRoomCode)
        );
        persistLocalAndBroadcast({ ...snap, transactions: nextAll });
        setTransactions(sortTransactions(nextAll.filter((t) => t.room_code === activeRoomCode)));
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', id)
        .eq('room_code', activeRoomCode);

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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const addSavingsGoal = useCallback(
    async (input: { title: string; target_amount: number }): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      const title = input.title.trim();
      if (!title) return { ok: false, error: 'Nama target tabungan wajib diisi.' };
      if (input.target_amount <= 0) {
        return { ok: false, error: 'Nominal target harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const goal: SavingsGoal = {
          id: createUuid(),
          room_code: activeRoomCode,
          title,
          target_amount: input.target_amount,
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextAll = [...snap.goals, goal];
        persistLocalAndBroadcast({ ...snap, goals: nextAll });
        setGoals(sortGoals(nextAll.filter((g) => g.room_code === activeRoomCode)));
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_goals')
        .insert({ room_code: activeRoomCode, title, target_amount: input.target_amount })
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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const updateSavingsGoal = useCallback(
    async (id: string, input: { title: string; target_amount: number }): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      const title = input.title.trim();
      if (!title) return { ok: false, error: 'Nama target tabungan wajib diisi.' };
      if (input.target_amount <= 0) {
        return { ok: false, error: 'Nominal target harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextAll = snap.goals.map((g) =>
          g.id === id && g.room_code === activeRoomCode
            ? { ...g, title, target_amount: input.target_amount }
            : g
        );
        persistLocalAndBroadcast({ ...snap, goals: nextAll });
        setGoals(sortGoals(nextAll.filter((g) => g.room_code === activeRoomCode)));
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings_goals')
        .update({ title, target_amount: input.target_amount })
        .eq('id', id)
        .eq('room_code', activeRoomCode)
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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextGoals = snap.goals.filter(
          (g) => !(g.id === id && g.room_code === activeRoomCode)
        );
        const nextContrib = snap.contributions.filter(
          (c) => !(c.goal_id === id && c.room_code === activeRoomCode)
        );
        persistLocalAndBroadcast({ ...snap, goals: nextGoals, contributions: nextContrib });
        setGoals(sortGoals(nextGoals.filter((g) => g.room_code === activeRoomCode)));
        setContributions(
          sortContributions(nextContrib.filter((c) => c.room_code === activeRoomCode))
        );
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase
        .from('savings_goals')
        .delete()
        .eq('id', id)
        .eq('room_code', activeRoomCode);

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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const addContribution = useCallback(
    async (input: {
      goal_id: string;
      user_id: UserId;
      amount: number;
      note: string;
    }): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal setoran harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const item: SavingsContribution = {
          id: createUuid(),
          room_code: activeRoomCode,
          goal_id: input.goal_id,
          user_id: input.user_id,
          amount: input.amount,
          note: input.note.trim(),
          created_at: new Date().toISOString(),
        };
        const snap = readLocalDb();
        const nextAll = [item, ...snap.contributions];
        persistLocalAndBroadcast({ ...snap, contributions: nextAll });
        setContributions(
          sortContributions(nextAll.filter((c) => c.room_code === activeRoomCode))
        );
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings')
        .insert({
          room_code: activeRoomCode,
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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const updateContribution = useCallback(
    async (
      id: string,
      input: { user_id: UserId; amount: number; note: string }
    ): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };
      if (input.amount <= 0) {
        return { ok: false, error: 'Nominal setoran harus lebih dari Rp 0.' };
      }

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextAll = snap.contributions.map((c) =>
          c.id === id && c.room_code === activeRoomCode
            ? { ...c, user_id: input.user_id, amount: input.amount, note: input.note.trim() }
            : c
        );
        persistLocalAndBroadcast({ ...snap, contributions: nextAll });
        setContributions(
          sortContributions(nextAll.filter((c) => c.room_code === activeRoomCode))
        );
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { data, error } = await supabase
        .from('savings')
        .update({
          user_id: input.user_id,
          amount: input.amount,
          note: input.note.trim(),
        })
        .eq('id', id)
        .eq('room_code', activeRoomCode)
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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  const deleteContribution = useCallback(
    async (id: string): Promise<MutationResult> => {
      if (!activeRoomCode) return { ok: false, error: 'Tidak ada Room aktif.' };

      if (!isSupabaseConfigured || !supabase) {
        const snap = readLocalDb();
        const nextAll = snap.contributions.filter(
          (c) => !(c.id === id && c.room_code === activeRoomCode)
        );
        persistLocalAndBroadcast({ ...snap, contributions: nextAll });
        setContributions(
          sortContributions(nextAll.filter((c) => c.room_code === activeRoomCode))
        );
        return { ok: true };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const { error } = await supabase
        .from('savings')
        .delete()
        .eq('id', id)
        .eq('room_code', activeRoomCode);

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
    [activeRoomCode, persistLocalAndBroadcast]
  );

  return {
    loading,
    syncStatus,
    syncError,
    clearSyncError: () => setSyncError(null),
    refreshSync: fetchRoomFromSupabase,
    activeRoom,
    profiles,
    transactions,
    goals,
    contributions,
    createRoom,
    joinRoom,
    setSharedPin,
    verifySharedPin,
    updateUserProfile,
    updateRoomName,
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
