export type UserId = 'user_1' | 'user_2';

export type TransactionType = 'income' | 'expense';

export type PersonalSavingEntryType = 'deposit' | 'withdraw';

export type NavSection =
  | 'dashboard'
  | 'transactions'
  | 'savings'
  | 'personal_savings'
  | 'settings';

export type ThemeId =
  | 'oceanic'
  | 'sunset'
  | 'emerald'
  | 'amethyst'
  | 'midnight';

export type SyncStatus = 'synced' | 'syncing' | 'error' | 'local';

export interface GradientTheme {
  id: ThemeId;
  name: string;
  from: string;
  to: string;
  gradient: string;
}

export const GRADIENT_THEMES: GradientTheme[] = [
  {
    id: 'oceanic',
    name: 'Oceanic Breeze',
    from: '#1D4ED8',
    to: '#06B6D4',
    gradient: 'linear-gradient(135deg, #1D4ED8, #06B6D4)',
  },
  {
    id: 'sunset',
    name: 'Sunset Ember',
    from: '#DC2626',
    to: '#F97316',
    gradient: 'linear-gradient(135deg, #DC2626, #F97316)',
  },
  {
    id: 'emerald',
    name: 'Emerald Forest',
    from: '#059669',
    to: '#0D9488',
    gradient: 'linear-gradient(135deg, #059669, #0D9488)',
  },
  {
    id: 'amethyst',
    name: 'Royal Amethyst',
    from: '#4F46E5',
    to: '#9333EA',
    gradient: 'linear-gradient(135deg, #4F46E5, #9333EA)',
  },
  {
    id: 'midnight',
    name: 'Midnight Gold',
    from: '#1E293B',
    to: '#D97706',
    gradient: 'linear-gradient(135deg, #1E293B, #D97706)',
  },
];

export const INCOME_CATEGORIES = [
  'Gaji',
  'Bonus',
  'Usaha & Freelance',
  'Investasi',
  'Hadiah',
  'Lainnya',
] as const;

export const EXPENSE_CATEGORIES = [
  'Makan & Minum',
  'Belanja Harian',
  'Tagihan & Utilitas',
  'Rumah Tangga',
  'Transportasi',
  'Kesehatan',
  'Hiburan & Liburan',
  'Lainnya',
] as const;

export interface RoomConfig {
  room_code: string;
  room_name: string;
  user_1_name: string;
  user_2_name: string;
  has_pin: boolean;
  savings_target: number;
  created_at: string;
  updated_at: string;
}

export interface UserBalanceSummary {
  income: number;
  expense: number;
  saved: number;
  balance: number;
}

export interface RoomSummary {
  current_month: number;
  current_year: number;
  total_shared_savings: number;
  total_savings_target: number;
  monthly: {
    user_1: UserBalanceSummary;
    user_2: UserBalanceSummary;
  };
  all_time: {
    user_1: UserBalanceSummary;
    user_2: UserBalanceSummary;
  };
  goal_totals: Record<string, number>;
  personal_savings: {
    user_1: number;
    user_2: number;
  };
}

export interface UserProfile {
  id: UserId;
  display_name: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  room_code: string;
  user_id: UserId;
  authorUid?: string;
  type: TransactionType;
  category: string;
  amount: number;
  note: string;
  transaction_date: string; // YYYY-MM-DD
  created_at: string;
}

export interface SavingsGoal {
  id: string;
  room_code: string;
  title: string;
  target_amount: number;
  created_at: string;
}

export interface SavingsContribution {
  id: string;
  room_code: string;
  goal_id: string | null;
  user_id: UserId;
  authorUid?: string;
  amount: number;
  note: string;
  created_at: string;
}

export interface PersonalSavingAccount {
  id: string;
  room_code: string;
  title: string;
  target_amount: number;
  user_id: UserId;
  ownerUid: string;
  created_at: string;
}

export interface PersonalSavingEntry {
  id: string;
  room_code: string;
  account_id: string;
  user_id: UserId;
  authorUid: string;
  entry_type: PersonalSavingEntryType;
  amount: number;
  note: string;
  created_at: string;
}

export interface SavedRoomLink {
  room_code: string;
  room_name: string;
  role: 'pending' | UserId;
  joined_at: string;
  updated_at: string;
}

export interface DepositBurstEffect {
  goalId: string;
  addedAmount: number;
  reachedTarget: boolean;
  timestamp: number;
}

export interface PersonalBurstEffect {
  accountId: string;
  entryType: PersonalSavingEntryType;
  amount: number;
  reachedTarget: boolean;
  timestamp: number;
}

export interface WalletBurstEffect {
  userId: UserId;
  type: TransactionType;
  amount: number;
  category?: string;
  timestamp: number;
}

export type FeedbackToastKind =
  | 'income'
  | 'expense'
  | 'shared_deposit'
  | 'personal_deposit'
  | 'personal_withdraw'
  | 'goal_complete';

export interface FeedbackToastPayload {
  id: number;
  kind: FeedbackToastKind;
  title: string;
  amountLabel: string;
}

export interface MutationResult {
  ok: boolean;
  error?: string;
}

export interface CreateRoomResult extends MutationResult {
  room?: RoomConfig;
}
