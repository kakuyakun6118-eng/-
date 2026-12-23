import { emptyState } from "./defaults";
import { isDateKey } from "./date";
import { assetSummary, effectiveValue } from "./logic";
import type { AppState } from "./types";

export const APP_ID = "life-command-2027";
export type Photos = Record<string, string>; // id → data URL
export interface Backup { app: typeof APP_ID; schema: 1; exportedAt: string; state: AppState; photos: Photos }

export class BackupError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * 既定値の形に合わせて検査する。型が違えば読み込み自体を止める
 * (壊れたデータで今のデータを上書きしないため)。足りない項目は既定値で補う。
 */
export function parseState(raw: unknown): AppState {
  if (!isObj(raw)) throw new BackupError("データの形式が違います。");
  if (raw.schema !== 1) throw new BackupError("このアプリでは読めない版のデータです。アプリを更新してください。");
  const base = emptyState() as unknown as Obj;
  const out: Obj = { ...base };
  for (const [k, def] of Object.entries(base)) {
    const v = raw[k];
    if (v === undefined) continue;
    const ok = Array.isArray(def) ? Array.isArray(v) : isObj(def) ? isObj(v) : typeof v === typeof def;
    if (!ok) throw new BackupError(`「${k}」の形式が壊れています。`);
    out[k] = isObj(def) ? { ...def, ...(v as Obj) } : v;
  }
  const s = out as unknown as AppState;
  for (const k of ["goals", "todos", "events", "rewards", "roadmap", "certs", "studyLogs", "workouts", "assets", "holdings", "archives"] as const) {
    const ids = new Set<string>();
    for (const item of s[k] as unknown[]) {
      if (!isObj(item) || typeof item.id !== "string" || !item.id) throw new BackupError(`「${k}」に壊れた項目があります。`);
      if (ids.has(item.id)) throw new BackupError(`「${k}」に重複した項目があります。`);
      ids.add(item.id);
    }
  }
  const text = (o: object, ks: string[], w: string) => {
    for (const k of ks) if (typeof (o as Obj)[k] !== "string") throw new BackupError(`「${w}」の ${k} が不正です。`);
  };
  const list = (o: object, ks: string[], w: string) => {
    for (const k of ks) if (!Array.isArray((o as Obj)[k])) throw new BackupError(`「${w}」の ${k} が不正です。`);
  };
  const date = (v: unknown, w: string) => {
    if (v !== null && !isDateKey(v)) throw new BackupError(`「${w}」に不正な日付があります。`);
  };
  for (const g of s.goals) { text(g, ["title", "start", "touchedAt", "module"], "目標"); list(g, ["stages", "fields", "refs", "achievements"], "目標"); date(g.deadline, "目標"); }
  for (const t of s.todos) { text(t, ["title", "createdAt"], "ToDo"); list(t, ["postpones"], "ToDo"); date(t.due, "ToDo"); if (t.plan) date(t.plan.date, "ToDo"); }
  for (const e of s.events) { text(e, ["title"], "予定"); list(e, ["skip"], "予定"); date(e.date, "予定"); }
  for (const c of s.certs) { text(c, ["name"], "資格"); list(c, ["materials", "scores"], "資格"); }
  for (const w of s.workouts) { list(w, ["rows"], "筋トレ"); date(w.date, "筋トレ"); }
  for (const r of s.rewards) { text(r, ["title"], "ご褒美"); list(r, ["goalIds"], "ご褒美"); }
  for (const a of s.assets) if (!Number.isFinite(a.value)) throw new BackupError("「資産」に数値でない評価額があります。");
  list(s.training, ["lifts", "templates", "plans"], "筋トレ");
  list(s.property, ["estimates", "costs", "monthlyCosts", "photos"], "物件");
  return s;
}

export function parseBackup(textIn: string): { state: AppState; photos: Photos } {
  let j: unknown;
  try { j = JSON.parse(textIn); } catch { throw new BackupError("JSONとして読めませんでした。ファイルが壊れている可能性があります。"); }
  if (!isObj(j) || j.app !== APP_ID)
    throw new BackupError("LIFE COMMAND 2027 のデータではありません。旧アプリのデータは設定の「旧データの保管」から入れてください。");
  const photos: Photos = {};
  if (isObj(j.photos)) for (const [k, v] of Object.entries(j.photos))
    if (typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(v)) photos[k] = v;
  return { state: parseState(j.state), photos };
}

export const makeBackup = (state: AppState, photos: Photos, now = new Date()): string =>
  JSON.stringify({ app: APP_ID, schema: 1, exportedAt: now.toISOString(), state, photos } satisfies Backup, null, 1);

// ---------- CSV ----------
const cell = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let t = String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // 表計算ソフトで数式として実行されないように
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
// 先頭の BOM がないと Excel で文字化けする。
export const toCsv = (rows: unknown[][]): string => "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export const CSV_KINDS = { todos: "ToDo", goals: "目標", study: "学習記録", workouts: "筋トレ記録", assets: "資産" } as const;
export function csvOf(s: AppState, kind: keyof typeof CSV_KINDS): string {
  const goal = (id: string | null) => s.goals.find((g) => g.id === id)?.title ?? "";
  switch (kind) {
    case "todos":
      return toCsv([["タスク名", "目標", "優先度", "期限", "実行日", "開始", "所要分", "完了", "完了日", "延期回数", "メモ"],
        ...s.todos.map((t) => [t.title, goal(t.goalId), { high: "高", mid: "中", low: "低" }[t.priority], t.due, t.plan?.date, t.plan?.start, t.minutes, t.done ? "済" : "", t.doneAt, t.postpones.length, t.memo])]);
    case "goals":
      return toCsv([["区分", "目標", "達成条件", "期限", "メモ"], ...s.goals.map((g) => [g.kind === "must" ? "必達" : "努力", g.title, g.criteria, g.deadline, g.memo])]);
    case "study":
      return toCsv([["日付", "資格", "分", "メモ"], ...s.studyLogs.map((l) => [l.date, s.certs.find((c) => c.id === l.certId)?.name, l.minutes, l.memo])]);
    case "workouts":
      return toCsv([["日付", "区分", "種目", "重量kg", "回数", "セット", "メモ"], ...s.workouts.flatMap((w) => w.rows.map((r) => [w.date, w.kind, r.exercise, r.weight, r.reps, r.sets, w.memo]))]);
    case "assets": {
      const a = assetSummary(s);
      return toCsv([["資産", "評価額", "合計に使う額", "評価損益", "記録日", "メモ"],
        ...s.assets.map((x) => [x.name, x.value, effectiveValue(s, x), x.pnl ?? "不明", x.asOf, x.note]),
        ["合計", "", a.total, a.pnl, "", a.provisional ? "暫定値" : ""],
        [], ["月", "総資産", "", "", "記録日", ""], ...s.snapshots.map((x) => [x.month, x.total, "", "", x.date, x.provisional ? "暫定値" : ""])]);
    }
  }
}
