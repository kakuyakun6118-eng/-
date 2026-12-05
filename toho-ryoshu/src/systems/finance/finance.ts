// 財産管理（簡易）。日ごとに収入と支出を計上し、帳簿に残す。
import type { GameState } from '../../core/types';
import { JOB_BY_ID, SLAVE_ALLOWANCE } from '../../data/jobs';
import { ANNUAL_INCOME } from '../newGame';
import { calendar } from '../time/clock';

const INCOME_SHARE: [string, number][] = [['農地税', 0.4], ['商業税', 0.25], ['交易利益', 0.15], ['鉱山収入', 0.15], ['不動産収入', 0.05]];
export const DAILY_MAINTENANCE = 120;
export const FOOD_PER_PERSON = 2;
const DETAIL_DAYS = 120;

export function wageOf(state: GameState, id: string) {
  const c = state.characters[id];
  if (c.legalStatus === '奴隷') return SLAVE_ALLOWANCE;
  return Math.max(...c.jobs.map((j) => JOB_BY_ID[j]?.wage ?? 4));
}

export function dailyBreakdown(state: GameState) {
  const daily = ANNUAL_INCOME / 360;
  const income = INCOME_SHARE.map(([k, r]) => ({ category: k, amount: Math.round(daily * r) }));
  const wages = state.order.reduce((s, id) => s + wageOf(state, id), 0);
  const expense = [
    { category: '邸宅維持費', amount: DAILY_MAINTENANCE },
    { category: '使用人給与・手当', amount: wages },
    { category: '食費', amount: (state.order.length + 1) * FOOD_PER_PERSON },
  ];
  return { income, expense };
}

/** 1日分の収支を計上（日付が変わった時に呼ぶ。day は締める日） */
export function settleDay(state: GameState, day: number) {
  const { income, expense } = dailyBreakdown(state);
  let inSum = 0, outSum = 0;
  for (const i of income) { state.finance.ledger.push({ day, kind: 'income', ...i }); inSum += i.amount; }
  for (const e of expense) { state.finance.ledger.push({ day, kind: 'expense', ...e }); outSum += e.amount; }
  state.finance.gold += inSum - outSum;
  const month = calendar(day).year * 100 + calendar(day).month;
  let m = state.finance.monthly.find((x) => x.month === month);
  if (!m) state.finance.monthly.push((m = { month, income: 0, expense: 0 }));
  m.income += inSum;
  m.expense += outSum;
  // 詳細は直近120日分のみ保持（それ以前は月次集計に残る）
  const cutoff = day - DETAIL_DAYS;
  if (state.finance.ledger.length && state.finance.ledger[0].day < cutoff) state.finance.ledger = state.finance.ledger.filter((l) => l.day >= cutoff);
}

/** 臨時の支出（買い物・宴会など）。残高不足なら例外 */
export function spend(state: GameState, category: string, amount: number, note?: string) {
  if (amount <= 0) throw new Error('金額が不正です');
  if (state.finance.gold < amount) throw new Error('金貨が足りません');
  state.finance.gold -= amount;
  state.finance.ledger.push({ day: state.clock.day, kind: 'expense', category, amount, note });
}
