import { addDays, daysInMonth, diffDays, dow, monthOf, toMin, toTime, weekStart } from "./date";
import type { AppState, CalEvent, DateKey, EventCategory, Repeat, Todo } from "./types";

export function repeatHits(r: Repeat, from: DateKey, d: DateKey): boolean {
  if (d < from || (r.until && d > r.until)) return false;
  const every = Math.max(1, Math.floor(r.every) || 1);
  if (r.unit === "day") return diffDays(from, d) % every === 0;
  if (r.unit === "week")
    return (r.days ?? []).includes(dow(d)) && (diffDays(weekStart(from), weekStart(d)) / 7) % every === 0;
  const months = (+d.slice(0, 4) - +from.slice(0, 4)) * 12 + +d.slice(5, 7) - +from.slice(5, 7);
  if (months % every !== 0) return false;
  const last = daysInMonth(monthOf(d));
  const want = r.monthDay ?? +from.slice(8, 10);
  // 31日指定は短い月では月末に寄せ、抜けを作らない。
  return +d.slice(8, 10) === (want === 0 ? last : Math.min(want, last));
}

/** d より後の最初の該当日 */
export function nextRepeat(r: Repeat, from: DateKey, after: DateKey): DateKey | null {
  for (let i = 1, d = addDays(after, 1); i <= 366 * 6; i++, d = addDays(d, 1)) {
    if (r.until && d > r.until) return null;
    if (repeatHits(r, from, d)) return d;
  }
  return null;
}

