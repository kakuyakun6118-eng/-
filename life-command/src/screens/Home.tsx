import type { ReactNode } from "react";
import { slotsOn } from "../lib/calendar";
import { addDays, diffDays, fmtFull, fmtMonth, monthEnd, monthOf, nowTime, today, toMin, toTime, weekStart, dow } from "../lib/date";
import { assetSummary, dayRate, goalCounts, goalWarnings, isLeftover, monthFocus, todayTodos, weekWorkouts, yearEnd, yen } from "../lib/logic";
import { update, useApp } from "../lib/store";
import { CATS, EventEditor, newTodo, TodoEditor, TodoRow } from "../ui/editors";
import { Bar, Btn, Card, cx, Empty, Sheet, useSheet } from "../ui/kit";
import { DayClose, LeftoverSheet, MonthReview, TopPicker, WeekReview } from "./Flows";

export function setupItems(s: ReturnType<typeof useApp>) {
  const out: { id: string; text: string; go?: string; event?: string }[] = [];
  const asset = s.goals.find((g) => g.module === "assets");
  for (const a of s.assets) if (a.overlap?.state === "unknown") out.push({ id: `o-${a.id}`, text: `「${a.name}」に別の残高が含まれているか確認`, go: asset && `goals/${asset.id}` });
  const tr = s.goals.find((g) => g.module === "training");
  if (tr && s.training.lifts.some((l) => l.reps === null)) out.push({ id: "reps", text: "重量目標を何回挙げたら達成とするか決める", go: `goals/${tr.id}` });
  for (const e of s.events) if (e.needsSetup) out.push({ id: e.id, text: `「${e.title}」の曜日・時間を決める`, event: e.id });
  return out;
}
export function SetupSheet({ go }: { go: (h: string) => void }) {
  const s = useApp();
  const { open, close } = useSheet();
  const items = setupItems(s);
  return <Sheet title="初期設定の残り"><p className="mb-3 text-sm text-sub">時間のあるときに1つずつで構いません。不要な予定は開いて削除できます。</p>
    {!items.length && <Empty>すべて終わりました。</Empty>}
    {items.map((x) => <button key={x.id} type="button" className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-line py-2 text-left text-[15px]"
      onClick={() => { if (x.event) open(<EventEditor event={s.events.find((e) => e.id === x.event)!} />); else if (x.go) { close(); go(x.go); } }}><span>{x.text}</span><span className="text-gold">›</span></button>)}</Sheet>;
}

const Stat = ({ label, value, sub, onClick, children }: { label: string; value: string; sub?: string; onClick: () => void; children?: ReactNode }) => (
  <button type="button" onClick={onClick} className="min-w-0 rounded-2xl border border-line bg-card p-4 text-left">
    <span className="block text-xs text-sub">{label}</span>
    <span className="mt-1 block whitespace-nowrap text-xl font-semibold tabular-nums">{value}</span>
    {sub && <span className="block text-xs text-sub">{sub}</span>}
    {children && <span className="mt-2 block">{children}</span>}
  </button>
);

