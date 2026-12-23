import type { DateKey, MonthKey } from "./types";

// 「今日」は端末の設定にかかわらず日本時間で決める。
// 暦日の計算は UTC 固定で行い、タイムゾーンによる1日ずれを防ぐ。
const JST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function parts(d: Date) {
  const p = Object.fromEntries(JST.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export const today = (now = new Date()): DateKey => parts(now).date;
export const nowTime = (now = new Date()): string => parts(now).time;

const ms = (k: DateKey) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const key = (t: number): DateKey => new Date(t).toISOString().slice(0, 10);

export const addDays = (k: DateKey, n: number): DateKey => key(ms(k) + n * 86400000);
export const diffDays = (from: DateKey, to: DateKey): number => Math.round((ms(to) - ms(from)) / 86400000);
export const dow = (k: DateKey): number => new Date(ms(k)).getUTCDay();
export const monthOf = (k: DateKey): MonthKey => k.slice(0, 7);
export const weekStart = (k: DateKey): DateKey => addDays(k, -((dow(k) + 6) % 7)); // 月曜はじまり
export const daysInMonth = (m: MonthKey): number => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const monthEnd = (m: MonthKey): DateKey => `${m}-${String(daysInMonth(m)).padStart(2, "0")}`;
export function addMonths(m: MonthKey, n: number): MonthKey {
  const i = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
export const isDateKey = (s: unknown): s is DateKey =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && key(ms(s)) === s;

export const WD = ["日", "月", "火", "水", "木", "金", "土"];
export const fmt = (k: DateKey | null): string =>
  k ? `${+k.slice(5, 7)}/${+k.slice(8, 10)}(${WD[dow(k)]})` : "未設定";
export const fmtFull = (k: DateKey): string => `${k.slice(0, 4)}年${+k.slice(5, 7)}月${+k.slice(8, 10)}日(${WD[dow(k)]})`;
export const fmtMonth = (m: MonthKey): string => `${m.slice(0, 4)}年${+m.slice(5, 7)}月`;

export const toMin = (t: string): number => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const toTime = (m: number): string =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
