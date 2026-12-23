import { nextRepeat } from "./calendar";
import { addDays, diffDays, monthEnd, monthOf, weekStart } from "./date";
import type { AppState, AssetItem, Cert, DateKey, Goal, MonthKey, Todo, Workout } from "./types";

export function newId(): string {
  // randomUUID は http(LAN確認など)では使えないため代替を用意する。
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
export const yen = (n: number | null | undefined): string => (n === null || n === undefined ? "未入力" : `${n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("ja-JP")}円`);
export const signedYen = (n: number | null): string => (n === null ? "不明" : `${n > 0 ? "＋" : ""}${yen(n)}`);
export const pct = (n: number): string => `${Math.floor(n * 100 + 1e-9)}%`;

// ---------- 資産 ----------
/** 重複残高を除いた、合計に使う額 */
export function effectiveValue(s: AppState, a: AssetItem): number {
  if (a.overlap?.state !== "included") return a.value;
  const other = s.assets.find((x) => x.id === a.overlap!.itemId && x.id !== a.id);
  return Math.max(0, a.value - (other?.value ?? 0));
}
export interface AssetSummary {
  entered: boolean;
  total: number;
  /** 重複が未確認のとき、重複していた場合の合計。確認済みなら total と同じ */
  minTotal: number;
  provisional: boolean;
  pnl: number;
  pnlUnknown: number;
}
export function assetSummary(s: AppState): AssetSummary {
  const total = s.assets.reduce((n, a) => n + effectiveValue(s, a), 0);
  const ifIncluded: AppState = {
    ...s,
    assets: s.assets.map((a) => (a.overlap?.state === "unknown" ? { ...a, overlap: { ...a.overlap, state: "included" } } : a)),
  };
  const provisional = s.assets.some((a) => a.overlap?.state === "unknown");
  return {
    entered: s.assets.length > 0,
    total,
    minTotal: ifIncluded.assets.reduce((n, a) => n + effectiveValue(ifIncluded, a), 0),
    provisional,
    // 評価損益は表示専用。評価額にはすでに反映済みなので合計からは引かない。
    pnl: s.assets.reduce((n, a) => n + (a.pnl ?? 0), 0),
    pnlUnknown: s.assets.filter((a) => a.pnl === null && a.cls !== "cash" && a.cls !== "sweep").length,
  };
}
/** 保有銘柄の合計と資産区分の評価額の差。総資産には足さない。 */
export function holdingGap(s: AppState, assetId: string) {
  const list = s.holdings.filter((h) => h.assetId === assetId);
  const asset = s.assets.find((a) => a.id === assetId);
  if (!list.length || !asset) return null;
  const sum = list.reduce((n, h) => n + (h.value ?? 0), 0);
  return { sum, cost: list.reduce((n, h) => n + (h.costTotal ?? 0), 0), gap: asset.value - sum, missing: list.filter((h) => h.value === null).length };
}
/** 今の評価額を今月の記録として残す(同じ月は上書き) */
export function takeSnapshot(d: AppState, date: DateKey) {
  const a = assetSummary(d);
  const month = monthOf(date);
  d.snapshots = [...d.snapshots.filter((x) => x.month !== month), { month, date, total: a.total, provisional: a.provisional }]
    .sort((x, y) => x.month.localeCompare(y.month));
}

// ---------- 学習 ----------
export const studyMinutes = (s: AppState, certId: string, since?: DateKey) =>
  s.studyLogs.filter((l) => l.certId === certId && (!since || l.date >= since)).reduce((n, l) => n + l.minutes, 0);
export const hours = (min: number) => (min < 60 ? `${min}分` : `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ""}`);
export const materialProgress = (c: Cert): number | null =>
  c.materials.length ? c.materials.reduce((n, m) => n + m.progress, 0) / c.materials.length / 100 : null;
export function accuracy(c: Cert, kind: "past" | "mock"): number | null {
  const l = c.scores.filter((x) => x.kind === kind && x.total > 0);
  const total = l.reduce((n, x) => n + x.total, 0);
  return total ? l.reduce((n, x) => n + x.correct, 0) / total : null;
}

// ---------- 筋トレ ----------
export const workoutsIn = (s: AppState, from: DateKey, to: DateKey) => s.workouts.filter((w) => w.date >= from && w.date <= to).length;
export const weekWorkouts = (s: AppState, d: DateKey) => workoutsIn(s, weekStart(d), addDays(weekStart(d), 6));
export function bestSet(s: AppState, exercise: string) {
  let best: { weight: number; reps: number; date: DateKey } | null = null;
  for (const w of s.workouts) for (const r of w.rows)
    if (r.exercise === exercise && r.reps > 0 && (!best || r.weight > best.weight || (r.weight === best.weight && r.reps > best.reps)))
      best = { weight: r.weight, reps: r.reps, date: w.date };
  return best;
}
export function liftSeries(s: AppState, exercise: string) {
  const by = new Map<DateKey, number>();
  for (const w of s.workouts) for (const r of w.rows)
    if (r.exercise === exercise && r.reps > 0) by.set(w.date, Math.max(by.get(w.date) ?? 0, r.weight));
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
}
export type LiftState = "achieved" | "not_yet" | "unset" | "none";
export function liftState(s: AppState, l: { exercise: string; weight: number; reps: number | null }): LiftState {
  if (l.reps === null) return "unset";
  const rows = s.workouts.flatMap((w: Workout) => w.rows).filter((r) => r.exercise === l.exercise);
  if (!rows.length) return "none";
  return rows.some((r) => r.weight >= l.weight && r.reps >= l.reps!) ? "achieved" : "not_yet";
}
/** 対象年の、すでに終わった週のうち目標回数を満たした週。年をまたぐ週は除く。 */
export function habitWeeks(s: AppState, now: DateKey) {
  let w = weekStart(`${s.year}-01-01`);
  if (w < `${s.year}-01-01`) w = addDays(w, 7);
  let hit = 0;
  let total = 0;
  for (; addDays(w, 6) < now && w.startsWith(String(s.year)); w = addDays(w, 7)) {
    total++;
    if (workoutsIn(s, w, addDays(w, 6)) >= s.training.weeklyTarget) hit++;
  }
  return { hit, total };
}

// ---------- 物件 ----------
export function propertyCash(s: AppState) {
  const p = s.property;
  const costs = p.monthlyCosts.reduce((n, c) => n + c.amount, 0);
  return {
    costs,
    costsEntered: p.monthlyCosts.length > 0,
    cashflow: p.contractRent === null ? null : p.contractRent - costs,
    spent: p.costs.reduce((n, c) => n + c.amount, 0),
  };
}

// ---------- 成果の判定 ----------
// ToDoの完了率とは独立。実績が入っていないものは「未確認」にする。
export interface Outcome { state: "achieved" | "not_yet" | "unconfirmed"; text: string; ratio: number | null }

export function outcome(s: AppState, g: Goal, now: DateKey): Outcome {
  switch (g.module) {
    case "assets": {
      const a = assetSummary(s);
      if (!a.entered) return { state: "unconfirmed", text: "資産額が未入力", ratio: null };
      if (!g.targetAmount) return { state: "unconfirmed", text: "目標額が未設定", ratio: null };
      const ratio = Math.min(1, a.total / g.targetAmount);
      if (a.minTotal >= g.targetAmount) return { state: "achieved", text: `総資産 ${yen(a.total)}`, ratio: 1 };
      if (a.total >= g.targetAmount) return { state: "unconfirmed", text: "重複残高の確認が必要", ratio };
      return { state: "not_yet", text: `あと ${yen(g.targetAmount - a.total)}${a.provisional ? "(暫定)" : ""}`, ratio };
    }
    case "study": {
      const c = s.certs.find((x) => x.id === g.certId);
      if (c?.result === "pass") return { state: "achieved", text: "合格を確認済み", ratio: 1 };
      if (c?.result === "fail") return { state: "not_yet", text: "不合格 — 再挑戦の計画を", ratio: null };
      return { state: "unconfirmed", text: "合否は未確認", ratio: null };
    }
    case "training": {
      const lifts = s.training.lifts.map((l) => liftState(s, l));
      const ok = lifts.filter((x) => x === "achieved").length;
      const need = lifts.length + 1;
      const ratio = (ok + (s.training.habitConfirmed ? 1 : 0)) / need;
      if (lifts.length && ok === lifts.length && s.training.habitConfirmed) return { state: "achieved", text: "重量・継続とも達成", ratio: 1 };
      if (lifts.includes("unset")) return { state: "unconfirmed", text: "達成とする回数が未設定", ratio };
      if (lifts.includes("none")) return { state: "unconfirmed", text: "記録が未入力", ratio };
      if (ok === lifts.length) return { state: "not_yet", text: "重量は達成 — 継続の年間確認が残り", ratio };
      return { state: "not_yet", text: `重量目標 ${ok}/${lifts.length} 達成`, ratio };
    }
    case "property": {
      const p = s.property;
      if (p.contractRent === null || !p.rentStart) return { state: "unconfirmed", text: "契約家賃・賃貸開始日が未入力", ratio: null };
      if (p.rentStart > now) return { state: "not_yet", text: `${p.rentStart} 賃貸開始予定`, ratio: null };
      if (p.targetRent !== null && p.contractRent < p.targetRent)
        return { state: "not_yet", text: `賃貸開始済み・家賃は目標まで ${yen(p.targetRent - p.contractRent)}`, ratio: p.contractRent / p.targetRent };
      return { state: "achieved", text: `月額 ${yen(p.contractRent)} で賃貸中`, ratio: 1 };
    }
    default:
      return g.confirmed
        ? { state: "achieved", text: `${g.confirmed.date} に本人確認`, ratio: 1 }
        : { state: "unconfirmed", text: "成果は未確認", ratio: null };
  }
}
/** この種類の目標は本人の確認で達成にする */
export const isManual = (g: Goal) => g.module === "none";

export const goalTodos = (s: AppState, goalId: string) => s.todos.filter((t) => t.goalId === goalId);

/** 行動の進捗。繰り返しToDoは終わりがないため除く。 */
export function actionProgress(s: AppState, g: Goal) {
  const list = goalTodos(s, g.id).filter((t) => !t.repeat);
  const done = list.filter((t) => t.done).length;
  const auto = list.length ? done / list.length : null;
  return { done, total: list.length, ratio: g.manualProgress !== null ? g.manualProgress / 100 : auto, manual: g.manualProgress !== null };
}

export function nextAction(s: AppState, goalId: string): Todo | null {
  const g = s.goals.find((x) => x.id === goalId);
  const stage = new Map(g?.stages.map((x, i) => [x.id, i]));
  const order = new Map(s.todos.map((t, i) => [t.id, i]));
  return goalTodos(s, goalId).filter((t) => !t.done).sort((a, b) =>
    (a.plan?.date ?? "9999").localeCompare(b.plan?.date ?? "9999") ||
    (stage.get(a.stageId ?? "") ?? 99) - (stage.get(b.stageId ?? "") ?? 99) ||
    // 同じ中間目標の中は、登録した手順の順に進める。
    (a.stageId ? 0 : (a.due ?? "9999").localeCompare(b.due ?? "9999")) || order.get(a.id)! - order.get(b.id)!)[0] ?? null;
}

export function goalCounts(s: AppState, kind: Goal["kind"], now: DateKey) {
  const list = s.goals.filter((g) => g.kind === kind);
  const done = list.filter((g) => outcome(s, g, now).state === "achieved").length;
  return { done, total: list.length, ratio: list.length ? done / list.length : null };
}

/** 最後に前進した日 */
export function lastActivity(s: AppState, g: Goal): DateKey {
  const dates = [g.touchedAt, g.start, ...goalTodos(s, g.id).map((t) => t.doneAt ?? "")];
  if (g.module === "study") dates.push(...s.studyLogs.filter((l) => l.certId === g.certId).map((l) => l.date));
  if (g.module === "training") dates.push(...s.workouts.map((w) => w.date));
  if (g.module === "assets") dates.push(...s.snapshots.map((x) => x.date));
  return dates.reduce((a, b) => (a > b ? a : b));
}
export interface Warning { goalId: string; kind: "late" | "stale" | "noaction"; text: string }
export function goalWarnings(s: AppState, now: DateKey): Warning[] {
  const out: Warning[] = [];
  for (const g of s.goals) {
    if (g.gentle || outcome(s, g, now).state === "achieved") continue;
    if (g.deadline && g.deadline < now) out.push({ goalId: g.id, kind: "late", text: `期限を${diffDays(g.deadline, now)}日超過` });
    if (!goalTodos(s, g.id).some((t) => !t.done)) out.push({ goalId: g.id, kind: "noaction", text: "次の行動が未設定" });
    const idle = diffDays(lastActivity(s, g), now);
    if (g.start <= now && idle >= s.settings.staleDays) out.push({ goalId: g.id, kind: "stale", text: `${idle}日間 進んでいません` });
  }
  return out;
}

// ---------- ToDo ----------
const isGentle = (s: AppState, t: Todo) => !!s.goals.find((g) => g.id === t.goalId)?.gentle;
export const todoDate = (t: Todo): DateKey | null => t.plan?.date ?? t.due;
export const isOverdue = (s: AppState, t: Todo, now: DateKey) => !t.done && !!t.due && t.due < now && !isGentle(s, t);
/** 予定日を過ぎても終わっていない(期限前も含む) */
export const isLeftover = (t: Todo, now: DateKey) => !t.done && ((!!t.plan && t.plan.date < now) || (!!t.due && t.due < now));

export function todayTodos(s: AppState, now: DateKey): Todo[] {
  const top = s.days[now]?.top ?? [];
  const rank = { high: 0, mid: 1, low: 2 };
  return s.todos
    .filter((t) => (t.done ? t.doneAt === now : t.plan?.date === now || t.due === now || top.includes(t.id)))
    .sort((a, b) => +a.done - +b.done || (a.plan?.start ?? "99").localeCompare(b.plan?.start ?? "99") || rank[a.priority] - rank[b.priority]);
}
/** 今日の達成率。本人だけで決められない目標のToDoは数えない。 */
export function dayRate(s: AppState, d: DateKey) {
  const list = todayTodos(s, d).filter((t) => !isGentle(s, t));
  return { done: list.filter((t) => t.done).length, total: list.length };
}
export function rangeRate(s: AppState, from: DateKey, to: DateKey) {
  const list = s.todos.filter((t) => !isGentle(s, t)).filter((t) => {
    const d = t.done ? t.doneAt : todoDate(t);
    return !!d && d >= from && d <= to;
  });
  return { done: list.filter((t) => t.done).length, total: list.length };
}

/** 完了/取り消し。d は書き換え可能な下書き。 */
export function toggleTodo(d: AppState, id: string, now: DateKey) {
  const t = d.todos.find((x) => x.id === id);
  if (!t) return;
  if (t.done) {
    t.done = false;
    t.doneAt = null;
    // 完了時に作った次回分は、まだ手つかずなら一緒に取り消す。
    const next = d.todos.find((x) => x.id === t.spawnedId);
    if (next && !next.done && !next.postpones.length) d.todos = d.todos.filter((x) => x !== next);
    t.spawnedId = null;
    return;
  }
  t.done = true;
  t.doneAt = now;
  if (!t.repeat) return;
  const base = t.due ?? t.plan?.date ?? now;
  const next = nextRepeat(t.repeat, base, base >= now ? base : addDays(now, -1));
  if (!next) return;
  const id2 = newId();
  t.spawnedId = id2;
  d.todos.push({
    ...structuredClone(t), id: id2, done: false, doneAt: null, spawnedId: null, createdAt: now, postpones: [],
    due: t.due ? next : null,
    plan: t.plan ? { date: t.due ? addDays(next, diffDays(t.due, t.plan.date)) : next, start: t.plan.start } : null,
  });
}

/** 実行日を動かす。過去または当日から先へ送る場合だけ延期として履歴に残す。 */
export function moveTodo(d: AppState, id: string, to: { date: DateKey; start: string | null } | null, now: DateKey, reason = "") {
  const t = d.todos.find((x) => x.id === id);
  if (!t) return;
  const from = todoDate(t);
  if (from && from <= now && (to === null || to.date > from)) t.postpones.push({ at: now, from, to: to?.date ?? null, reason });
  t.plan = to;
}

export function deleteGoal(d: AppState, id: string) {
  const g = d.goals.find((x) => x.id === id);
  d.goals = d.goals.filter((x) => x.id !== id);
  for (const t of d.todos) if (t.goalId === id) { t.goalId = null; t.stageId = null; }
  for (const e of d.events) if (e.goalId === id) e.goalId = null;
  for (const r of d.roadmap) if (r.goalId === id) r.goalId = null;
  for (const r of d.rewards) r.goalIds = r.goalIds.filter((x) => x !== id);
  for (const k of Object.keys(d.focus)) d.focus[k] = d.focus[k].filter((x) => x !== id);
  return g;
}

export function deleteTodo(d: AppState, id: string) {
  d.todos = d.todos.filter((t) => t.id !== id);
  for (const r of Object.values(d.days)) r.top = r.top.filter((x) => x !== id);
}

export const dayRecord = (d: AppState, k: DateKey) => (d.days[k] ??= { top: [], note: "", closed: false, reasons: {} });

/** その月の重点。本人が選んでいれば目標、なければロードマップの項目。 */
export function monthFocus(s: AppState, m: MonthKey) {
  const picked = (s.focus[m] ?? []).map((id) => s.goals.find((g) => g.id === id)).filter((g): g is Goal => !!g);
  if (picked.length) return picked.map((g) => ({ id: g.id, title: g.title, goalId: g.id as string | null, done: false }));
  if (m.slice(0, 4) !== String(s.year)) return [];
  const n = +m.slice(5, 7);
  // 通年の項目は毎月同じになるので、その月ならではの項目を優先する。
  return s.roadmap.filter((r) => r.from <= n && n <= r.to && !(r.from === 1 && r.to === 12));
}

export const yearEnd = (s: AppState) => monthEnd(`${s.year}-12`);
