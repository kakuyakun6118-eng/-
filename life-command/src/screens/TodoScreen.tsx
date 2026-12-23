import { useState } from "react";
import { addDays, monthEnd, monthOf, today, weekStart } from "../lib/date";
import { isLeftover, rangeRate, todayTodos } from "../lib/logic";
import { useApp } from "../lib/store";
import { goalOptions, newTodo, TodoEditor, TodoRow } from "../ui/editors";
import { Bar, Btn, Card, Empty, Segments, useSheet } from "../ui/kit";
import type { Todo } from "../lib/types";

type Tab = "today" | "week" | "month" | "open" | "done" | "all";
export function TodoScreen() {
  const s = useApp();
  const { open } = useSheet();
  const [tab, setTab] = useState<Tab>("today");
  const [goal, setGoal] = useState("");
  const [limit, setLimit] = useState(50);
  const now = today();
  const ws = weekStart(now);
  const range: Record<string, [string, string]> = { today: [now, now], week: [ws, addDays(ws, 6)], month: [`${monthOf(now)}-01`, monthEnd(monthOf(now))] };
  const within = (t: Todo) => {
    const [a, b] = range[tab];
    const inR = (d?: string | null) => !!d && d >= a && d <= b;
    // 遅れている分は「今週」「今月」にも出し、見落としを防ぐ。
    return t.done ? inR(t.doneAt) : inR(t.plan?.date) || inR(t.due) || isLeftover(t, now);
  };
  const base = tab === "today" ? [...todayTodos(s, now), ...s.todos.filter((t) => isLeftover(t, now) && !todayTodos(s, now).includes(t))]
    : s.todos.filter((t) => (tab === "open" ? !t.done : tab === "done" ? t.done : tab === "all" ? true : within(t)));
  const list = base.filter((t) => !goal || t.goalId === goal);
  const at = (t: Todo) => [t.plan?.date, t.due].filter(Boolean).sort()[0] ?? "9999";
  if (tab === "done") list.sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  else if (tab !== "today") list.sort((a, b) => +a.done - +b.done || at(a).localeCompare(at(b)));
  const rate = range[tab] ? rangeRate(goal ? { ...s, todos: s.todos.filter((t) => t.goalId === goal) } : s, ...range[tab]) : null;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-2"><h1 className="text-2xl font-semibold">ToDo</h1><Btn kind="gold" onClick={() => open(<TodoEditor todo={newTodo({ goalId: goal || null })} />)}>＋ 追加</Btn></div>
      <div className="space-y-1">
        <Segments label="期間" items={[["today", "今日"], ["week", "今週"], ["month", "今月"]]} value={tab} onChange={(v) => { setTab(v as Tab); setLimit(50); }} />
        <Segments label="状態" items={[["open", "未完了"], ["done", "完了済み"], ["all", "すべて"]]} value={tab} onChange={(v) => { setTab(v as Tab); setLimit(50); }} />
      </div>
      <select className="input" aria-label="目標で絞り込み" value={goal} onChange={(e) => setGoal(e.target.value)}><option value="">すべての目標</option>{goalOptions(s).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      {rate && rate.total > 0 && <div><p className="mb-1 text-sm text-sub">達成率 {rate.done}/{rate.total}件({Math.floor((rate.done / rate.total) * 100)}%)</p><Bar label="達成率" ratio={rate.done / rate.total} tone="good" /></div>}
      <Card>
        {!list.length && <Empty>{tab === "today" ? "今日のToDoはありません。「未完了」から選んで「予定へ」で日時を決めましょう。" : "該当するToDoはありません。"}</Empty>}
        {list.slice(0, limit).map((t) => <TodoRow key={t.id} t={t} showGoal={!goal} />)}
        {list.length > limit && <Btn className="mt-3 w-full" onClick={() => setLimit((n) => n + 50)}>さらに表示(残り{list.length - limit}件)</Btn>}
      </Card>
    </div>
  );
}
