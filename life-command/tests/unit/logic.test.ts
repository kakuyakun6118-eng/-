import { describe, expect, it } from "vitest";
import { addDays, addMonths, diffDays, isDateKey, monthEnd, nowTime, today, weekStart } from "../../src/lib/date";
import { conflicts, eventConflicts, freeSlots, nextRepeat, propose, repeatHits, slotsOn } from "../../src/lib/calendar";
import * as L from "../../src/lib/logic";
import { csvOf, makeBackup, parseBackup, toCsv } from "../../src/lib/backup";
import type { CalEvent } from "../../src/lib/types";
import { mkGoal, mkTodo, sample } from "../fixture";

const NOW = "2027-01-11"; // 月曜
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: "x", title: "予定", date: NOW, start: "09:00", end: "10:00", category: "other", goalId: null, memo: "", repeat: null, skip: [], ...p });

describe("日付(日本時間)", () => {
  it("UTCでは前日でも日本の日付になる", () => {
    expect(today(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
    expect(today(new Date("2026-12-31T14:59:00Z"))).toBe("2026-12-31");
    expect(nowTime(new Date("2026-12-31T15:05:00Z"))).toBe("00:05");
  });
  it("月末・週・差分", () => {
    expect(monthEnd("2027-02")).toBe("2027-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(addMonths("2027-12", 1)).toBe("2028-01");
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(diffDays("2026-12-23", "2027-12-31")).toBe(373);
    expect(addDays("2027-12-31", 1)).toBe("2028-01-01");
    expect(isDateKey("2027-02-30")).toBe(false);
  });
});

describe("繰り返し", () => {
  it("毎日・任意周期・曜日・隔週", () => {
    expect(repeatHits({ unit: "day", every: 3 }, "2027-01-01", "2027-01-07")).toBe(true);
    expect(repeatHits({ unit: "day", every: 3 }, "2027-01-01", "2027-01-08")).toBe(false);
    const w = { unit: "week" as const, every: 2, days: [1, 4] };
    expect(["2027-01-04", "2027-01-07", "2027-01-11", "2027-01-18"].map((d) => repeatHits(w, "2027-01-04", d))).toEqual([true, true, false, true]);
    expect(repeatHits(w, "2027-01-04", "2026-12-31")).toBe(false);
  });
  it("月末と、31日がない月", () => {
    const end = { unit: "month" as const, every: 1, monthDay: 0 };
    expect(nextRepeat(end, "2027-01-31", "2027-01-31")).toBe("2027-02-28");
    expect(nextRepeat(end, "2027-01-31", "2027-02-28")).toBe("2027-03-31");
    expect(repeatHits({ unit: "month", every: 1, monthDay: 31 }, "2027-01-31", "2027-04-30")).toBe(true);
  });
  it("終了日を過ぎると出ない / 曜日未設定なら生成しない", () => {
    expect(nextRepeat({ unit: "day", every: 1, until: "2027-01-05" }, "2027-01-01", "2027-01-05")).toBeNull();
    expect(nextRepeat({ unit: "week", every: 1, days: [] }, "2027-01-01", "2027-01-05")).toBeNull();
  });
  it("この回だけ除外、下書きは表示しない、日またぎは翌日にも出る", () => {
    const s = sample();
    s.events = [ev({ id: "d", repeat: { unit: "day", every: 1 }, skip: ["2027-01-12"] }), ev({ id: "n", needsSetup: true }), ev({ id: "z", start: "23:00", end: "06:00" })];
    expect(slotsOn(s, NOW).map((x) => [x.id, x.start, x.end])).toEqual([["d", 540, 600], ["z", 1380, 1440]]);
    expect(slotsOn(s, "2027-01-12").map((x) => [x.id, x.start, x.end])).toEqual([["z", 0, 360]]);
  });
  it("繰り返しToDoの先の回もカレンダーに出る", () => {
    const s = sample();
    expect(slotsOn(s, "2027-02-28").find((x) => x.id === "t4")?.future).toBe(true);
    expect(slotsOn(s, "2027-01-31").find((x) => x.id === "t4")?.future).toBe(false);
  });
});

describe("予定の配置", () => {
  it("重なりを検出し、隣り合う予定は重なりとしない", () => {
    const s = sample();
    expect(conflicts(s, NOW, "19:30", "20:30").map((x) => x.id)).toEqual(["e2"]);
    expect(conflicts(s, NOW, "20:00", "21:00")).toEqual([]);
    expect(conflicts(s, NOW, "19:30", "20:30", "e2")).toEqual([]);
    expect(conflicts(s, "2027-01-10", "23:00", "19:10").map((x) => x.id)).toEqual(["e2"]);
    expect(eventConflicts(s, ev({ start: "19:00", end: "19:30", date: "2027-01-01", repeat: { unit: "week", every: 1, days: [1] } }))).toEqual([{ date: NOW, title: "定例会" }]);
  });
  it("空き時間は予定の前後に余白を取る", () => {
    expect(freeSlots(sample(), NOW)).toEqual([{ start: 20 * 60 + 15, end: 22 * 60 }]);
  });
  it("提案は状態を変えず、重ならず、1日の上限と期限を守る", () => {
    const s = sample();
    s.todos = [mkTodo({ id: "a", minutes: 60, due: NOW }), mkTodo({ id: "b", minutes: 60 }), mkTodo({ id: "c", minutes: 60 }), mkTodo({ id: "later", goalId: "gl", minutes: 15 })];
    s.goals.push(mkGoal({ id: "gl", start: "2027-07-01" }));
    const before = JSON.stringify(s);
    const p = propose(s, NOW, 8 * 60);
    expect(JSON.stringify(s)).toBe(before);
    expect(p.map((x) => [x.todoId, x.date, x.start])).toEqual([["a", NOW, "20:15"], ["b", "2027-01-12", "19:00"], ["c", "2027-01-12", "20:15"]]);
  });
});

describe("ToDoと目標の連携", () => {
  it("完了すると行動の進捗に反映されるが、成果は達成にならない", () => {
    const s = sample();
    const g = s.goals[0];
    expect(L.actionProgress(s, g).ratio).toBe(0);
    L.toggleTodo(s, "t1", NOW);
    expect(L.actionProgress(s, g).ratio).toBe(0.5);
    L.toggleTodo(s, "t2", NOW);
    expect(L.actionProgress(s, g).ratio).toBe(1);
    expect(L.outcome(s, g, NOW).state).toBe("unconfirmed");
    expect(L.goalCounts(s, "must", NOW)).toMatchObject({ done: 0, total: 5 });
  });
  it("次の行動は中間目標の順", () => {
    const s = sample();
    expect(L.nextAction(s, "g-home")?.id).toBe("t1");
    L.toggleTodo(s, "t1", NOW);
    expect(L.nextAction(s, "g-home")?.id).toBe("t2");
  });
  it("繰り返しToDoは次回分を作り、取り消すと戻る", () => {
    const s = sample();
    L.toggleTodo(s, "t4", "2027-01-31");
    const next = s.todos.at(-1)!;
    expect([next.due, next.plan?.date, next.done]).toEqual(["2027-02-28", "2027-02-28", false]);
    L.toggleTodo(s, "t4", "2027-01-31");
    expect(s.todos).toHaveLength(5);
    // 大幅に遅れて完了しても、過去の回を積み残さない
    L.toggleTodo(s, "t4", "2027-04-10");
    expect(s.todos.at(-1)!.due).toBe("2027-04-30");
  });
  it("延期だけが履歴に残る", () => {
    const s = sample();
    L.moveTodo(s, "t3", { date: "2027-01-12", start: "19:00" }, NOW, "時間");
    expect(s.todos[2].postpones).toEqual([{ at: NOW, from: "2027-01-08", to: "2027-01-12", reason: "時間" }]);
    L.moveTodo(s, "t2", { date: "2027-01-20", start: null }, NOW);
    expect(s.todos[1].postpones).toEqual([]);
  });
  it("今日の達成率は、配慮が必要な目標を数えない", () => {
    const s = sample();
    s.todos = [mkTodo({ id: "a", due: NOW }), mkTodo({ id: "b", due: NOW, done: true, doneAt: NOW }), mkTodo({ id: "c", due: NOW, goalId: "g-wish" })];
    expect(L.dayRate(s, NOW)).toEqual({ done: 1, total: 2 });
  });
  it("目標を消してもToDoは残り、紐付けだけ外れる", () => {
    const s = sample();
    L.deleteGoal(s, "g-exam");
    expect(s.todos).toHaveLength(5);
    expect(s.todos[2].goalId).toBeNull();
    expect(s.rewards[0].goalIds).toEqual([]);
  });
});

describe("警告", () => {
  it("期限超過・停滞・次の行動なし。配慮が必要な目標は対象外", () => {
    const s = sample();
    s.goals[1].deadline = "2027-01-10";
    const w = L.goalWarnings(s, "2027-02-10");
    expect(w.filter((x) => x.goalId === "g-exam").map((x) => x.kind)).toEqual(["late", "stale"]);
    expect(w.filter((x) => x.goalId === "g-free").map((x) => x.kind)).toEqual(["noaction", "stale"]);
    expect(w.some((x) => x.goalId === "g-wish")).toBe(false);
    s.studyLogs.push({ id: "l", certId: "c1", date: "2027-02-09", minutes: 30, memo: "" });
    expect(L.goalWarnings(s, "2027-02-10").some((x) => x.goalId === "g-exam" && x.kind === "stale")).toBe(false);
  });
  it("開始前の目標は停滞としない", () => {
    const s = sample();
    s.goals = [mkGoal({ start: "2027-07-01", touchedAt: "2026-12-01" })];
    expect(L.goalWarnings(s, "2027-06-30").map((x) => x.kind)).toEqual(["noaction"]);
  });
});

describe("資産", () => {
  it("評価損を二重に引かず、保有銘柄を足さない", () => {
    const a = L.assetSummary(sample());
    expect(a).toMatchObject({ total: 950000, minTotal: 900000, provisional: true, pnl: -100000, pnlUnknown: 1 });
  });
  it("重複残高を1回だけ除く", () => {
    const s = sample();
    s.assets[2].overlap!.state = "included";
    expect(L.assetSummary(s)).toMatchObject({ total: 900000, minTotal: 900000, provisional: false });
    s.assets[2].overlap!.state = "separate";
    expect(L.assetSummary(s)).toMatchObject({ total: 950000, provisional: false });
  });
  it("銘柄合計との差は未照合として出すだけ", () => {
    expect(L.holdingGap(sample(), "a1")).toEqual({ sum: 490000, cost: 600000, gap: 10000, missing: 0 });
  });
  it("重複が未確認のまま目標額を超えても達成としない", () => {
    const s = sample();
    const g = s.goals[3];
    s.assets[0].value = 560000;
    expect(L.outcome(s, g, NOW).state).toBe("unconfirmed");
    s.assets[2].overlap!.state = "separate";
    expect(L.outcome(s, g, NOW).state).toBe("achieved");
    s.assets = [];
    expect(L.outcome(s, g, NOW)).toMatchObject({ state: "unconfirmed", ratio: null });
  });
  it("月次記録は同じ月を上書き", () => {
    const s = sample();
    L.takeSnapshot(s, "2027-01-20"); s.assets[0].value += 10000; L.takeSnapshot(s, "2027-01-31");
    expect(s.snapshots).toEqual([{ month: "2027-01", date: "2027-01-31", total: 960000, provisional: true }]);
  });
});

describe("学習・筋トレ・物件の判定", () => {
  it("合否は合格の記録でだけ達成", () => {
    const s = sample();
    const g = s.goals[1];
    expect(L.outcome(s, g, NOW).state).toBe("unconfirmed");
    s.certs[0].result = "fail"; expect(L.outcome(s, g, NOW).state).toBe("not_yet");
    s.certs[0].result = "pass"; expect(L.outcome(s, g, NOW).state).toBe("achieved");
    s.studyLogs = [30, 45].map((minutes, i) => ({ id: `${i}`, certId: "c1", date: NOW, minutes, memo: "" }));
    expect(L.hours(L.studyMinutes(s, "c1"))).toBe("1時間15分");
    expect(L.accuracy(s.certs[0], "past")).toBeNull();
  });
  it("重量は本人が決めた回数を挙げ、継続を確認して達成", () => {
    const s = sample();
    const g = s.goals[2];
    const w = (date: string, weight: number, reps: number) => s.workouts.push({ id: date, date, kind: "個人", memo: "", rows: ["種目A", "種目B"].map((exercise) => ({ exercise, weight, reps, sets: 1 })) });
    w("2027-01-11", 40, 10); w("2027-01-13", 70, 1);
    expect(L.outcome(s, g, NOW).state).toBe("unconfirmed");
    s.training.lifts.forEach((l) => { l.reps = 3; });
    expect(L.outcome(s, g, NOW).state).toBe("not_yet");
    w("2027-01-18", 70, 3);
    expect(L.outcome(s, g, NOW)).toMatchObject({ state: "not_yet", text: "重量は達成 — 継続の年間確認が残り" });
    s.training.habitConfirmed = true;
    expect(L.outcome(s, g, NOW).state).toBe("achieved");
    expect(L.weekWorkouts(s, "2027-01-17")).toBe(2);
    expect(L.habitWeeks(s, "2027-01-25")).toEqual({ hit: 1, total: 3 });
    expect(L.liftSeries(s, "種目A").map((x) => x.value)).toEqual([40, 70, 70]);
    expect(L.bestSet(s, "種目A")).toEqual({ weight: 70, reps: 3, date: "2027-01-18" });
  });
  it("家賃とキャッシュフローを区別し、賃貸開始で判定する", () => {
    const s = sample();
    const g = s.goals[0];
    expect(L.propertyCash(s).cashflow).toBeNull();
    s.property.contractRent = 80000;
    s.property.monthlyCosts = [{ id: "m", name: "管理費", amount: 15000 }];
    expect(L.propertyCash(s).cashflow).toBe(65000);
    expect(L.outcome(s, g, NOW).state).toBe("unconfirmed");
    s.property.rentStart = "2027-02-01"; expect(L.outcome(s, g, NOW).state).toBe("not_yet");
    s.property.rentStart = NOW; expect(L.outcome(s, g, NOW).state).toBe("achieved");
    s.property.contractRent = 70000; expect(L.outcome(s, g, NOW).state).toBe("not_yet");
    expect(L.assetSummary(s).total).toBe(950000);
  });
  it("今月の重点は、選んだ目標がなければロードマップ", () => {
    const s = sample();
    expect(L.monthFocus(s, "2027-01").map((x) => x.id)).toEqual(["m1"]);
    s.focus["2027-01"] = ["g-gym"];
    expect(L.monthFocus(s, "2027-01").map((x) => x.id)).toEqual(["g-gym"]);
    expect(L.monthFocus(s, "2026-12")).toEqual([]);
  });
});

describe("バックアップ", () => {
  const png = "data:image/png;base64,AAAA";
  it("書き出して読み戻すと同じ", () => {
    const s = sample();
    expect(parseBackup(makeBackup(s, { p: png }))).toEqual({ state: s, photos: { p: png } });
  });
  it("壊れたもの・別アプリのものは拒否", () => {
    const j = JSON.parse(makeBackup(sample(), {}));
    const bad = (f: (x: typeof j) => void) => { const c = structuredClone(j); f(c); return () => parseBackup(JSON.stringify(c)); };
    expect(() => parseBackup("{")).toThrow();
    expect(() => parseBackup("[]")).toThrow();
    expect(bad((c) => { c.app = "old"; })).toThrow(/旧データ/);
    expect(bad((c) => { c.state.schema = 2; })).toThrow();
    expect(bad((c) => { c.state.todos = {}; })).toThrow();
    expect(bad((c) => { c.state.todos[0].due = "2027-02-31"; })).toThrow();
    expect(bad((c) => { c.state.assets[0].value = "500000"; })).toThrow();
    expect(bad((c) => { c.state.todos[1].id = c.state.todos[0].id; })).toThrow();
  });
  it("写真以外のデータは取り込まない", () => {
    expect(parseBackup(makeBackup(sample(), { x: "data:text/html,<script>" })).photos).toEqual({});
  });
  it("CSVは引用符・改行・数式を処理する", () => {
    expect(toCsv([["a,b", 'q"q', "=1+1", -5, null]])).toBe('\ufeff"a,b","q""q",\'=1+1,-5,\r\n');
    expect(csvOf(sample(), "assets")).toContain("不明");
    for (const k of ["todos", "goals", "study", "workouts", "assets"] as const) expect(csvOf(sample(), k).startsWith("\ufeff")).toBe(true);
  });
});