export function Home({ go }: { go: (h: string) => void }) {
  const s = useApp();
  const { open } = useSheet();
  const now = today();
  const min = toMin(nowTime());
  const end = yearEnd(s);
  const slots = slotsOn(s, now);
  const upcoming = slots.filter((x) => x.category !== "life" || (x.start !== null && x.start <= min && (x.end ?? 0) > min));
  const topIds = s.days[now]?.top ?? [];
  const top = topIds.map((id) => s.todos.find((t) => t.id === id)).filter((t) => !!t);
  const rest = todayTodos(s, now).filter((t) => !topIds.includes(t.id));
  const rate = dayRate(s, now);
  const must = goalCounts(s, "must", now), stretch = goalCounts(s, "stretch", now);
  const asset = assetSummary(s);
  const soon = s.todos.filter((t) => !t.done && t.due && t.due >= now && t.due <= addDays(now, 7));
  const left = s.todos.filter((t) => isLeftover(t, now));
  const warns = goalWarnings(s, now);
  const warnGoals = [...new Set(warns.map((w) => w.goalId))];
  const setup = setupItems(s);
  const goalOf = (m: string) => s.goals.find((g) => g.module === m);
  const m = monthOf(now);
  const before = m < `${s.year}-01`;
  const fm = before ? `${s.year}-01` : m;
  const focus = monthFocus(s, fm);
  const closed = s.days[now]?.closed;
  const weekend = dow(now) === 0 || dow(now) === 6;
  const monthly = now >= addDays(monthEnd(m), -2) ? m : null;

  return (
    <div className="space-y-4">
      <header className="pb-1 pt-2">
        <p className="serif text-[44px] leading-tight tracking-[0.25em] text-gold">{s.theme || s.year}</p>
        <div className="mt-1 flex items-baseline justify-between gap-3 text-sm">
          <span>{fmtFull(now)}</span>
          <span className="text-sub">{now > end ? `${s.year}年は終了` : <>{s.year}年末まで <b className="text-base text-ink tabular-nums">{diffDays(now, end)}</b> 日</>}</span>
        </div>
      </header>

      {setup.length > 0 && <button type="button" onClick={() => open(<SetupSheet go={go} />)} className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-gold px-4 text-left text-[15px]"><span>初期設定の残り {setup.length}件</span><span className="text-gold">確認 ›</span></button>}

      <Card title="今日の予定" action={<Btn kind="text" onClick={() => go("schedule")}>カレンダー</Btn>}>
        {!upcoming.length && <Empty>今日の予定はありません。</Empty>}
        {upcoming.slice(0, 5).map((x) => (
          <div key={x.key} className={cx("flex items-center gap-3 py-1.5 text-[15px]", (x.done || (x.end !== null && x.end <= min)) && "opacity-55")}>
            <span className="w-[92px] shrink-0 text-sm tabular-nums text-sub">{x.start === null ? "時間未定" : `${toTime(x.start)}–${toTime(x.end!)}`}</span>
            <span className="h-5 w-1 shrink-0 rounded" style={{ background: CATS[x.category].color }} /><span className="min-w-0 break-words">{x.title}</span>
          </div>))}
        {upcoming.length > 5 && <p className="pt-1 text-sm text-sub">ほか {upcoming.length - 5}件</p>}
      </Card>

      <Card title="最重要タスク" action={top.length > 0 && <Btn kind="text" onClick={() => open(<TopPicker date={now} />)}>選び直す</Btn>}>
        {top.length ? top.map((t) => <TodoRow key={t.id} t={t} />) : <><Empty>今日いちばん大事な3件を決めましょう。</Empty><Btn kind="gold" className="mt-1 w-full" onClick={() => open(<TopPicker date={now} />)}>3件を選ぶ</Btn></>}
      </Card>

      <Card title={`今日のToDo${rate.total ? `　${rate.done}/${rate.total}` : ""}`} action={<Btn kind="text" onClick={() => open(<TodoEditor todo={newTodo({ plan: { date: now, start: null } })} />)}>＋ 追加</Btn>}>
        {rate.total > 0 && <div className="mb-2"><Bar label="今日のToDo達成率" ratio={rate.done / rate.total} tone="good" /></div>}
        {!rest.length && <Empty>{top.length ? "最重要タスクのほかにはありません。" : "今日のToDoはまだありません。"}</Empty>}
        {rest.slice(0, 5).map((t) => <TodoRow key={t.id} t={t} />)}
        {rest.length > 5 && <Btn kind="text" onClick={() => go("todo")}>ほか {rest.length - 5}件を見る</Btn>}
      </Card>

      {(left.length > 0 || soon.length > 0 || warnGoals.length > 0) && <Card title="要確認">
        {([[left.length, "未完了のまま日付を過ぎたタスク", "text-bad", () => open(<LeftoverSheet title="未完了のタスク" ids={left.map((t) => t.id)} />)],
          [soon.length, "7日以内に期限のタスク", "text-warn", () => open(<LeftoverSheet title="期限が近いタスク" ids={soon.map((t) => t.id)} />)],
          [warnGoals.length, "見直しが必要な目標", "text-warn", () => open(<Sheet title="見直しが必要な目標">{warns.map((w) => <p key={w.goalId + w.kind} className="border-b border-line py-2.5 text-[15px]">{s.goals.find((g) => g.id === w.goalId)?.title}<span className={cx("block text-sm", w.kind === "late" ? "text-bad" : "text-warn")}>⚠ {w.text}</span></p>)}</Sheet>)],
        ] as [number, string, string, () => void][]).filter(([n]) => n > 0).map(([n, label, tone, f]) => (
          <button key={label} type="button" onClick={f} className="flex min-h-11 w-full items-center justify-between border-b border-line text-left text-[15px] last:border-0"><span>{label}</span><b className={cx("tabular-nums", tone)}>{n}件 ›</b></button>))}
      </Card>}

      <div className="grid grid-cols-2 gap-3">
        <Stat label="必達目標" value={`${must.done} / ${must.total}`} sub="達成" onClick={() => go("goals")}><Bar label="必達目標の達成率" ratio={must.ratio} /></Stat>
        <Stat label="努力目標" value={`${stretch.done} / ${stretch.total}`} sub="達成" onClick={() => go("goals")}><Bar label="努力目標の達成率" ratio={stretch.ratio} /></Stat>
        <Stat label="今週の筋トレ" value={`${weekWorkouts(s, now)} / ${s.training.weeklyTarget} 回`} onClick={() => go(goalOf("training") ? `goals/${goalOf("training")!.id}` : "goals")} />
        <Stat label={`総資産${asset.provisional ? "(暫定)" : ""}`} value={asset.entered ? yen(asset.total) : "未入力"} onClick={() => go(goalOf("assets") ? `goals/${goalOf("assets")!.id}` : "goals")} />
      </div>

      <Card title={`${before ? fmtMonth(fm) : "今月"}の重点目標`}>
        {!focus.length && <Empty>まだ決まっていません。</Empty>}
        {focus.slice(0, 7).map((f) => f.goalId
          ? <button key={f.id} type="button" onClick={() => go(`goals/${f.goalId}`)} className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-line text-left text-[15px] last:border-0"><span className={cx(f.done && "text-sub line-through")}>{f.title}</span><span className="text-sub">›</span></button>
          : <p key={f.id} className="flex min-h-11 items-center border-b border-line text-[15px] last:border-0">{f.title}</p>)}
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Btn kind={min >= 18 * 60 && !closed ? "gold" : "plain"} className="px-1 text-sm!" onClick={() => open(<DayClose />)}>{closed ? "✓ 締め済み" : "1日を締める"}</Btn>
        <Btn kind={weekend && !s.weeks[weekStart(now)] ? "gold" : "plain"} className="px-1 text-sm!" onClick={() => open(<WeekReview go={go} />)}>週の振り返り</Btn>
        <Btn kind={monthly && !s.months[monthly] ? "gold" : "plain"} className="px-1 text-sm!" onClick={() => open(<MonthReview go={go} />)}>月末の確認</Btn>
      </div>
      {closed && <button type="button" className="text-sm text-sub underline" onClick={() => update((d) => { d.days[now].closed = false; })}>今日の締めを取り消す</button>}
    </div>
  );
}
