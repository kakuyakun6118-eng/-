import { emptyState } from "../src/lib/defaults";
import type { AppState, Goal, Todo } from "../src/lib/types";

// すべて架空のデータ。実際の目標や金額は入れないこと。
export const mkGoal = (p: Partial<Goal>): Goal => ({
  id: "g", kind: "must", title: "目標", description: "", criteria: "", start: "2027-01-01", deadline: "2027-12-31", provisional: false, category: "other",
  module: "none", targetAmount: null, certId: null, gentle: false, stages: [], fields: [], refs: [], memo: "", manualProgress: null, confirmed: null, touchedAt: "2027-01-01", achievements: [], ...p,
});
export const mkTodo = (p: Partial<Todo>): Todo => ({
  id: "t", title: "タスク", goalId: null, stageId: null, detail: "", priority: "mid", due: null, minutes: 30, plan: null, repeat: null, memo: "",
  done: false, doneAt: null, createdAt: "2027-01-01", postpones: [], ...p,
});
export function sample(): AppState {
  const s = emptyState();
  s.theme = "挑戦";
  s.goals = [
    mkGoal({ id: "g-home", title: "貸家をはじめる", category: "estate", module: "property", stages: [{ id: "s1", title: "準備" }, { id: "s2", title: "募集" }] }),
    mkGoal({ id: "g-exam", title: "見本検定に合格", category: "study", module: "study", certId: "c1" }),
    mkGoal({ id: "g-gym", title: "体を鍛える", category: "training", module: "training" }),
    mkGoal({ id: "g-money", title: "資産100万円", category: "money", module: "assets", targetAmount: 1000000 }),
    mkGoal({ id: "g-free", title: "本を書く", kind: "stretch" }),
    mkGoal({ id: "g-wish", title: "家族の願い", gentle: true, deadline: "2027-01-05" }),
  ];
  s.todos = [
    mkTodo({ id: "t1", title: "鍵を受け取る", goalId: "g-home", stageId: "s1", priority: "high", due: "2027-01-12" }),
    mkTodo({ id: "t2", title: "募集を出す", goalId: "g-home", stageId: "s2" }),
    mkTodo({ id: "t3", title: "参考書を買う", goalId: "g-exam", due: "2027-01-08", plan: { date: "2027-01-08", start: null } }),
    mkTodo({ id: "t4", title: "月末の確認", goalId: "g-money", due: "2027-01-31", plan: { date: "2027-01-31", start: null }, repeat: { unit: "month", every: 1, monthDay: 0 } }),
    mkTodo({ id: "t5", title: "話し合い", goalId: "g-wish", due: "2027-01-05" }),
  ];
  s.events = [
    { id: "e1", title: "ジム", date: "2027-01-01", start: "10:00", end: "11:00", category: "training", goalId: "g-gym", memo: "", repeat: { unit: "week", every: 1, days: [] }, skip: [], needsSetup: true, timesPerWeek: 1 },
    { id: "e2", title: "定例会", date: "2027-01-11", start: "19:00", end: "20:00", category: "other", goalId: null, memo: "", repeat: null, skip: [] },
  ];
  s.certs = [{ id: "c1", name: "見本検定", method: "独学", startDate: null, examDate: null, applyDeadline: null, targetMonth: "2027-02", targetDate: null, targetHours: 50, weak: "", result: null, resultDate: null, materials: [], scores: [], memo: "" }];
  s.training = { weeklyTarget: 2, lifts: [{ exercise: "種目A", weight: 70, reps: null }, { exercise: "種目B", weight: 70, reps: null }], templates: [{ id: "tp", name: "見本メニュー", kind: "個人", rows: [{ exercise: "種目A", weight: 40, reps: 10, sets: 3 }, { exercise: "種目B", weight: 40, reps: 10, sets: 3 }] }], plans: [], habitConfirmed: false };
  s.assets = [
    { id: "a1", name: "株式", cls: "jp", value: 500000, pnl: -100000, asOf: null, note: "" },
    { id: "a2", name: "預り金", cls: "sweep", value: 50000, pnl: null, asOf: null, note: "" },
    { id: "a3", name: "現金", cls: "cash", value: 300000, pnl: null, asOf: null, note: "", overlap: { itemId: "a2", state: "unknown" } },
    { id: "a4", name: "持株", cls: "employer", value: 100000, pnl: null, asOf: null, note: "" },
  ];
  s.holdings = [{ id: "h1", assetId: "a1", name: "見本工業", code: "0000", qty: 100, cost: 6000, price: 4900, value: 490000, costTotal: 600000, account: "未確認", asOf: null, note: "" }];
  s.rewards = [{ id: "r1", title: "小旅行", budget: null, timing: "", goalIds: ["g-exam"], condition: "", status: "wish", medical: false, memo: "" }];
  s.roadmap = [{ id: "m1", title: "1月の計画", from: 1, to: 1, goalId: "g-home", provisional: true, done: false }, { id: "m2", title: "通年の計画", from: 1, to: 12, goalId: null, provisional: true, done: false }];
  s.property.targetRent = 80000;
  return s;
}
