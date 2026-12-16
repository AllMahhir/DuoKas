import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import {
  CreateRoomResult,
  MutationResult,
  PersonalSavingAccount,
  PersonalSavingEntry,
  PersonalSavingEntryType,
  RoomConfig,
  RoomSummary,
  SavedRoomLink,
  SavingsContribution,
  SavingsGoal,
  SyncStatus,
  Transaction,
  TransactionType,
  UserId,
  UserProfile,
} from '../types';
import { normalizeRoomCode } from '../utils/format';
import { derivePinDigest } from '../utils/pinDigest';
import { computeRoomSummary } from '../utils/summary';

export interface RoomSessionTicket {
  room: RoomConfig;
  sessionToken: string;
  initialRole?: UserId | null;
}

export interface CreateRoomWithSessionResult extends CreateRoomResult {
  sessionToken?: string;
  initialRole?: UserId | null;
  needsPin?: boolean;
}

export interface AuthUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_AMOUNT = 1_000_000_000_000;
const ACTIVE_ROOM_STORAGE_PREFIX = 'duokas_active_room_';
const EXPLICIT_LOBBY_PREFIX = 'duokas_explicit_lobby_';

function saveActiveRoomHint(uid: string, roomCode: string): void {
  try {
    localStorage.setItem(`${ACTIVE_ROOM_STORAGE_PREFIX}${uid}`, roomCode);
    localStorage.removeItem(`${EXPLICIT_LOBBY_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

function markExplicitLobby(uid: string): void {
  try {
    localStorage.removeItem(`${ACTIVE_ROOM_STORAGE_PREFIX}${uid}`);
    localStorage.setItem(`${EXPLICIT_LOBBY_PREFIX}${uid}`, '1');
  } catch {
    // ignore storage errors
  }
}

function clearAllRoomHints(uid: string): void {
  try {
    localStorage.removeItem(`${ACTIVE_ROOM_STORAGE_PREFIX}${uid}`);
    localStorage.removeItem(`${EXPLICIT_LOBBY_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

function readActiveRoomHint(uid: string): string | null {
  try {
    const raw = localStorage.getItem(`${ACTIVE_ROOM_STORAGE_PREFIX}${uid}`);
    return raw ? normalizeRoomCode(raw) : null;
  } catch {
    return null;
  }
}

function isExplicitLobbyMarked(uid: string): boolean {
  try {
    return localStorage.getItem(`${EXPLICIT_LOBBY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function createEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function isFirestorePermissionError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

function isQuotaExceededError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes('quota exceeded');
}

function mapFirebaseUser(u: FirebaseUser | null): AuthUserSummary | null {
  if (!u) return null;
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: u.emailVerified,
  };
}

export function useDuoKasStore() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [storageMode] = useState<'firebase' | 'local'>('firebase');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const activeRoomCodeRef = useRef<string | null>(null);
  activeRoomCodeRef.current = activeRoomCode;

  const [activeRoom, setActiveRoom] = useState<RoomConfig | null>(null);
  const [memberRole, setMemberRole] = useState<UserId | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);
  const [personalSavings, setPersonalSavings] = useState<PersonalSavingAccount[]>([]);
  const [personalSavingEntries, setPersonalSavingEntries] = useState<PersonalSavingEntry[]>([]);
  const [savedRooms, setSavedRooms] = useState<SavedRoomLink[]>([]);

  // Client-side rate-limit tracker for PIN verification attempts
  const failedPinAttemptsRef = useRef<{ count: number; lockedUntil: number }>({
    count: 0,
    lockedUntil: 0,
  });

  if (fatalError) {
    throw fatalError;
  }

  const triggerFatalFirestoreError = useCallback(
    (err: unknown, operationType: OperationType, path: string | null) => {
      try {
        handleFirestoreError(err, operationType, path);
      } catch (structuredErr) {
        setFatalError(
          structuredErr instanceof Error ? structuredErr : new Error(String(structuredErr))
        );
      }
    },
    []
  );

  const clearSessionMemory = useCallback(() => {
    setActiveRoomCode(null);
    activeRoomCodeRef.current = null;
    setActiveRoom(null);
    setMemberRole(null);
    setTransactions([]);
    setGoals([]);
    setContributions([]);
    setPersonalSavings([]);
    setPersonalSavingEntries([]);
    setSyncError(null);
  }, []);

  const authRestoreTokenRef = useRef(0);

  // 1. Auth readiness gate + automatic active Room restoration on reload
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        const token = ++authRestoreTokenRef.current;
        const mapped = mapFirebaseUser(firebaseUser);
        setAuthUser(mapped);
        setAuthReady(true);

        if (!mapped || !mapped.emailVerified) {
          clearSessionMemory();
          setSavedRooms([]);
          setLoading(false);
          return;
        }

        // If already inside a room for this signed-in session, keep active state
        if (activeRoomCodeRef.current) {
          setLoading(false);
          return;
        }

        setLoading(true);
        void (async () => {
          try {
            const uid = mapped.uid;
            let candidateCode = readActiveRoomHint(uid);

            if (!candidateCode && !isExplicitLobbyMarked(uid)) {
              const linksSnap = await getDocs(
                query(collection(db, `users/${uid}/room_links`), limit(10))
              );
              const links: SavedRoomLink[] = linksSnap.docs
                .map((d) => {
                  const data = d.data();
                  return {
                    room_code: String(data.room_code || d.id),
                    room_name: String(data.room_name || 'Room DuoKas'),
                    role: (data.role === 'user_1' || data.role === 'user_2'
                      ? data.role
                      : 'pending') as 'pending' | UserId,
                    joined_at: timestampToIso(data.joinedAt),
                    updated_at: timestampToIso(data.updatedAt),
                  };
                })
                .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

              if (authRestoreTokenRef.current !== token) return;
              setSavedRooms(links);
              if (links.length > 0) {
                candidateCode = normalizeRoomCode(links[0].room_code);
              }
            }

            if (candidateCode && /^[A-Z0-9]{6}$/.test(candidateCode)) {
              try {
                const memberSnap = await getDoc(
                  doc(db, 'rooms', candidateCode, 'members', uid)
                );
                if (memberSnap.exists()) {
                  const roomSnap = await getDoc(doc(db, 'rooms', candidateCode));
                  if (roomSnap.exists() && authRestoreTokenRef.current === token) {
                    const d = roomSnap.data();
                    const roleData = memberSnap.data().role;
                    const resolvedRole: UserId | null =
                      roleData === 'user_1' || roleData === 'user_2' ? roleData : null;
                    const room: RoomConfig = {
                      room_code: String(d.room_code),
                      room_name: String(d.room_name),
                      user_1_name: String(d.user_1_name),
                      user_2_name: String(d.user_2_name),
                      has_pin: true,
                      savings_target: Number(d.savings_target || 0),
                      created_at: timestampToIso(d.createdAt),
                      updated_at: timestampToIso(d.updatedAt),
                    };
                    setActiveRoom(room);
                    setMemberRole(resolvedRole);
                    setActiveRoomCode(candidateCode);
                    activeRoomCodeRef.current = candidateCode;
                    saveActiveRoomHint(uid, candidateCode);
                  } else if (authRestoreTokenRef.current === token) {
                    markExplicitLobby(uid);
                  }
                } else if (authRestoreTokenRef.current === token) {
                  markExplicitLobby(uid);
                }
              } catch (err) {
                if (isFirestorePermissionError(err)) {
                  // PIN changed or permission denied -> clear stale room hint and fall back to Lobby
                  markExplicitLobby(uid);
                } else if (authRestoreTokenRef.current === token) {
                  // Transient/offline error -> attach listeners so Firestore cache/reconnect restores Room
                  setActiveRoomCode(candidateCode);
                  activeRoomCodeRef.current = candidateCode;
                }
              }
            }
          } catch {
            // Non-fatal startup restore failure
          } finally {
            if (authRestoreTokenRef.current === token) {
              setLoading(false);
            }
          }
        })();
      },
      (err) => {
        setAuthError(err.message || 'Gagal memverifikasi status login Google.');
        setAuthReady(true);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, [clearSessionMemory]);

  const loadSavedRooms = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!authReady || !uid || !auth.currentUser?.emailVerified) {
      setSavedRooms([]);
      return;
    }
    const path = `users/${uid}/room_links`;
    try {
      const q = query(collection(db, path), limit(10));
      const snap = await getDocs(q);
      const list: SavedRoomLink[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            room_code: String(data.room_code || d.id),
            room_name: String(data.room_name || 'Room DuoKas'),
            role: (data.role === 'user_1' || data.role === 'user_2'
              ? data.role
              : 'pending') as 'pending' | UserId,
            joined_at: timestampToIso(data.joinedAt),
            updated_at: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      setSavedRooms(list);
    } catch (err) {
      if (isFirestorePermissionError(err) || isQuotaExceededError(err)) {
        triggerFatalFirestoreError(err, OperationType.LIST, path);
      }
    }
  }, [authReady, triggerFatalFirestoreError]);

  useEffect(() => {
    if (!authReady || !authUser?.uid || !authUser.emailVerified) return;
    if (!activeRoomCode) {
      void loadSavedRooms();
    }
  }, [authReady, authUser?.uid, authUser?.emailVerified, activeRoomCode, loadSavedRooms]);

  // 2. Real-time Firestore room listeners (only attached when auth is ready + verified + room active)
  useEffect(() => {
    const uid = authUser?.uid;
    if (!authReady || !uid || !authUser?.emailVerified || !activeRoomCode) {
      return;
    }

    setSyncStatus('syncing');
    const roomDocPath = `rooms/${activeRoomCode}`;
    const memberDocPath = `rooms/${activeRoomCode}/members/${uid}`;
    const txCollectionPath = `rooms/${activeRoomCode}/transactions`;
    const goalsCollectionPath = `rooms/${activeRoomCode}/savings_goals`;
    const savingsCollectionPath = `rooms/${activeRoomCode}/savings`;
    const personalAccountsPath = `rooms/${activeRoomCode}/personal_savings`;
    const personalEntriesPath = `rooms/${activeRoomCode}/personal_savings_entries`;

    let readyFlags = {
      room: false,
      member: false,
      tx: false,
      goals: false,
      savings: false,
      personalAccounts: false,
      personalEntries: false,
    };

    const markSyncedIfAllReady = () => {
      if (
        readyFlags.room &&
        readyFlags.member &&
        readyFlags.tx &&
        readyFlags.goals &&
        readyFlags.savings &&
        readyFlags.personalAccounts &&
        readyFlags.personalEntries
      ) {
        setSyncStatus('synced');
        setSyncError(null);
      }
    };

    const unsubRoom = onSnapshot(
      doc(db, 'rooms', activeRoomCode),
      (snap) => {
        if (!snap.exists()) {
          const curUid = auth.currentUser?.uid;
          if (curUid) markExplicitLobby(curUid);
          clearSessionMemory();
          return;
        }
        const d = snap.data();
        setActiveRoom({
          room_code: String(d.room_code),
          room_name: String(d.room_name),
          user_1_name: String(d.user_1_name),
          user_2_name: String(d.user_2_name),
          has_pin: true,
          savings_target: Number(d.savings_target || 0),
          created_at: timestampToIso(d.createdAt),
          updated_at: timestampToIso(d.updatedAt),
        });
        readyFlags.room = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.GET, roomDocPath);
      }
    );

    const unsubMember = onSnapshot(
      doc(db, 'rooms', activeRoomCode, 'members', uid),
      (snap) => {
        if (!snap.exists()) {
          markExplicitLobby(uid);
          clearSessionMemory();
          return;
        }
        const d = snap.data();
        const role = d.role === 'user_1' || d.role === 'user_2' ? d.role : null;
        setMemberRole(role);
        readyFlags.member = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.GET, memberDocPath);
      }
    );

    const txQuery = query(
      collection(db, 'rooms', activeRoomCode, 'transactions'),
      where('room_code', '==', activeRoomCode),
      limit(300)
    );
    const unsubTx = onSnapshot(
      txQuery,
      (snap) => {
        const list: Transaction[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              room_code: String(data.room_code),
              user_id: data.user_id as UserId,
              authorUid: typeof data.authorUid === 'string' ? data.authorUid : undefined,
              type: data.type as TransactionType,
              category: String(data.category),
              amount: Number(data.amount),
              note: String(data.note ?? ''),
              transaction_date: String(data.transaction_date),
              created_at: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => {
            const byDate = b.transaction_date.localeCompare(a.transaction_date);
            if (byDate !== 0) return byDate;
            return b.created_at.localeCompare(a.created_at);
          });
        setTransactions(list);
        readyFlags.tx = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.LIST, txCollectionPath);
      }
    );

    const goalsQuery = query(
      collection(db, 'rooms', activeRoomCode, 'savings_goals'),
      where('room_code', '==', activeRoomCode),
      limit(50)
    );
    const unsubGoals = onSnapshot(
      goalsQuery,
      (snap) => {
        const list: SavingsGoal[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              room_code: String(data.room_code),
              title: String(data.title),
              target_amount: Number(data.target_amount),
              created_at: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        setGoals(list);
        readyFlags.goals = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.LIST, goalsCollectionPath);
      }
    );

    const savingsQuery = query(
      collection(db, 'rooms', activeRoomCode, 'savings'),
      where('room_code', '==', activeRoomCode),
      limit(300)
    );
    const unsubSavings = onSnapshot(
      savingsQuery,
      (snap) => {
        const list: SavingsContribution[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              room_code: String(data.room_code),
              goal_id: typeof data.goal_id === 'string' ? data.goal_id : null,
              user_id: data.user_id as UserId,
              authorUid: typeof data.authorUid === 'string' ? data.authorUid : undefined,
              amount: Number(data.amount),
              note: String(data.note ?? ''),
              created_at: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        setContributions(list);
        readyFlags.savings = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.LIST, savingsCollectionPath);
      }
    );

    const personalAccountsQuery = query(
      collection(db, 'rooms', activeRoomCode, 'personal_savings'),
      where('room_code', '==', activeRoomCode),
      limit(100)
    );
    const unsubPersonalAccounts = onSnapshot(
      personalAccountsQuery,
      (snap) => {
        const list: PersonalSavingAccount[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              room_code: String(data.room_code),
              title: String(data.title),
              target_amount: Number(data.target_amount || 0),
              user_id: data.user_id as UserId,
              ownerUid: String(data.ownerUid || ''),
              created_at: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        setPersonalSavings(list);
        readyFlags.personalAccounts = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.LIST, personalAccountsPath);
      }
    );

    const personalEntriesQuery = query(
      collection(db, 'rooms', activeRoomCode, 'personal_savings_entries'),
      where('room_code', '==', activeRoomCode),
      limit(300)
    );
    const unsubPersonalEntries = onSnapshot(
      personalEntriesQuery,
      (snap) => {
        const list: PersonalSavingEntry[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              room_code: String(data.room_code),
              account_id: String(data.account_id),
              user_id: data.user_id as UserId,
              authorUid: String(data.authorUid || ''),
              entry_type: (data.entry_type === 'withdraw'
                ? 'withdraw'
                : 'deposit') as PersonalSavingEntryType,
              amount: Number(data.amount),
              note: String(data.note ?? ''),
              created_at: timestampToIso(data.createdAt),
            };
          })
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        setPersonalSavingEntries(list);
        readyFlags.personalEntries = true;
        markSyncedIfAllReady();
      },
      (err) => {
        setSyncStatus('error');
        triggerFatalFirestoreError(err, OperationType.LIST, personalEntriesPath);
      }
    );

    const handleOnline = () => {
      setSyncStatus('synced');
      setSyncError(null);
    };
    const handleOffline = () => {
      setSyncStatus('error');
      setSyncError('Koneksi internet terputus. Data akan tersinkron kembali saat koneksi pulih.');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubRoom();
      unsubMember();
      unsubTx();
      unsubGoals();
      unsubSavings();
      unsubPersonalAccounts();
      unsubPersonalEntries();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [
    authReady,
    authUser?.uid,
    authUser?.emailVerified,
    activeRoomCode,
    clearSessionMemory,
    triggerFatalFirestoreError,
  ]);

  const summary = useMemo<RoomSummary | null>(() => {
    if (!activeRoom) return null;
    return computeRoomSummary(
      transactions,
      goals,
      contributions,
      new Date(),
      personalSavingEntries
    );
  }, [activeRoom, transactions, goals, contributions, personalSavingEntries]);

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

  const signInWithGoogle = useCallback(async (): Promise<MutationResult> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (!cred.user.emailVerified) {
        await signOut(auth);
        const msg = 'Akun Google Anda belum terverifikasi emailnya.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      let msg = 'Gagal masuk dengan akun Google.';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Login Google dibatalkan.';
      } else if (code === 'auth/popup-blocked') {
        msg = 'Pop-up login Google diblokir browser. Izinkan pop-up untuk situs ini.';
      } else if (code === 'auth/unauthorized-domain') {
        msg = 'Domain aplikasi belum diizinkan pada Firebase Auth.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Gagal terhubung ke layanan login Google. Periksa koneksi internet Anda.';
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Metode login Google belum diaktifkan di proyek Firebase.';
      } else if (code === 'auth/user-disabled') {
        msg = 'Akun Google ini dinonaktifkan di Firebase Auth.';
      } else if (code) {
        msg = `Gagal masuk dengan akun Google (${code}).`;
      }
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid) clearAllRoomHints(uid);
    clearSessionMemory();
    setSavedRooms([]);
    try {
      await signOut(auth);
    } catch {
      // ignore signOut errors
    }
  }, [clearSessionMemory]);

  const createRoom = useCallback(
    async (input: {
      room_name: string;
      user_1_name: string;
      user_2_name: string;
      pin: string;
      initial_goal_title?: string;
      initial_goal_target?: number;
    }): Promise<CreateRoomWithSessionResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) {
        return { ok: false, error: 'Silakan masuk dengan akun Google terlebih dahulu.' };
      }

      const roomName = (input.room_name.trim() || 'Kas Berdua').slice(0, 60);
      const user1Name = input.user_1_name.trim().slice(0, 40);
      const user2Name = input.user_2_name.trim().slice(0, 40);
      const pin = input.pin.trim();

      if (!user1Name || !user2Name) {
        return { ok: false, error: 'Nama Pengguna 1 dan Pengguna 2 wajib diisi.' };
      }
      if (!/^\d{4,6}$/.test(pin)) {
        return { ok: false, error: 'PIN Room harus 4 hingga 6 digit angka.' };
      }

      const parsedTarget =
        typeof input.initial_goal_target === 'number' &&
        Number.isFinite(input.initial_goal_target) &&
        input.initial_goal_target > 0
          ? Math.min(MAX_AMOUNT, Math.trunc(input.initial_goal_target))
          : 0;
      const goalTitle = (input.initial_goal_title?.trim() || 'Tabungan Bersama').slice(0, 80);

      setSyncStatus('syncing');
      setSyncError(null);

      const roomCode = generateRoomCode();
      const uid = currentUser.uid;
      const batchPath = `rooms/${roomCode}`;

      try {
        const pinDigest = await derivePinDigest(roomCode, pin);
        const batch = writeBatch(db);

        batch.set(doc(db, 'rooms', roomCode), {
          room_code: roomCode,
          room_name: roomName,
          user_1_name: user1Name,
          user_2_name: user2Name,
          ownerUid: uid,
          savings_target: parsedTarget,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'rooms', roomCode, 'vault', 'pin'), {
          pinDigest,
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'rooms', roomCode, 'members', uid), {
          uid,
          role: 'pending',
          joinPinDigest: pinDigest,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (parsedTarget > 0) {
          const goalId = createEntityId('goal');
          batch.set(doc(db, 'rooms', roomCode, 'savings_goals', goalId), {
            id: goalId,
            room_code: roomCode,
            title: goalTitle,
            target_amount: parsedTarget,
            createdByUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.set(doc(db, 'users', uid, 'room_links', roomCode), {
          room_code: roomCode,
          room_name: roomName,
          role: 'pending',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await batch.commit();

        const nowIso = new Date().toISOString();
        const createdRoom: RoomConfig = {
          room_code: roomCode,
          room_name: roomName,
          user_1_name: user1Name,
          user_2_name: user2Name,
          has_pin: true,
          savings_target: parsedTarget,
          created_at: nowIso,
          updated_at: nowIso,
        };

        setSyncStatus('synced');
        return {
          ok: true,
          room: createdRoom,
          sessionToken: roomCode,
        };
      } catch (err) {
        setSyncStatus('error');
        if (isQuotaExceededError(err)) {
          return {
            ok: false,
            error: 'Kuota harian Firestore tercapai. Silakan coba lagi besok.',
          };
        }
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, batchPath);
          return {
            ok: false,
            error: 'Izin pembuatan Room ditolak oleh aturan keamanan Firestore.',
          };
        }
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : 'Gagal membuat Room baru di Firestore.',
        };
      }
    },
    [triggerFatalFirestoreError]
  );

  const joinRoom = useCallback(
    async (input: {
      room_code: string;
      pin: string;
    }): Promise<CreateRoomWithSessionResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) {
        return { ok: false, error: 'Silakan masuk dengan akun Google terlebih dahulu.' };
      }

      const now = Date.now();
      if (failedPinAttemptsRef.current.lockedUntil > now) {
        const waitSec = Math.ceil((failedPinAttemptsRef.current.lockedUntil - now) / 1000);
        return {
          ok: false,
          error: `Terlalu banyak percobaan PIN gagal. Tunggu ${waitSec} detik sebelum mencoba lagi.`,
        };
      }

      const roomCode = normalizeRoomCode(input.room_code);
      const pin = input.pin.trim();
      if (!/^[A-Z0-9]{6}$/.test(roomCode)) {
        return { ok: false, error: 'Kode Room harus 6 karakter huruf/angka.' };
      }
      if (!/^\d{4,6}$/.test(pin)) {
        return { ok: false, error: 'PIN Room harus 4 hingga 6 digit angka.' };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const uid = currentUser.uid;
      const memberRef = doc(db, 'rooms', roomCode, 'members', uid);

      try {
        const pinDigest = await derivePinDigest(roomCode, pin);
        const existingMemberSnap = await getDoc(memberRef);

        if (existingMemberSnap.exists()) {
          await updateDoc(memberRef, {
            joinPinDigest: pinDigest,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid,
            role: 'pending',
            joinPinDigest: pinDigest,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const roomSnap = await getDoc(doc(db, 'rooms', roomCode));
        if (!roomSnap.exists()) {
          setSyncStatus('error');
          return { ok: false, error: 'Room tidak ditemukan.' };
        }

        const d = roomSnap.data();
        const roleData = existingMemberSnap.exists() ? existingMemberSnap.data().role : 'pending';
        const resolvedRole: 'pending' | UserId =
          roleData === 'user_1' || roleData === 'user_2' ? roleData : 'pending';

        const linkRef = doc(db, 'users', uid, 'room_links', roomCode);
        const existingLinkSnap = await getDoc(linkRef);
        if (existingLinkSnap.exists()) {
          await updateDoc(linkRef, {
            room_name: String(d.room_name),
            role: resolvedRole,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(linkRef, {
            room_code: roomCode,
            room_name: String(d.room_name),
            role: resolvedRole,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        failedPinAttemptsRef.current = { count: 0, lockedUntil: 0 };

        const room: RoomConfig = {
          room_code: String(d.room_code),
          room_name: String(d.room_name),
          user_1_name: String(d.user_1_name),
          user_2_name: String(d.user_2_name),
          has_pin: true,
          savings_target: Number(d.savings_target || 0),
          created_at: timestampToIso(d.createdAt),
          updated_at: timestampToIso(d.updatedAt),
        };

        setSyncStatus('synced');
        return {
          ok: true,
          room,
          sessionToken: roomCode,
          initialRole: resolvedRole === 'pending' ? null : resolvedRole,
        };
      } catch (err) {
        setSyncStatus('synced');
        if (isFirestorePermissionError(err)) {
          const nextCount = failedPinAttemptsRef.current.count + 1;
          const lockMs =
            nextCount >= 5 ? Math.min(60_000, 15_000 * Math.pow(2, nextCount - 5)) : 0;
          failedPinAttemptsRef.current = {
            count: nextCount,
            lockedUntil: lockMs > 0 ? Date.now() + lockMs : 0,
          };
          return {
            ok: false,
            error: 'Kode Room tidak ditemukan atau PIN akses salah.',
          };
        }
        if (isQuotaExceededError(err)) {
          return {
            ok: false,
            error: 'Kuota harian Firestore tercapai. Silakan coba lagi besok.',
          };
        }
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : 'Gagal memeriksa Kode Room & PIN di Firestore.',
        };
      }
    },
    []
  );

  const openSavedRoom = useCallback(
    async (rawRoomCode: string): Promise<CreateRoomWithSessionResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) {
        return { ok: false, error: 'Silakan masuk dengan akun Google terlebih dahulu.' };
      }

      const roomCode = normalizeRoomCode(rawRoomCode);
      const uid = currentUser.uid;
      try {
        const memberSnap = await getDoc(doc(db, 'rooms', roomCode, 'members', uid));
        if (!memberSnap.exists()) {
          return {
            ok: false,
            needsPin: true,
            error: 'Masukkan PIN Room untuk membuka kembali room ini.',
          };
        }
        const roomSnap = await getDoc(doc(db, 'rooms', roomCode));
        if (!roomSnap.exists()) {
          return { ok: false, error: 'Room tidak ditemukan.' };
        }
        const d = roomSnap.data();
        const roleData = memberSnap.data().role;
        const resolvedRole: UserId | null =
          roleData === 'user_1' || roleData === 'user_2' ? roleData : null;
        const room: RoomConfig = {
          room_code: String(d.room_code),
          room_name: String(d.room_name),
          user_1_name: String(d.user_1_name),
          user_2_name: String(d.user_2_name),
          has_pin: true,
          savings_target: Number(d.savings_target || 0),
          created_at: timestampToIso(d.createdAt),
          updated_at: timestampToIso(d.updatedAt),
        };
        return { ok: true, room, sessionToken: roomCode, initialRole: resolvedRole };
      } catch (err) {
        if (isFirestorePermissionError(err)) {
          return {
            ok: false,
            needsPin: true,
            error: 'PIN Room berubah atau akses perlu diverifikasi ulang. Masukkan PIN Room.',
          };
        }
        return {
          ok: false,
          error: 'Gagal membuka Room tersimpan.',
        };
      }
    },
    []
  );

  const activateSession = useCallback(async (ticket: RoomSessionTicket) => {
    const normalized = normalizeRoomCode(ticket.room.room_code || ticket.sessionToken);
    const uid = auth.currentUser?.uid;
    if (uid && normalized) {
      saveActiveRoomHint(uid, normalized);
    }
    setActiveRoom(ticket.room);
    setMemberRole(ticket.initialRole ?? null);
    setActiveRoomCode(normalized);
    activeRoomCodeRef.current = normalized;
  }, []);

  const selectMemberRole = useCallback(
    async (role: UserId): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const memberPath = `rooms/${roomCode}/members/${uid}`;
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'members', uid), {
          role,
          updatedAt: serverTimestamp(),
        });

        try {
          await updateDoc(doc(db, 'users', uid, 'room_links', roomCode), {
            role,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // room_links bookmark update is non-critical
        }

        setMemberRole(role);
        return { ok: true };
      } catch (err) {
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, memberPath);
        }
        return {
          ok: false,
          error: 'Gagal mengunci identitas pengguna di Firestore.',
        };
      }
    },
    [triggerFatalFirestoreError]
  );

  const logout = useCallback(async () => {
    const prevRoomCode = activeRoomCodeRef.current;
    const uid = auth.currentUser?.uid;

    if (uid) {
      markExplicitLobby(uid);
    }

    // Detach live room listeners first before deleting membership document
    clearSessionMemory();

    if (prevRoomCode && uid) {
      try {
        await deleteDoc(doc(db, 'rooms', prevRoomCode, 'members', uid));
      } catch {
        // Ignore if membership was already cleared
      }
    }
    void loadSavedRooms();
  }, [clearSessionMemory, loadSavedRooms]);

  const updatePin = useCallback(
    async (currentPin: string, newPin: string): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      if (!/^\d{4,6}$/.test(currentPin.trim()) || !/^\d{4,6}$/.test(newPin.trim())) {
        return { ok: false, error: 'PIN harus berupa 4 hingga 6 digit angka.' };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const [currentPinDigest, nextPinDigest] = await Promise.all([
          derivePinDigest(roomCode, currentPin),
          derivePinDigest(roomCode, newPin),
        ]);

        const batch = writeBatch(db);
        batch.update(doc(db, 'rooms', roomCode, 'vault', 'pin'), {
          pinDigest: nextPinDigest,
          currentPinDigest,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'rooms', roomCode, 'members', uid), {
          joinPinDigest: nextPinDigest,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('synced');
        if (isFirestorePermissionError(err)) {
          return { ok: false, error: 'PIN Room saat ini salah.' };
        }
        return { ok: false, error: 'Gagal memperbarui PIN Room.' };
      }
    },
    []
  );

  const updateRoomName = useCallback(
    async (roomName: string): Promise<MutationResult> => {
      const roomCode = activeRoomCodeRef.current;
      const uid = auth.currentUser?.uid;
      if (!roomCode || !uid) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const trimmed = roomName.trim().slice(0, 60);
      if (!trimmed) {
        return { ok: false, error: 'Nama Room tidak boleh kosong.' };
      }

      setSyncStatus('syncing');
      const roomPath = `rooms/${roomCode}`;
      try {
        await updateDoc(doc(db, 'rooms', roomCode), {
          room_name: trimmed,
          updatedAt: serverTimestamp(),
        });
        try {
          await updateDoc(doc(db, 'users', uid, 'room_links', roomCode), {
            room_name: trimmed,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // non-critical bookmark sync
        }
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, roomPath);
        }
        return { ok: false, error: 'Gagal memperbarui nama Room.' };
      }
    },
    [triggerFatalFirestoreError]
  );

  const updateUserProfile = useCallback(
    async (_userId: UserId, displayName: string): Promise<MutationResult> => {
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Identitas pengguna belum dikunci.' };
      }
      const trimmed = displayName.trim().slice(0, 40);
      if (!trimmed) {
        return { ok: false, error: 'Nama tampilan tidak boleh kosong.' };
      }

      setSyncStatus('syncing');
      const roomPath = `rooms/${roomCode}`;
      const field = memberRole === 'user_1' ? 'user_1_name' : 'user_2_name';
      try {
        await updateDoc(doc(db, 'rooms', roomCode), {
          [field]: trimmed,
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, roomPath);
        }
        return { ok: false, error: 'Gagal memperbarui nama profil.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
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
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }

      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal transaksi tidak valid.' };
      }
      const category = input.category.trim().slice(0, 60);
      if (!category) {
        return { ok: false, error: 'Kategori wajib dipilih.' };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
        return { ok: false, error: 'Format tanggal tidak valid.' };
      }

      const txId = createEntityId('tx');
      const txPath = `rooms/${roomCode}/transactions/${txId}`;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        await setDoc(doc(db, 'rooms', roomCode, 'transactions', txId), {
          id: txId,
          room_code: roomCode,
          user_id: memberRole,
          authorUid: uid,
          type: input.type,
          category,
          amount,
          note: input.note.trim().slice(0, 200),
          transaction_date: input.transaction_date,
          idempotency_key: createIdempotencyKey().slice(0, 100),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, txPath);
        }
        return { ok: false, error: 'Gagal menyimpan transaksi ke Firestore.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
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
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal transaksi tidak valid.' };
      }
      const category = input.category.trim().slice(0, 60);
      if (!category) {
        return { ok: false, error: 'Kategori wajib dipilih.' };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.transaction_date)) {
        return { ok: false, error: 'Format tanggal tidak valid.' };
      }

      const txPath = `rooms/${roomCode}/transactions/${id}`;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'transactions', id), {
          type: input.type,
          category,
          amount,
          note: input.note.trim().slice(0, 200),
          transaction_date: input.transaction_date,
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, txPath);
          return {
            ok: false,
            error: 'Anda hanya dapat mengedit transaksi yang Anda buat sendiri.',
          };
        }
        return { ok: false, error: 'Gagal memperbarui transaksi.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const deleteTransaction = useCallback(
    async (id: string, confirmText = ''): Promise<MutationResult> => {
      if (confirmText.trim().toLowerCase() !== 'hapus') {
        return { ok: false, error: 'Ketik kata "hapus" untuk mengonfirmasi.' };
      }
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const txPath = `rooms/${roomCode}/transactions/${id}`;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await deleteDoc(doc(db, 'rooms', roomCode, 'transactions', id));
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.DELETE, txPath);
          return {
            ok: false,
            error: 'Anda hanya dapat menghapus transaksi yang Anda buat sendiri.',
          };
        }
        return { ok: false, error: 'Gagal menghapus transaksi.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const addSavingsGoal = useCallback(
    async (input: { title: string; target_amount: number }): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const title = input.title.trim().slice(0, 80);
      const targetAmount = Math.trunc(input.target_amount);
      if (!title) {
        return { ok: false, error: 'Nama target wajib diisi.' };
      }
      if (!Number.isFinite(targetAmount) || targetAmount < 1 || targetAmount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal target tidak valid.' };
      }

      const goalId = createEntityId('goal');
      const goalPath = `rooms/${roomCode}/savings_goals/${goalId}`;
      setSyncStatus('syncing');
      try {
        await setDoc(doc(db, 'rooms', roomCode, 'savings_goals', goalId), {
          id: goalId,
          room_code: roomCode,
          title,
          target_amount: targetAmount,
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, goalPath);
        }
        return { ok: false, error: 'Gagal membuat target tabungan.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const updateSavingsGoal = useCallback(
    async (
      id: string,
      input: { title: string; target_amount: number }
    ): Promise<MutationResult> => {
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const title = input.title.trim().slice(0, 80);
      const targetAmount = Math.trunc(input.target_amount);
      if (!title) {
        return { ok: false, error: 'Nama target wajib diisi.' };
      }
      if (!Number.isFinite(targetAmount) || targetAmount < 1 || targetAmount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal target tidak valid.' };
      }

      const goalPath = `rooms/${roomCode}/savings_goals/${id}`;
      setSyncStatus('syncing');
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'savings_goals', id), {
          title,
          target_amount: targetAmount,
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, goalPath);
        }
        return { ok: false, error: 'Gagal memperbarui target tabungan.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const deleteSavingsGoal = useCallback(
    async (id: string, confirmText = ''): Promise<MutationResult> => {
      if (confirmText.trim().toLowerCase() !== 'hapus') {
        return { ok: false, error: 'Ketik kata "hapus" untuk mengonfirmasi.' };
      }
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const goalPath = `rooms/${roomCode}/savings_goals/${id}`;
      setSyncStatus('syncing');
      try {
        const savingsSnap = await getDocs(
          query(
            collection(db, 'rooms', roomCode, 'savings'),
            where('room_code', '==', roomCode),
            limit(300)
          )
        );
        const batch = writeBatch(db);
        batch.delete(doc(db, 'rooms', roomCode, 'savings_goals', id));
        for (const sDoc of savingsSnap.docs) {
          if (sDoc.data().goal_id === id) {
            batch.delete(sDoc.ref);
          }
        }
        await batch.commit();
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.DELETE, goalPath);
        }
        return { ok: false, error: 'Gagal menghapus target tabungan.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const addContribution = useCallback(
    async (input: {
      goal_id: string;
      user_id: UserId;
      amount: number;
      note: string;
    }): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal setoran tidak valid.' };
      }
      if (!input.goal_id) {
        return { ok: false, error: 'Target tabungan wajib dipilih.' };
      }

      const savingId = createEntityId('sav');
      const savingPath = `rooms/${roomCode}/savings/${savingId}`;
      setSyncStatus('syncing');
      try {
        await setDoc(doc(db, 'rooms', roomCode, 'savings', savingId), {
          id: savingId,
          room_code: roomCode,
          goal_id: input.goal_id,
          user_id: memberRole,
          authorUid: uid,
          amount,
          note: input.note.trim().slice(0, 200),
          idempotency_key: createIdempotencyKey().slice(0, 100),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, savingPath);
        }
        return { ok: false, error: 'Gagal menyimpan setoran tabungan.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const updateContribution = useCallback(
    async (
      id: string,
      input: { user_id: UserId; amount: number; note: string }
    ): Promise<MutationResult> => {
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal setoran tidak valid.' };
      }

      const savingPath = `rooms/${roomCode}/savings/${id}`;
      setSyncStatus('syncing');
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'savings', id), {
          amount,
          note: input.note.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, savingPath);
          return {
            ok: false,
            error: 'Anda hanya dapat mengedit setoran yang Anda buat sendiri.',
          };
        }
        return { ok: false, error: 'Gagal memperbarui setoran.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const deleteContribution = useCallback(
    async (id: string, confirmText = ''): Promise<MutationResult> => {
      if (confirmText.trim().toLowerCase() !== 'hapus') {
        return { ok: false, error: 'Ketik kata "hapus" untuk mengonfirmasi.' };
      }
      const roomCode = activeRoomCodeRef.current;
      if (!roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }

      const savingPath = `rooms/${roomCode}/savings/${id}`;
      setSyncStatus('syncing');
      try {
        await deleteDoc(doc(db, 'rooms', roomCode, 'savings', id));
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.DELETE, savingPath);
          return {
            ok: false,
            error: 'Anda hanya dapat menghapus setoran yang Anda buat sendiri.',
          };
        }
        return { ok: false, error: 'Gagal menghapus setoran.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const addPersonalSavingAccount = useCallback(
    async (input: { title: string; target_amount?: number }): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const title = input.title.trim().slice(0, 80);
      if (!title) {
        return { ok: false, error: 'Nama tabungan pribadi wajib diisi.' };
      }
      const rawTarget = input.target_amount ?? 0;
      const targetAmount =
        Number.isFinite(rawTarget) && rawTarget > 0
          ? Math.min(MAX_AMOUNT, Math.trunc(rawTarget))
          : 0;

      const accountId = createEntityId('psav');
      const accountPath = `rooms/${roomCode}/personal_savings/${accountId}`;
      setSyncStatus('syncing');
      try {
        await setDoc(doc(db, 'rooms', roomCode, 'personal_savings', accountId), {
          id: accountId,
          room_code: roomCode,
          title,
          target_amount: targetAmount,
          user_id: memberRole,
          ownerUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, accountPath);
        }
        return { ok: false, error: 'Gagal membuat tabungan pribadi.' };
      }
    },
    [memberRole, triggerFatalFirestoreError]
  );

  const updatePersonalSavingAccount = useCallback(
    async (
      id: string,
      input: { title: string; target_amount?: number }
    ): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const existingAccount = personalSavings.find((a) => a.id === id);
      if (existingAccount && existingAccount.ownerUid !== uid) {
        return {
          ok: false,
          error: 'Anda tidak dapat mengubah tabungan pribadi milik rekan.',
        };
      }
      const title = input.title.trim().slice(0, 80);
      if (!title) {
        return { ok: false, error: 'Nama tabungan pribadi wajib diisi.' };
      }
      const rawTarget = input.target_amount ?? 0;
      const targetAmount =
        Number.isFinite(rawTarget) && rawTarget > 0
          ? Math.min(MAX_AMOUNT, Math.trunc(rawTarget))
          : 0;

      const accountPath = `rooms/${roomCode}/personal_savings/${id}`;
      setSyncStatus('syncing');
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'personal_savings', id), {
          title,
          target_amount: targetAmount,
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, accountPath);
          return {
            ok: false,
            error: 'Anda tidak dapat mengubah tabungan pribadi milik rekan.',
          };
        }
        return { ok: false, error: 'Gagal memperbarui tabungan pribadi.' };
      }
    },
    [memberRole, personalSavings, triggerFatalFirestoreError]
  );

  const deletePersonalSavingAccount = useCallback(
    async (id: string, confirmText = ''): Promise<MutationResult> => {
      if (confirmText.trim().toLowerCase() !== 'hapus') {
        return { ok: false, error: 'Ketik kata "hapus" untuk mengonfirmasi.' };
      }
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const existingAccount = personalSavings.find((a) => a.id === id);
      if (existingAccount && existingAccount.ownerUid !== uid) {
        return {
          ok: false,
          error: 'Anda tidak dapat menghapus tabungan pribadi milik rekan.',
        };
      }

      const accountPath = `rooms/${roomCode}/personal_savings/${id}`;
      setSyncStatus('syncing');
      try {
        const entriesSnap = await getDocs(
          query(
            collection(db, 'rooms', roomCode, 'personal_savings_entries'),
            where('room_code', '==', roomCode),
            limit(300)
          )
        );
        const batch = writeBatch(db);
        batch.delete(doc(db, 'rooms', roomCode, 'personal_savings', id));
        for (const eDoc of entriesSnap.docs) {
          if (eDoc.data().account_id === id) {
            batch.delete(eDoc.ref);
          }
        }
        await batch.commit();
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.DELETE, accountPath);
          return {
            ok: false,
            error: 'Anda tidak dapat menghapus tabungan pribadi milik rekan.',
          };
        }
        return { ok: false, error: 'Gagal menghapus tabungan pribadi.' };
      }
    },
    [memberRole, personalSavings, triggerFatalFirestoreError]
  );

  const addPersonalSavingEntry = useCallback(
    async (input: {
      account_id: string;
      entry_type: PersonalSavingEntryType;
      amount: number;
      note: string;
    }): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const account = personalSavings.find((a) => a.id === input.account_id);
      if (!account) {
        return { ok: false, error: 'Tabungan pribadi tidak ditemukan.' };
      }
      if (account.ownerUid !== uid) {
        return {
          ok: false,
          error: 'Hanya pemilik tabungan yang dapat menambah atau mengurangi saldo.',
        };
      }

      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal tidak valid.' };
      }

      const currentBalance = personalSavingEntries
        .filter((e) => e.account_id === input.account_id)
        .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0);

      if (input.entry_type === 'withdraw' && amount > currentBalance) {
        return {
          ok: false,
          error: 'Nominal pengurangan tidak boleh melebihi saldo tabungan pribadi saat ini.',
        };
      }

      const entryId = createEntityId('pse');
      const entryPath = `rooms/${roomCode}/personal_savings_entries/${entryId}`;
      setSyncStatus('syncing');
      try {
        await setDoc(doc(db, 'rooms', roomCode, 'personal_savings_entries', entryId), {
          id: entryId,
          room_code: roomCode,
          account_id: input.account_id,
          user_id: memberRole,
          authorUid: uid,
          entry_type: input.entry_type,
          amount,
          note: input.note.trim().slice(0, 200),
          idempotency_key: createIdempotencyKey().slice(0, 100),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.CREATE, entryPath);
          return {
            ok: false,
            error: 'Hanya pemilik tabungan yang dapat menambah atau mengurangi saldo.',
          };
        }
        return { ok: false, error: 'Gagal menyimpan mutasi tabungan pribadi.' };
      }
    },
    [memberRole, personalSavings, personalSavingEntries, triggerFatalFirestoreError]
  );

  const updatePersonalSavingEntry = useCallback(
    async (
      id: string,
      input: {
        entry_type: PersonalSavingEntryType;
        amount: number;
        note: string;
      }
    ): Promise<MutationResult> => {
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const existingEntry = personalSavingEntries.find((e) => e.id === id);
      if (!existingEntry) {
        return { ok: false, error: 'Riwayat tabungan pribadi tidak ditemukan.' };
      }
      const account = personalSavings.find((a) => a.id === existingEntry.account_id);
      if (existingEntry.authorUid !== uid || (account && account.ownerUid !== uid)) {
        return {
          ok: false,
          error: 'Hanya pemilik tabungan yang dapat mengubah riwayat saldo ini.',
        };
      }

      const amount = Math.trunc(input.amount);
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_AMOUNT) {
        return { ok: false, error: 'Nominal tidak valid.' };
      }

      const otherBalance = personalSavingEntries
        .filter((e) => e.account_id === existingEntry.account_id && e.id !== id)
        .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0);
      const nextDelta = input.entry_type === 'withdraw' ? -amount : amount;
      if (otherBalance + nextDelta < 0) {
        return {
          ok: false,
          error: 'Perubahan ini akan membuat saldo tabungan pribadi menjadi minus.',
        };
      }

      const entryPath = `rooms/${roomCode}/personal_savings_entries/${id}`;
      setSyncStatus('syncing');
      try {
        await updateDoc(doc(db, 'rooms', roomCode, 'personal_savings_entries', id), {
          entry_type: input.entry_type,
          amount,
          note: input.note.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.UPDATE, entryPath);
          return {
            ok: false,
            error: 'Hanya pemilik tabungan yang dapat mengubah riwayat saldo ini.',
          };
        }
        return { ok: false, error: 'Gagal memperbarui riwayat tabungan pribadi.' };
      }
    },
    [memberRole, personalSavings, personalSavingEntries, triggerFatalFirestoreError]
  );

  const deletePersonalSavingEntry = useCallback(
    async (id: string, confirmText = ''): Promise<MutationResult> => {
      if (confirmText.trim().toLowerCase() !== 'hapus') {
        return { ok: false, error: 'Ketik kata "hapus" untuk mengonfirmasi.' };
      }
      const uid = auth.currentUser?.uid;
      const roomCode = activeRoomCodeRef.current;
      if (!uid || !roomCode || !memberRole) {
        return { ok: false, error: 'Sesi Room belum aktif.' };
      }
      const existingEntry = personalSavingEntries.find((e) => e.id === id);
      if (existingEntry) {
        const account = personalSavings.find((a) => a.id === existingEntry.account_id);
        if (existingEntry.authorUid !== uid || (account && account.ownerUid !== uid)) {
          return {
            ok: false,
            error: 'Hanya pemilik tabungan yang dapat menghapus riwayat saldo ini.',
          };
        }
        const remainingBalance = personalSavingEntries
          .filter((e) => e.account_id === existingEntry.account_id && e.id !== id)
          .reduce((acc, e) => acc + (e.entry_type === 'withdraw' ? -e.amount : e.amount), 0);
        if (remainingBalance < 0) {
          return {
            ok: false,
            error: 'Tidak dapat menghapus setoran ini karena saldo sudah terpakai untuk penarikan.',
          };
        }
      }

      const entryPath = `rooms/${roomCode}/personal_savings_entries/${id}`;
      setSyncStatus('syncing');
      try {
        await deleteDoc(doc(db, 'rooms', roomCode, 'personal_savings_entries', id));
        setSyncStatus('synced');
        return { ok: true };
      } catch (err) {
        setSyncStatus('error');
        if (isFirestorePermissionError(err)) {
          triggerFatalFirestoreError(err, OperationType.DELETE, entryPath);
          return {
            ok: false,
            error: 'Hanya pemilik tabungan yang dapat menghapus riwayat saldo ini.',
          };
        }
        return { ok: false, error: 'Gagal menghapus riwayat tabungan pribadi.' };
      }
    },
    [memberRole, personalSavings, personalSavingEntries, triggerFatalFirestoreError]
  );

  const refreshSync = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    const roomCode = activeRoomCodeRef.current;
    if (!uid || !roomCode) {
      await loadSavedRooms();
      return;
    }
    setSyncStatus('syncing');
    try {
      await getDoc(doc(db, 'rooms', roomCode));
      setSyncStatus('synced');
      setSyncError(null);
    } catch (err) {
      setSyncStatus('error');
      if (isFirestorePermissionError(err)) {
        triggerFatalFirestoreError(err, OperationType.GET, `rooms/${roomCode}`);
      } else {
        setSyncError('Gagal menyegarkan data dari Firestore.');
      }
    }
  }, [loadSavedRooms, triggerFatalFirestoreError]);

  const isFirebaseSignedIn = Boolean(authReady && authUser && authUser.emailVerified);

  return {
    authReady,
    authUser,
    authError,
    isFirebaseSignedIn,
    signInWithGoogle,
    signOutGoogle,
    loading,
    isAuthenticated: Boolean(isFirebaseSignedIn && activeRoomCode && activeRoom),
    storageMode,
    syncStatus,
    syncError,
    clearSyncError: () => setSyncError(null),
    refreshSync,
    activeRoom,
    memberRole,
    savedRooms,
    openSavedRoom,
    profiles,
    transactions,
    goals,
    contributions,
    personalSavings,
    personalSavingEntries,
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
    addPersonalSavingAccount,
    updatePersonalSavingAccount,
    deletePersonalSavingAccount,
    addPersonalSavingEntry,
    updatePersonalSavingEntry,
    deletePersonalSavingEntry,
  };
}
