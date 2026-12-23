import { useEffect, useRef, useState } from "react";
import { propose, slotsOn, type Slot } from "../lib/calendar";
import { addDays, addMonths, daysInMonth, dow, fmt, fmtMonth, monthOf, nowTime, today, toMin, toTime, WD, weekStart } from "../lib/date";
import { moveTodo } from "../lib/logic";
import { update, useApp } from "../lib/store";
import { CATS, EventEditor, newEvent, PlanSheet, RoadmapEditor, TodoEditor } from "../ui/editors";
import { Btn, Card, cx, Empty, Segments, Sheet, useSheet } from "../ui/kit";

type Mode = "day" | "week" | "month" | "year";
const H = 52; // 1時間の高さ(px)

/** 重なる予定を横に並べるための列割り */
function columns(slots: Slot[]) {
  const out: { s: Slot; col: number; of: number }[] = [];
  let group: { s: Slot; col: number; of: number }[] = [];
  let end = -1;
  const flush = () => { const of = Math.max(0, ...group.map((g) => g.col)) + 1; group.forEach((g) => { g.of = of; }); out.push(...group); group = []; };
  for (const s of slots) {
    if (s.start! >= end) { flush(); end = -1; }
    let col = 0;
    while (group.some((g) => g.col === col && g.s.end! > s.start!)) col++;
    group.push({ s, col, of: 1 });
    end = Math.max(end, s.end!);
  }
  flush();
  return out;
}

function useOpenSlot() {
  const s = useApp();
  const { open } = useSheet();
  return (x: Slot) => {
    if (x.type === "todo") { const t = s.todos.find((y) => y.id === x.id); if (t) open(<TodoEditor todo={t} />); }
    else { const e = s.events.find((y) => y.id === x.id); if (e) open(<EventEditor event={e} date={x.date} />); }
  };
}
const SlotLine = ({ x, onClick }: { x: Slot; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center gap-2 text-left text-sm">
    <span className="h-5 w-1 shrink-0 rounded" style={{ background: CATS[x.category].color }} />
    <span className="w-12 shrink-0 tabular-nums text-sub">{x.start === null ? "未定" : toTime(x.start)}</span>
    <span className={cx("min-w-0 break-words", x.done && "text-sub line-through", x.future && "text-sub")}>{x.type === "todo" ? "☐ " : ""}{x.title}</span>
  </button>
);

function PickTodo({ date }: { date: string }) {
  const s = useApp();
  const { open, close } = useSheet();
  const [q, setQ] = useState("");
  const list = s.todos.filter((t) => !t.done && t.plan?.date !== date && (!q || t.title.includes(q)))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999")).slice(0, 40);
  return <Sheet title={`${fmt(date)} に入れるToDo`}><input className="input mb-2" aria-label="ToDoを検索" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} />
    {!list.length && <Empty>未完了のToDoがありません。</Empty>}
    {list.map((t) => <button key={t.id} type="button" onClick={() => { close(); open(<PlanSheet todoId={t.id} date={date} />); }} className="min-h-12 w-full border-b border-line py-2 text-left text-[15px]">{t.title}<span className="block text-xs text-sub">{t.due && `期限 ${fmt(t.due)} ・ `}{t.minutes ?? 30}分 ・ {t.plan ? `いまは ${fmt(t.plan.date)}` : "未配置"}</span></button>)}</Sheet>;
}

function ProposeSheet() {
  const s = useApp();
  const { close } = useSheet();
  const [list] = useState(() => propose(s, today(), toMin(nowTime())));
  const [off, setOff] = useState<string[]>([]);
  const chosen = list.filter((p) => !off.includes(p.todoId));
  const st = s.settings;
  const noWork = !s.events.some((e) => e.category === "work" && !e.needsSetup);
  return (
    <Sheet title="空き時間への配置案" footer={<Btn kind="gold" className="flex-1" disabled={!chosen.length} onClick={() => { update((d) => { for (const p of chosen) moveTodo(d, p.todoId, { date: p.date, start: p.start }, today()); }); close(); }}>{chosen.length}件をこの内容で確定</Btn>}>
      <p className="mb-3 text-sm text-sub">平日 {st.weekdayFrom}〜{st.weekdayTo}、土日 {st.weekendFrom}〜{st.weekendTo} の空きに、1日{st.dailyLimit}分まで配置します。確定するまで予定は変わりません。</p>
      {noWork && <p className="mb-3 rounded-xl border border-warn p-3 text-sm text-warn">仕事の予定が未登録です。勤務と重ならないか確認してください。</p>}
      {!list.length && <Empty>配置できるToDoか空き時間がありません。</Empty>}
      {list.map((p) => <label key={p.todoId} className="flex min-h-12 items-center gap-3 border-b border-line py-2"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!off.includes(p.todoId)} onChange={() => setOff((o) => (o.includes(p.todoId) ? o.filter((x) => x !== p.todoId) : [...o, p.todoId]))} />
        <span className="text-[15px]">{p.title}<span className="block text-sm tabular-nums text-gold">{fmt(p.date)} {p.start}〜{p.end}</span></span></label>)}
    </Sheet>
  );
}

