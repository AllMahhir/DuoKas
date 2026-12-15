import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CreateRoomResult,
  MutationResult,
  RoomConfig,
  RoomSummary,
  SavingsContribution,
  SavingsGoal,
  SyncStatus,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';

export interface RoomSessionTicket {
  room: RoomConfig;
  sessionToken: string;
}

export interface CreateRoomWithSessionResult extends CreateRoomResult {
  sessionToken?: string;
}

interface RoomStateApiResponse {
  ok: boolean;
  room: RoomConfig;
  memberRole: UserId | null;
  transactions: Transaction[];
  goals: SavingsGoal[];
  contributions: SavingsContribution[];
  summary: RoomSummary;
  storageMode: 'supabase' | 'local';
  error?: string;
  code?: string;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function useDuoKasStore() {
  const [loading, setLoading] = useState(false);
  const [storageMode, setStorageMode] = useState<'supabase' | 'local'>('local');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);

  // Server-issued Bearer session token held strictly in JS memory (never localStorage)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = sessionToken;

  const [activeRoom, setActiveRoom] = useState<RoomConfig | null>(null);
  const [memberRole, setMemberRole] = useState<UserId | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);
  const [summary, setSummary] = useState<RoomSummary | null>(null);

  // Check backend storage mode on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => parseJsonSafe<{ ok: boolean; mode?: 'supabase' | 'local' }>(res))
      .then((data) => {
        if (cancelled || !data?.mode) return;
        setStorageMode(data.mode);
        if (!sessionTokenRef.current) {
          setSyncStatus(data.mode === 'supabase' ? 'synced' : 'local');
        }
      })
      .catch(() => {
        // ignore health check network error on initial load
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clearSessionMemory = useCallback(() => {
    setSessionToken(null);
    sessionTokenRef.current = null;
    setActiveRoom(null);
    setMemberRole(null);
    setTransactions([]);
    setGoals([]);
    setContributions([]);
    setSummary(null);
    setSyncError(null);
  }, []);

  const authedFetch = useCallback(
    async (
      url: string,
      init: RequestInit = {},
      tokenOverride?: string
    ): Promise<Response> => {
      const token = tokenOverride ?? sessionTokenRef.current;
      const headers = new Headers(init.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, {
        ...init,
        headers,
        cache: 'no-store',
      });
    },
    []
  );

  const fetchRoomState = useCallback(
    async (tokenOverride?: string, silent = false) => {
      const activeToken = tokenOverride ?? sessionTokenRef.current;
      if (!activeToken) return;

      if (!silent) {
        setLoading(true);
      }
      setSyncStatus('syncing');

      try {
        const res = await authedFetch('/api/rooms/state', { method: 'GET' }, activeToken);
        const data = await parseJsonSafe<RoomStateApiResponse>(res);

        if (res.status === 401) {
          clearSessionMemory();
          setSyncError(data?.error ?? 'Sesi berakhir. Silakan masuk kembali.');
          setSyncStatus('error');
          return;
        }

        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Gagal memuat data room dari server.');
        }

        setStorageMode(data.storageMode);
        setActiveRoom(data.room);
        setMemberRole(data.memberRole);
        setTransactions(data.transactions ?? []);
        setGoals(data.goals ?? []);
        setContributions(data.contributions ?? []);
        setSummary(data.summary ?? null);
        setSyncError(null);
        setSyncStatus(data.storageMode === 'supabase' ? 'synced' : 'local');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal terhubung ke server.';
        setSyncStatus('error');
        setSyncError(msg);
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [authedFetch, clearSessionMemory]
  );

  // Authenticated SSE subscription (Authorization: Bearer header via fetch stream)
  useEffect(() => {
    if (!sessionToken) return;

    const controller = new AbortController();
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connectSse = async () => {
      try {
        const res = await fetch('/api/rooms/events', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            Accept: 'text/event-stream',
          },
          cache: 'no-store',
          signal: controller.signal,
        });

        if (res.status === 401) {
          clearSessionMemory();
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error('SSE unavailable');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            if (block.includes('event: room_updated')) {
              void fetchRoomState(sessionToken, true);
            }
          }
        }
      } catch {
        // Reconnect cleanly unless aborted
      }

      if (!closed && !controller.signal.aborted) {
        reconnectTimer = setTimeout(connectSse, 4000);
      }
    };

    void connectSse();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchRoomState(sessionToken, true);
      }
    };
    const handleOnline = () => {
      void fetchRoomState(sessionToken, true);
    };
    const handleOffline = () => {
      setSyncStatus('error');
      setSyncError('Koneksi internet terputus. Data baru tidak dapat dikirim sampai koneksi pulih.');
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      closed = true;
      controller.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [sessionToken, clearSessionMemory, fetchRoomState]);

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

  const createRoom = useCallback(
    async (input: {
      room_name: string;
      user_1_name: string;
      user_2_name: string;
      pin: string;
      initial_goal_title?: string;
      initial_goal_target?: number;
    }): Promise<CreateRoomWithSessionResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await fetch('/api/rooms/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          ok: boolean;
          room?: RoomConfig;
          sessionToken?: string;
          error?: string;
        }>(res);

        if (!res.ok || !data?.ok || !data.room || !data.sessionToken) {
          setSyncStatus('error');
          return {
            ok: false,
            error: data?.error ?? 'Gagal membuat Room baru.',
          };
        }

        setSyncStatus(storageMode === 'supabase' ? 'synced' : 'local');
        return {
          ok: true,
          room: data.room,
          sessionToken: data.sessionToken,
        };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat membuat Room.' };
      }
    },
    [storageMode]
  );

  const joinRoom = useCallback(
    async (input: {
      room_code: string;
      pin: string;
    }): Promise<CreateRoomWithSessionResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await fetch('/api/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          ok: boolean;
          room?: RoomConfig;
          sessionToken?: string;
          error?: string;
        }>(res);

        if (!res.ok || !data?.ok || !data.room || !data.sessionToken) {
          setSyncStatus(res.status >= 500 ? 'error' : storageMode === 'supabase' ? 'synced' : 'local');
          return {
            ok: false,
            error: data?.error ?? 'Kode Room atau PIN tidak valid.',
          };
        }

        setSyncStatus(storageMode === 'supabase' ? 'synced' : 'local');
        return {
          ok: true,
          room: data.room,
          sessionToken: data.sessionToken,
        };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat memeriksa Room.' };
      }
    },
    [storageMode]
  );

  const activateSession = useCallback(
    async (ticket: RoomSessionTicket) => {
      setSessionToken(ticket.sessionToken);
      sessionTokenRef.current = ticket.sessionToken;
      setActiveRoom(ticket.room);
      setMemberRole(null);
      await fetchRoomState(ticket.sessionToken, false);
    },
    [fetchRoomState]
  );

  const selectMemberRole = useCallback(
    async (role: UserId): Promise<MutationResult> => {
      if (!sessionTokenRef.current) {
        return { ok: false, error: 'Sesi belum aktif.' };
      }
      try {
        const res = await authedFetch('/api/rooms/select-role', {
          method: 'POST',
          body: JSON.stringify({ role }),
        });
        const data = await parseJsonSafe<{ ok: boolean; memberRole?: UserId; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok || !data.memberRole) {
          return { ok: false, error: data?.error ?? 'Gagal mengunci identitas pengguna.' };
        }
        setMemberRole(data.memberRole);
        await fetchRoomState(sessionTokenRef.current, true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal mengunci identitas ke server.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const logout = useCallback(async () => {
    const token = sessionTokenRef.current;
    clearSessionMemory();
    if (!token) return;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
    } catch {
      // session already cleared locally; server TTL also expires token
    }
  }, [clearSessionMemory]);

  const updatePin = useCallback(
    async (currentPin: string, newPin: string): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch('/api/rooms/pin', {
          method: 'PATCH',
          body: JSON.stringify({ current_pin: currentPin, new_pin: newPin }),
        });
        const data = await parseJsonSafe<{ ok: boolean; room?: RoomConfig; error?: string }>(res);
        if (res.status === 401 && !data?.error?.toLowerCase().includes('pin saat ini')) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok || !data.room) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal memperbarui PIN.' };
        }
        setActiveRoom(data.room);
        setSyncStatus(storageMode === 'supabase' ? 'synced' : 'local');
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat mengubah PIN.' };
      }
    },
    [authedFetch, clearSessionMemory, storageMode]
  );

  const updateRoomName = useCallback(
    async (roomName: string): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch('/api/rooms/name', {
          method: 'PATCH',
          body: JSON.stringify({ room_name: roomName }),
        });
        const data = await parseJsonSafe<{ ok: boolean; room?: RoomConfig; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok || !data.room) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal memperbarui nama Room.' };
        }
        setActiveRoom(data.room);
        setSyncStatus(storageMode === 'supabase' ? 'synced' : 'local');
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal memperbarui nama Room.' };
      }
    },
    [authedFetch, clearSessionMemory, storageMode]
  );

  const updateUserProfile = useCallback(
    async (_userId: UserId, displayName: string): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch('/api/rooms/profile', {
          method: 'PATCH',
          body: JSON.stringify({ display_name: displayName }),
        });
        const data = await parseJsonSafe<{ ok: boolean; room?: RoomConfig; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok || !data.room) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal memperbarui nama profil.' };
        }
        setActiveRoom(data.room);
        setSyncStatus(storageMode === 'supabase' ? 'synced' : 'local');
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal memperbarui nama pengguna.' };
      }
    },
    [authedFetch, clearSessionMemory, storageMode]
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
      setSyncStatus('syncing');
      setSyncError(null);
      const idempotencyKey = createIdempotencyKey();
      try {
        const res = await authedFetch('/api/transactions', {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            type: input.type,
            category: input.category,
            amount: input.amount,
            note: input.note,
            transaction_date: input.transaction_date,
          }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          const msg = data?.error ?? 'Gagal menyimpan transaksi.';
          setSyncError(msg);
          return { ok: false, error: msg };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat menyimpan transaksi.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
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
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/transactions/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            type: input.type,
            category: input.category,
            amount: input.amount,
            note: input.note,
            transaction_date: input.transaction_date,
          }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          const msg = data?.error ?? 'Gagal memperbarui transaksi.';
          setSyncError(msg);
          return { ok: false, error: msg };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat memperbarui transaksi.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const deleteTransaction = useCallback(
    async (id: string, confirmText = 'hapus'): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/transactions/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ confirmText }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          const msg = data?.error ?? 'Gagal menghapus transaksi.';
          setSyncError(msg);
          return { ok: false, error: msg };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat menghapus transaksi.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const addSavingsGoal = useCallback(
    async (input: { title: string; target_amount: number }): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch('/api/goals', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal membuat target tabungan.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat membuat target.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const updateSavingsGoal = useCallback(
    async (
      id: string,
      input: { title: string; target_amount: number }
    ): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/goals/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal memperbarui target tabungan.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat memperbarui target.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string, confirmText = 'hapus'): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/goals/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ confirmText }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal menghapus target tabungan.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat menghapus target.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const addContribution = useCallback(
    async (input: {
      goal_id: string;
      user_id: UserId;
      amount: number;
      note: string;
    }): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      const idempotencyKey = createIdempotencyKey();
      try {
        const res = await authedFetch('/api/savings', {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            goal_id: input.goal_id,
            amount: input.amount,
            note: input.note,
          }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal menyimpan setoran tabungan.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat menyimpan setoran.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const updateContribution = useCallback(
    async (
      id: string,
      input: { user_id: UserId; amount: number; note: string }
    ): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/savings/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amount: input.amount,
            note: input.note,
          }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal memperbarui setoran.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat memperbarui setoran.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  const deleteContribution = useCallback(
    async (id: string, confirmText = 'hapus'): Promise<MutationResult> => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const res = await authedFetch(`/api/savings/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ confirmText }),
        });
        const data = await parseJsonSafe<{ ok: boolean; error?: string }>(res);
        if (res.status === 401) {
          clearSessionMemory();
          return { ok: false, error: data?.error ?? 'Sesi berakhir.' };
        }
        if (!res.ok || !data?.ok) {
          setSyncStatus('error');
          return { ok: false, error: data?.error ?? 'Gagal menghapus setoran.' };
        }
        await fetchRoomState(undefined, true);
        return { ok: true };
      } catch {
        setSyncStatus('error');
        return { ok: false, error: 'Gagal menghubungi server saat menghapus setoran.' };
      }
    },
    [authedFetch, clearSessionMemory, fetchRoomState]
  );

  return {
    loading,
    isAuthenticated: Boolean(sessionToken && activeRoom),
    storageMode,
    syncStatus,
    syncError,
    clearSyncError: () => setSyncError(null),
    refreshSync: () => fetchRoomState(undefined, false),
    activeRoom,
    memberRole,
    profiles,
    transactions,
    goals,
    contributions,
    summary,
    createRoom,
    joinRoom,
    activateSession,
    selectMemberRole,
    logout,
    updatePin,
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
