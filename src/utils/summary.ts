import {
  PersonalSavingEntry,
  RoomSummary,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  UserBalanceSummary,
  UserId,
} from '../types';
import { getMonthYearKey } from './format';

function calcUserBalance(
  uid: UserId,
  txList: Transaction[],
  contribList: SavingsContribution[],
  personalList: PersonalSavingEntry[]
): UserBalanceSummary {
  let income = 0;
  let expense = 0;
  for (const t of txList) {
    if (t.user_id !== uid) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }

  let saved = 0;
  for (const c of contribList) {
    if (c.user_id === uid) saved += c.amount;
  }
  for (const p of personalList) {
    if (p.user_id !== uid) continue;
    saved += p.entry_type === 'withdraw' ? -p.amount : p.amount;
  }

  return {
    income,
    expense,
    saved,
    balance: income - expense - saved,
  };
}

export function computeRoomSummary(
  transactions: Transaction[],
  goals: SavingsGoal[],
  contributions: SavingsContribution[],
  now: Date = new Date(),
  personalEntries: PersonalSavingEntry[] = []
): RoomSummary {
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const monthlyTx = transactions.filter((t) => {
    const key = getMonthYearKey(t.transaction_date);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const monthlyContribs = contributions.filter((c) => {
    const key = getMonthYearKey(c.created_at);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const monthlyPersonalEntries = personalEntries.filter((p) => {
    const key = getMonthYearKey(p.created_at);
    return key?.month === currentMonth && key?.year === currentYear;
  });

  const goalTotals: Record<string, number> = {};
  let totalSharedSavings = 0;
  for (const c of contributions) {
    totalSharedSavings += c.amount;
    if (c.goal_id) {
      goalTotals[c.goal_id] = (goalTotals[c.goal_id] ?? 0) + c.amount;
    }
  }

  const totalSavingsTarget = goals.reduce((acc, g) => acc + g.target_amount, 0);

  let personalUser1 = 0;
  let personalUser2 = 0;
  for (const entry of personalEntries) {
    const delta = entry.entry_type === 'withdraw' ? -entry.amount : entry.amount;
    if (entry.user_id === 'user_1') personalUser1 += delta;
    else if (entry.user_id === 'user_2') personalUser2 += delta;
  }

  return {
    current_month: currentMonth,
    current_year: currentYear,
    total_shared_savings: totalSharedSavings,
    total_savings_target: totalSavingsTarget,
    monthly: {
      user_1: calcUserBalance('user_1', monthlyTx, monthlyContribs, monthlyPersonalEntries),
      user_2: calcUserBalance('user_2', monthlyTx, monthlyContribs, monthlyPersonalEntries),
    },
    all_time: {
      user_1: calcUserBalance('user_1', transactions, contributions, personalEntries),
      user_2: calcUserBalance('user_2', transactions, contributions, personalEntries),
    },
    goal_totals: goalTotals,
    personal_savings: {
      user_1: Math.max(0, personalUser1),
      user_2: Math.max(0, personalUser2),
    },
  };
}
