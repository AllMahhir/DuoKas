export type UserId = 'user_1' | 'user_2';

export type TransactionType = 'income' | 'expense';

export interface RoomRow {
  room_code: string;
  room_name: string;
  user_1_name: string;
  user_2_name: string;
  pin_hash: string;
  savings_target: number;
  created_at: string;
  updated_at: string;
}

export interface RoomPublicConfig {
  room_code: string;
  room_name: string;
  user_1_name: string;
  user_2_name: string;
  has_pin: boolean;
  savings_target: number;
  created_at: string;
  updated_at: string;
}

export interface RoomSessionRow {
  id: string;
  token_hash: string;
  room_code: string;
  member_role: UserId | null;
  expires_at: string;
  revoked_at: string | null;
  last_seen_at: string;
  created_at: string;
}

export interface TransactionRow {
  id: string;
  room_code: string;
  user_id: UserId;
  type: TransactionType;
  category: string;
  amount: number;
  note: string;
  transaction_date: string;
  idempotency_key?: string | null;
  created_at: string;
}

export interface SavingsGoalRow {
  id: string;
  room_code: string;
  title: string;
  target_amount: number;
  created_at: string;
}

export interface SavingsRow {
  id: string;
  room_code: string;
  goal_id: string | null;
  user_id: UserId;
  amount: number;
  note: string;
  idempotency_key?: string | null;
  created_at: string;
}

export interface RateLimitRow {
  scope_key: string;
  failed_attempts: number;
  first_attempt_at: string;
  locked_until: string | null;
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
}

export interface RoomStatePayload {
  room: RoomPublicConfig;
  memberRole: UserId | null;
  transactions: TransactionRow[];
  goals: SavingsGoalRow[];
  contributions: SavingsRow[];
  summary: RoomSummary;
  storageMode: 'supabase' | 'local';
}
