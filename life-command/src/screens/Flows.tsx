import { useState } from "react";
import { slotsOn } from "../lib/calendar";
import { addDays, addMonths, fmt, fmtMonth, monthEnd, monthOf, today, toTime, weekStart } from "../lib/date";
import { actionProgress, dayRate, dayRecord, goalWarnings, isLeftover, moveTodo, nextAction, outcome, pct, rangeRate, todayTodos } from "../lib/logic";
import { update, useApp } from "../lib/store";
import { newTodo, OutcomeBadge, ReasonPicker, TodoEditor, TodoRow } from "../ui/editors";
import { Bar, Btn, Check, cx, Empty, Sheet, useSheet } from "../ui/kit";

/** 朝: 最重要3件を選ぶ */
export function TopPicker({ date }: { date: string }) {
  const s = useApp();
  const { close, open } = useSheet();
  const [q, setQ] = useState("");
  const top = (s.days[date]?.top ?? []).filter((id) => s.todos.some((t) => t.id === id));
  const near = addDays(date, 7);
  const score = (id: string, due: string | null, plan: string | null, pri: string) =>
    (top.includes(id) ? 0 : 10) + (plan === date ? 0 : due && due <= date ? 1 : due && due <= near ? 2 : 4) + (pri === "high" ? 0 : pri === "mid" ? 0.5 : 0.9);
  const list = s.todos.filter((t) => !t.done || top.includes(t.id)).filter((t) => !q || t.title.includes(q))
    .sort((a, b) => score(a.id, a.due, a.plan?.date ?? null, a.priority) - score(b.id, b.due, b.plan?.date ?? null, b.priority)).slice(0, 30);
  const toggle = (id: string) => update((d) => { const r = dayRecord(d, date); r.top = top.includes(id) ? top.filter((x) => x !== id) : [...top, id].slice(0, 3); });
  return (
    <Sheet title={`${fmt(date)} の最重要タスク(${top.length}/3)`} footer={<Btn kind="gold" className="flex-1" onClick={close}>決定</Btn>}>
      <div className="mb-3 flex gap-2"><input className="input" aria-label="ToDoを検索" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn className="shrink-0" onClick={() => open(<TodoEditor todo={newTodo({ plan: { date, start: null } })} />)}>追加</Btn></div>
      {!list.length && <Empty>ToDoがありません。「追加」から登録してください。</Empty>}
      {list.map((t) => { const n = top.indexOf(t.id); return (
        <button key={t.id} type="button" aria-pressed={n >= 0} disabled={n < 0 && top.length >= 3} onClick={() => toggle(t.id)} className="flex min-h-12 w-full items-center gap-3 border-b border-line py-2 text-left">
          <span className={cx("grid size-7 shrink-0 place-items-center rounded-full border text-sm", n >= 0 ? "border-gold bg-gold text-ongold" : "border-sub")}>{n >= 0 ? n + 1 : ""}</span>
          <span className="min-w-0"><span className="block text-[15px]">{t.title}</span><span className="text-xs text-sub">{t.due ? `期限 ${fmt(t.due)}` : ""} {s.goals.find((g) => g.id === t.goalId)?.title}</span></span>
        </button>); })}
    </Sheet>
  );
}

/** 夜: 残ったタスクを明日へ送り、一言残す */
export function DayClose() {
  const s = useApp();
  const { close } = useSheet();
  const now = today();
  const tomorrow = addDays(now, 1);
  const left = s.todos.filter((t) => isLeftover(t, now) || (!t.done && todayTodos(s, now).some((x) => x.id === t.id)));
  const [skip, setSkip] = useState<string[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [note, setNote] = useState(s.days[now]?.note ?? "");
  const rate = dayRate(s, now);
  const moving = left.filter((t) => !skip.includes(t.id));
  const next = slotsOn(s, tomorrow);
  return (
    <Sheet title="1日を締める" footer={<Btn kind="gold" className="flex-1" onClick={() => {
      update((d) => {
        for (const t of moving) moveTodo(d, t.id, { date: tomorrow, start: t.plan?.start ?? null }, now, reason[t.id] ?? "");
        const r = dayRecord(d, now); r.note = note.trim(); r.closed = true;
        for (const t of left) if (reason[t.id]) r.reasons[t.id] = reason[t.id];
      });
      close();
    }}>{moving.length ? `${moving.length}件を明日へ送って締める` : "締める"}</Btn>}>
      <div className="space-y-5">
        <div><p className="mb-2 text-sm">今日の達成 <b className="text-lg">{rate.done}</b> / {rate.total}件</p><Bar label="今日の達成率" ratio={rate.total ? rate.done / rate.total : null} tone="good" /></div>
        <div><h3 className="mb-1 text-gold">終わっていないタスク</h3>
          {!left.length && <Empty>残りはありません。</Empty>}
          {left.map((t) => (
            <div key={t.id} className="border-b border-line py-3">
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!skip.includes(t.id)} onChange={() => setSkip((x) => (x.includes(t.id) ? x.filter((y) => y !== t.id) : [...x, t.id]))} />
                <span className="text-[15px]">{t.title}<span className="block text-xs text-sub">{skip.includes(t.id) ? "そのまま残す" : "明日へ"}</span></span></label>
              <div className="mt-1"><ReasonPicker value={reason[t.id] ?? ""} onChange={(v) => setReason((r) => ({ ...r, [t.id]: v }))} /></div>
            </div>))}
        </div>
        <div><h3 className="mb-1 text-gold">明日の予定</h3>{next.length ? next.map((x) => <p key={x.key} className="py-1 text-sm"><span className="mr-2 tabular-nums text-sub">{x.start === null ? "時間未定" : toTime(x.start)}</span>{x.title}</p>) : <Empty>まだありません。</Empty>}</div>
        <label className="block"><span className="mb-1 block text-sm text-sub">ひとこと振り返り(任意)</span><input className="input" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </Sheet>
  );
}