function Day({ date }: { date: string }) {
  const s = useApp();
  const { open } = useSheet();
  const openSlot = useOpenSlot();
  const box = useRef<HTMLDivElement>(null);
  const slots = slotsOn(s, date);
  const loose = slots.filter((x) => x.start === null);
  const timed = columns(slots.filter((x) => x.start !== null));
  const isToday = date === today();
  const now = toMin(nowTime());
  useEffect(() => {
    const first = slots.find((x) => x.start !== null && x.category !== "life")?.start ?? 8 * 60;
    if (box.current) box.current.scrollTop = ((isToday ? Math.max(0, now - 90) : Math.max(0, first - 30)) / 60) * H;
    // 日付を切り替えたときだけ位置を合わせる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  return (
    <Card className="p-0!">
      {loose.length > 0 && <div className="border-b border-line px-4 py-2"><p className="text-xs text-sub">時間未定</p>{loose.map((x) => <SlotLine key={x.key} x={x} onClick={() => openSlot(x)} />)}</div>}
      <div ref={box} data-testid="timeline" className="relative h-[56dvh] overflow-y-auto overscroll-contain">
        <div className="relative" style={{ height: 24 * H }}>
          {Array.from({ length: 24 }, (_, h) => (
            <button key={h} type="button" aria-label={`${h}時に予定を追加`} onClick={() => open(<EventEditor event={newEvent({ date, start: toTime(h * 60), end: toTime(Math.min((h + 1) * 60, 1439)) })} />)}
              className="absolute inset-x-0 border-t border-line text-left" style={{ top: h * H, height: H }}><span className="pl-2 text-[11px] tabular-nums text-sub">{toTime(h * 60)}</span></button>))}
          <div className="pointer-events-none absolute inset-y-0 left-13 right-2">
            {timed.map(({ s: x, col, of }) => { const h = Math.max(24, ((x.end! - x.start!) / 60) * H - 2); return (
              <button key={x.key} type="button" aria-label={`${x.title} ${toTime(x.start!)}〜${toTime(x.end!)}${x.done ? " 完了" : ""}`} onClick={() => openSlot(x)} className={cx("pointer-events-auto absolute overflow-hidden rounded-md border border-line bg-raise px-2 text-left text-[13px] leading-tight", h > 34 && "pt-1.5", (x.done || x.future) && "opacity-60")}
                style={{ top: (x.start! / 60) * H + 1, height: h, left: `${(col / of) * 100}%`, width: `calc(${100 / of}% - 3px)`, borderLeft: `4px solid ${CATS[x.category].color}` }}>
                <span className={cx("font-medium", x.done && "line-through")}>{x.type === "todo" ? (x.done ? "☑ " : "☐ ") : ""}{x.title}</span>{h > 44 && <span className="block text-xs tabular-nums text-sub">{toTime(x.start!)}–{toTime(x.end!)} {CATS[x.category].label}</span>}
              </button>); })}
          </div>
          {isToday && <div className="pointer-events-none absolute inset-x-0 border-t-2 border-gold" style={{ top: (now / 60) * H }} />}
        </div>
      </div>
    </Card>
  );
}

function Year() {
  const s = useApp();
  const { open } = useSheet();
  const cur = monthOf(today()).startsWith(String(s.year)) ? +today().slice(5, 7) : 0;
  const list = [...s.roadmap].sort((a, b) => a.from - b.from || a.to - b.to);
  return (
    <Card title={`${s.year}年 ロードマップ`} action={<Btn kind="text" onClick={() => open(<RoadmapEditor item={null} />)}>＋ 追加</Btn>}>
      <p className="mb-3 text-xs text-sub">破線の帯は暫定の計画です。タップで時期を変更できます。</p>
      <div className="grid grid-cols-12 text-center text-[11px] text-sub">{Array.from({ length: 12 }, (_, i) => <span key={i} className={cx(cur === i + 1 && "font-bold text-gold")}>{i + 1}</span>)}</div>
      {!list.length && <Empty>計画がありません。</Empty>}
      {list.map((r) => { const color = CATS[s.goals.find((g) => g.id === r.goalId)?.category ?? "review"].color; return (
        <button key={r.id} type="button" onClick={() => open(<RoadmapEditor item={r} />)} className="block w-full border-t border-line py-2 text-left">
          <span className={cx("block text-sm", r.done && "text-sub line-through")}>{r.done && "✓ "}{r.title}<span className="ml-2 text-xs text-sub">{r.from === r.to ? `${r.from}月` : `${r.from}〜${r.to}月`}</span></span>
          <span className="relative mt-1.5 grid h-2.5 grid-cols-12"><span className={cx("rounded-full border", r.provisional && "border-dashed", r.done && "opacity-40")} style={{ gridColumn: `${r.from} / ${r.to + 1}`, borderColor: color, background: r.provisional ? "transparent" : color }} />
            {cur > 0 && <span className="absolute -inset-y-1 border-l border-gold" style={{ left: `${((cur - 1 + (+today().slice(8) - 1) / daysInMonth(monthOf(today()))) / 12) * 100}%` }} />}</span>
        </button>); })}
    </Card>
  );
}

export function Schedule() {
  const s = useApp();
  const { open } = useSheet();
  const openSlot = useOpenSlot();
  const [mode, setMode] = useState<Mode>("day");
  const [date, setDate] = useState(today());
  const now = today();
  const move = (n: number) => setDate((d) => {
    if (mode !== "month") return addDays(d, mode === "week" ? n * 7 : n);
    const m = addMonths(monthOf(d), n);
    return `${m}-${String(Math.min(+d.slice(8), daysInMonth(m))).padStart(2, "0")}`;
  });
  const m = monthOf(date);
  const ws = weekStart(date);
  const lead = (dow(`${m}-01`) + 6) % 7;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between pt-2"><h1 className="text-2xl font-semibold">予定</h1>{mode !== "year" && <Btn kind="gold" onClick={() => open(<EventEditor event={newEvent({ date })} />)}>＋ 予定</Btn>}</div>
      <Segments label="表示" items={[["day", "日"], ["week", "週"], ["month", "月"], ["year", "年間"]]} value={mode} onChange={setMode} />
      {mode !== "year" && <>
        <div className="flex items-center justify-between gap-2">
          <Btn label="前へ" onClick={() => move(-1)}>‹</Btn>
          <label className="relative text-center font-semibold">{mode === "month" ? fmtMonth(m) : mode === "week" ? `${fmt(ws)}〜${fmt(addDays(ws, 6))}` : fmt(date)}
            <input type="date" aria-label="日付を選ぶ" className="absolute inset-0 w-full cursor-pointer opacity-0" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <div className="flex gap-1">{date !== now && <Btn onClick={() => setDate(now)} className="px-3">今日</Btn>}<Btn label="次へ" onClick={() => move(1)}>›</Btn></div>
        </div>
        <div className="grid grid-cols-2 gap-2"><Btn onClick={() => open(<PickTodo date={date} />)}>ToDoを入れる</Btn><Btn onClick={() => open(<ProposeSheet />)}>空き時間に提案</Btn></div>
      </>}
      {mode === "day" && <Day date={date} />}
      {mode === "week" && <Card>{Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => { const list = slotsOn(s, d).filter((x) => x.category !== "life"); return (
        <div key={d} className="flex gap-3 border-b border-line py-2 last:border-0">
          <button type="button" aria-label={`${fmt(d)}を開く`} onClick={() => { setDate(d); setMode("day"); }} className={cx("min-h-11 w-10 shrink-0 text-center", d === now && "text-gold")}><span className="block text-xs">{WD[dow(d)]}</span><b className="text-lg">{+d.slice(8)}</b></button>
          <div className="min-w-0 flex-1">{list.length ? list.map((x) => <SlotLine key={x.key} x={x} onClick={() => openSlot(x)} />) : <p className="py-3 text-sm text-sub">予定なし</p>}</div>
        </div>); })}</Card>}
      {mode === "month" && <><Card className="p-2!">
        <div className="grid grid-cols-7 text-center text-xs text-sub">{[1, 2, 3, 4, 5, 6, 0].map((d) => <span key={d} className="py-1">{WD[d]}</span>)}</div>
        <div className="grid grid-cols-7 gap-px">{Array.from({ length: lead }, (_, i) => <span key={i} />)}
          {Array.from({ length: daysInMonth(m) }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`).map((d) => { const list = slotsOn(s, d).filter((x) => x.category !== "life"); return (
            <button key={d} type="button" aria-label={`${fmt(d)} ${list.length}件`} aria-pressed={d === date} onClick={() => setDate(d)} className={cx("flex h-14 flex-col items-center rounded-lg pt-1.5 text-sm", d === date && "bg-raise ring-1 ring-gold", d === now && "font-bold text-gold")}>
              {+d.slice(8)}<span className="mt-1.5 flex gap-0.5">{list.slice(0, 4).map((x) => <span key={x.key} className="size-1.5 rounded-full" style={{ background: CATS[x.category].color }} />)}</span>
            </button>); })}</div></Card>
        <Card title={fmt(date)} action={<Btn kind="text" onClick={() => setMode("day")}>日間表示</Btn>}>{slotsOn(s, date).length ? slotsOn(s, date).map((x) => <SlotLine key={x.key} x={x} onClick={() => openSlot(x)} />) : <Empty>予定なし</Empty>}</Card></>}
      {mode === "year" && <Year />}
    </div>
  );
}