export function repeatLabel(r: Repeat | null): string {
  if (!r) return "なし";
  const n = r.every > 1 ? r.every : 0;
  if (r.unit === "day") return n ? `${n}日ごと` : "毎日";
  if (r.unit === "week") {
    const days = [...(r.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => "日月火水木金土"[d]).join("・");
    return (n ? `${n}週ごと ` : "毎週 ") + (days || "曜日未設定");
  }
  return (n ? `${n}か月ごと ` : "毎月 ") + (r.monthDay === 0 ? "末日" : r.monthDay ? `${r.monthDay}日` : "同じ日");
}

export interface Slot {
  key: string;
  type: "event" | "todo";
  id: string;
  title: string;
  /** 元の予定の日(日またぎの後半は前日) */
  date: DateKey;
  start: number | null;
  end: number | null;
  category: EventCategory;
  done: boolean;
  repeating: boolean;
  /** 繰り返しToDoの、まだ作られていない先の回 */
  future?: boolean;
}

export const eventOn = (e: CalEvent, d: DateKey): boolean =>
  !e.needsSetup && !e.skip.includes(d) && (e.repeat ? repeatHits(e.repeat, e.date, d) : e.date === d);

export const todoCategory = (s: AppState, t: Todo): EventCategory =>
  s.goals.find((g) => g.id === t.goalId)?.category ?? "other";

export function slotsOn(s: AppState, d: DateKey): Slot[] {
  const out: Slot[] = [];
  const prev = addDays(d, -1);
  for (const e of s.events) {
    const base = { type: "event" as const, id: e.id, title: e.title, category: e.category, done: false, repeating: !!e.repeat };
    const st = e.start ? toMin(e.start) : null;
    const en = e.end ? toMin(e.end) : st === null ? null : Math.min(st + 60, 1440);
    const wraps = st !== null && en !== null && en <= st;
    if (eventOn(e, d)) out.push({ ...base, key: `${e.id}@${d}`, date: d, start: st, end: wraps ? 1440 : en });
    if (wraps && en! > 0 && eventOn(e, prev)) out.push({ ...base, key: `${e.id}@${prev}+`, date: prev, start: 0, end: en });
  }
  for (const t of s.todos) {
    if (!t.plan) continue;
    const future = !t.done && !!t.repeat && d > t.plan.date && repeatHits(t.repeat, t.due ?? t.plan.date, d);
    if (t.plan.date !== d && !future) continue;
    const st = t.plan.start ? toMin(t.plan.start) : null;
    out.push({
      key: `${t.id}@${d}`, type: "todo", id: t.id, title: t.title, date: d, start: st,
      end: st === null ? null : Math.min(st + (t.minutes ?? 30), 1440),
      category: todoCategory(s, t), done: t.done, repeating: !!t.repeat, future,
    });
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || (a.end ?? 0) - (b.end ?? 0));
}

const hit = (a: Slot, st: number, en: number) => a.start !== null && a.end !== null && a.start < en && st < a.end;

/** 指定した時間帯と重なる予定。日をまたぐ場合は翌日分も見る。完了済みToDoは対象外。 */
export function conflicts(s: AppState, d: DateKey, start: string, end: string, ignoreId?: string): Slot[] {
  const st = toMin(start);
  const en = toMin(end);
  const pick = (day: DateKey, a: number, b: number) =>
    slotsOn(s, day).filter((x) => x.id !== ignoreId && !x.done && hit(x, a, b));
  return en > st ? pick(d, st, en) : [...pick(d, st, 1440), ...pick(addDays(d, 1), 0, en)];
}

/** 繰り返し予定の重複チェック。直近 days 日ぶんを調べ、重なる予定名をまとめる。 */
export function eventConflicts(s: AppState, e: CalEvent, days = 35): { date: DateKey; title: string }[] {
  if (!e.start || !e.end) return [];
  const found = new Map<string, { date: DateKey; title: string }>();
  for (let i = 0; i < (e.repeat ? days : 1); i++) {
    const d = addDays(e.date, i);
    if (!eventOn({ ...e, needsSetup: false }, d)) continue;
    for (const c of conflicts(s, d, e.start, e.end, e.id)) if (!found.has(c.id)) found.set(c.id, { date: d, title: c.title });
  }
  return [...found.values()];
}

/** 配置してよい時間帯から予定を引いた空き。予定の前後に15分の余白を取る。 */
export function freeSlots(s: AppState, d: DateKey, notBefore = 0): { start: number; end: number }[] {
  const weekend = dow(d) === 0 || dow(d) === 6;
  const from = Math.max(toMin(weekend ? s.settings.weekendFrom : s.settings.weekdayFrom), notBefore);
  const to = toMin(weekend ? s.settings.weekendTo : s.settings.weekdayTo);
  const out: { start: number; end: number }[] = [];
  let cur = Math.ceil(from / 15) * 15;
  for (const x of slotsOn(s, d).filter((y) => y.start !== null && !y.done)) {
    const a = x.start! - 15;
    if (a > cur) out.push({ start: cur, end: Math.min(a, to) });
    cur = Math.max(cur, Math.ceil((x.end! + 15) / 15) * 15);
  }
  if (cur < to) out.push({ start: cur, end: to });
  return out.filter((x) => x.end - x.start >= 15);
}

export const plannedMinutes = (s: AppState, d: DateKey): number =>
  s.todos.filter((t) => t.plan?.date === d).reduce((n, t) => n + (t.minutes ?? 30), 0);

export interface Proposal { todoId: string; title: string; date: DateKey; start: string; end: string }

/** 未配置ToDoの配置「案」を返すだけで、状態は変えない。確定は本人の操作で行う。 */
export function propose(s: AppState, now: DateKey, nowMin: number, days = 7, max = 10): Proposal[] {
  const rank = { high: 0, mid: 1, low: 2 };
  const order = new Map(s.todos.map((t, i) => [t.id, i]));
  const horizon = addDays(now, days - 1);
  const queue = s.todos
    .filter((t) => !t.done && (!t.plan || t.plan.date < now))
    .filter((t) => (s.goals.find((g) => g.id === t.goalId)?.start ?? "") <= horizon)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || rank[a.priority] - rank[b.priority] || order.get(a.id)! - order.get(b.id)!);
  let draft: AppState = s;
  const out: Proposal[] = [];
  for (const t of queue) {
    if (out.length >= max) break;
    const need = t.minutes ?? 30;
    for (let i = 0; i < days; i++) {
      const d = addDays(now, i);
      if (t.due && d > t.due && t.due >= now) break;
      if (plannedMinutes(draft, d) + need > s.settings.dailyLimit) continue;
      const slot = freeSlots(draft, d, i === 0 ? nowMin + 15 : 0).find((f) => f.end - f.start >= need);
      if (!slot) continue;
      const start = toTime(slot.start);
      out.push({ todoId: t.id, title: t.title, date: d, start, end: toTime(slot.start + need) });
      draft = { ...draft, todos: draft.todos.map((x) => (x.id === t.id ? { ...x, plan: { date: d, start } } : x)) };
      break;
    }
  }
  return out;
}