export function WeekReview({ go }: { go: (h: string) => void }) {
  const s = useApp();
  const { close } = useSheet();
  const now = today();
  const ws = weekStart(now);
  const rate = rangeRate(s, ws, addDays(ws, 6));
  const warns = goalWarnings(s, now);
  const [note, setNote] = useState(s.weeks[ws]?.note ?? "");
  return (
    <Sheet title="週の振り返り" footer={<Btn kind="gold" className="flex-1" onClick={() => { update((d) => { d.weeks[ws] = { note: note.trim(), date: now }; }); close(); go("schedule"); }}>保存して来週の計画へ</Btn>}>
      <div className="space-y-4">
        <div><p className="mb-2 text-sm">{fmt(ws)}〜{fmt(addDays(ws, 6))} のToDo <b className="text-lg">{rate.done}</b> / {rate.total}件</p><Bar label="今週の達成率" ratio={rate.total ? rate.done / rate.total : null} tone="good" /></div>
        {s.goals.map((g) => { const p = actionProgress(s, g), w = warns.filter((x) => x.goalId === g.id), n = nextAction(s, g.id); return (
          <div key={g.id} className="border-b border-line pb-3">
            <div className="flex items-start justify-between gap-2"><span className="text-[15px]">{g.title}</span><OutcomeBadge state={outcome(s, g, now).state} /></div>
            <p className="mt-1 text-xs text-sub">行動 {p.ratio === null ? "未設定" : pct(p.ratio)} ・ 次: {n?.title ?? "未設定"}</p>
            {w.map((x) => <p key={x.kind} className="text-xs text-warn">⚠ {x.text}</p>)}
          </div>); })}
        <label className="block"><span className="mb-1 block text-sm text-sub">来週変えること(任意)</span><input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </Sheet>
  );
}

export function MonthReview({ go }: { go: (h: string) => void }) {
  const s = useApp();
  const { close } = useSheet();
  const now = today();
  // 月初(〜7日)に開いたときは、終わったばかりの前月を締める。
  const m = +now.slice(8) <= 7 ? addMonths(monthOf(now), -1) : monthOf(now);
  const next = addMonths(m, 1);
  const n = +m.slice(5);
  const items = m.startsWith(String(s.year)) ? s.roadmap.filter((r) => r.from <= n && n <= r.to) : [];
  const [note, setNote] = useState(s.months[m]?.note ?? "");
  const picked = s.focus[next] ?? [];
  const asset = s.goals.find((g) => g.module === "assets");
  const rate = rangeRate(s, `${m}-01`, monthEnd(m));
  return (
    <Sheet title={`${fmtMonth(m)}の振り返り`} footer={<Btn kind="gold" className="flex-1" onClick={() => { update((d) => { d.months[m] = { note: note.trim(), date: now }; }); close(); }}>保存</Btn>}>
      <div className="space-y-5">
        <p className="text-sm">この月のToDo <b className="text-lg">{rate.done}</b> / {rate.total}件</p>
        {asset && <Btn className="w-full" onClick={() => { close(); go(`goals/${asset.id}`); }}>総資産を更新する</Btn>}
        <div><h3 className="mb-1 text-gold">今月の計画</h3>{items.length ? items.map((r) => <div key={r.id} className="flex items-center gap-1 border-b border-line py-1.5"><Check title={r.title} done={r.done} onToggle={() => update((d) => { const x = d.roadmap.find((y) => y.id === r.id)!; x.done = !x.done; })} /><span className="text-[15px]">{r.title}</span></div>) : <Empty>この月の計画はありません。</Empty>}</div>
        <div><h3 className="mb-2 text-gold">{fmtMonth(next)}の重点目標(3つまで)</h3><div className="flex flex-col gap-2">{s.goals.map((g) => { const on = picked.includes(g.id); return (
          <button key={g.id} type="button" aria-pressed={on} disabled={!on && picked.length >= 3} onClick={() => update((d) => { d.focus[next] = on ? picked.filter((x) => x !== g.id) : [...picked, g.id]; })} className={cx("min-h-11 rounded-lg border px-3 text-left text-sm", on ? "border-gold bg-gold text-ongold" : "border-line bg-raise")}>{g.title}</button>); })}</div>
          <p className="mt-2 text-xs text-sub">選ばない場合は、年間ロードマップの内容を表示します。</p></div>
        <label className="block"><span className="mb-1 block text-sm text-sub">ひとこと(任意)</span><input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </Sheet>
  );
}

export function LeftoverSheet({ title, ids }: { title: string; ids: string[] }) {
  const s = useApp();
  const list = s.todos.filter((t) => ids.includes(t.id));
  return <Sheet title={title}>{list.length ? list.map((t) => <TodoRow key={t.id} t={t} />) : <Empty>ありません。</Empty>}</Sheet>;
}
