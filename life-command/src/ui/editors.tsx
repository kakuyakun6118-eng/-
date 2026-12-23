import { useState, type ReactNode } from "react";
import { conflicts, eventConflicts, eventOn, freeSlots, plannedMinutes, repeatLabel } from "../lib/calendar";
import { addDays, fmt, monthOf, nowTime, today, toMin, toTime, WD } from "../lib/date";
import { deleteGoal, deleteTodo, moveTodo, newId, todoDate, toggleTodo } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { AppState, CalEvent, EventCategory, Goal, Repeat, Reward, RoadmapItem, Todo } from "../lib/types";
import { Badge, Btn, Check, cx, Input, Sheet, FormSheet, useSheet, validate, type FieldDef } from "./kit";

export const CATS: Record<EventCategory, { label: string; color: string }> = {
  study: { label: "学習", color: "var(--s1)" }, training: { label: "筋トレ", color: "var(--s2)" }, estate: { label: "不動産", color: "var(--s3)" },
  money: { label: "資産", color: "var(--s4)" }, family: { label: "家族", color: "var(--s5)" }, business: { label: "事業", color: "var(--s7)" },
  review: { label: "振り返り", color: "var(--s8)" }, work: { label: "仕事・通勤", color: "var(--sub)" }, life: { label: "睡眠・食事・休息", color: "var(--sub)" }, other: { label: "その他", color: "var(--s6)" },
};
export const catOptions = Object.entries(CATS).map(([k, v]) => [k, v.label] as [string, string]);
export const PRI = { high: "高", mid: "中", low: "低" };
export const REASONS = ["時間が足りなかった", "優先順位を変えた", "相手の返事待ち", "体調・休息", "準備不足", "その他"];
export const goalOptions = (s: AppState) => s.goals.map((g) => [g.id, g.title] as [string, string]);

export function ReasonPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="理由(任意)">
      {REASONS.map((r) => <button key={r} type="button" aria-pressed={value === r} onClick={() => onChange(value === r ? "" : r)}
        className={cx("min-h-10 rounded-lg border px-3 text-sm", value === r ? "border-gold bg-gold text-ongold" : "border-line bg-raise")}>{r}</button>)}
    </div>
  );
}

function RepeatInput({ value, onChange, base }: { value: Repeat | null; onChange: (r: Repeat | null) => void; base: string }) {
  type R = { unit: "" | Repeat["unit"]; every: number | null; monthDay: string; until: string | null };
  const flat: R = { unit: value?.unit ?? "", every: value?.every ?? 1, monthDay: String(value?.monthDay ?? +base.slice(8, 10)), until: value?.until ?? null };
  const set = (p: Partial<R>) => {
    const n = { ...flat, ...p };
    if (!n.unit) return onChange(null);
    onChange({
      unit: n.unit, every: Math.max(1, Math.floor(n.every || 1)), until: n.until ?? undefined,
      ...(n.unit === "week" ? { days: value?.days?.length ? value.days : [new Date(`${base}T00:00:00Z`).getUTCDay()] } : {}),
      ...(n.unit === "month" ? { monthDay: +n.monthDay } : {}),
    });
  };
  const unitText = { day: "日", week: "週", month: "か月" };
  return (
    <div className="space-y-3 rounded-xl border border-line p-3">
      <Input<R> f={{ k: "unit", label: "繰り返し", type: "select", options: [["day", "毎日・日ごと"], ["week", "毎週・指定曜日"], ["month", "毎月"]] }} v={flat} set={(p) => set({ unit: p.unit ?? "" })} />
      {value && <>
        {value.unit === "week" && (
          <div className="flex gap-1" role="group" aria-label="曜日">{[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const on = value.days?.includes(d);
            return <button key={d} type="button" aria-pressed={!!on} aria-label={`${WD[d]}曜日`} onClick={() => onChange({ ...value, days: on ? value.days!.filter((x) => x !== d) : [...(value.days ?? []), d] })}
              className={cx("min-h-11 flex-1 rounded-lg border text-sm", on ? "border-gold bg-gold text-ongold" : "border-line bg-raise")}>{WD[d]}</button>;
          })}</div>
        )}
        {value.unit === "month" && <Input<R> f={{ k: "monthDay", label: "日", type: "select", required: true, options: [["0", "末日"], ...Array.from({ length: 31 }, (_, i) => [String(i + 1), `${i + 1}日`] as [string, string])] }} v={flat} set={set} />}
        <div className="grid grid-cols-2 gap-3">
          <Input<R> f={{ k: "every", label: "間隔", type: "num", unit: `${unitText[value.unit]}ごと` }} v={flat} set={set} />
          <Input<R> f={{ k: "until", label: "終了日", type: "date" }} v={flat} set={set} />
        </div>
        <p className="text-sm text-sub">{repeatLabel(value)}</p>
      </>}
    </div>
  );
}

const Overlap = ({ items }: { items: { title: string; when?: string }[] }) => items.length ? (
  <div role="alert" className="rounded-xl border border-warn p-3 text-sm">
    <b className="text-warn">⚠ 予定が重なっています</b>
    <ul className="mt-1">{items.slice(0, 5).map((x, i) => <li key={i}>・{x.when && `${x.when} `}{x.title}</li>)}</ul>
    <p className="mt-1 text-sub">このまま保存することもできます。</p>
  </div>
) : null;

export const newTodo = (p: Partial<Todo> = {}): Todo => ({
  id: newId(), title: "", goalId: null, stageId: null, detail: "", priority: "mid", due: null, minutes: 30, plan: null, repeat: null, memo: "",
  done: false, doneAt: null, createdAt: today(), postpones: [], ...p,
});

export function TodoEditor({ todo }: { todo: Todo }) {
  const s = useApp();
  const { close } = useSheet();
  const isNew = !s.todos.some((t) => t.id === todo.id);
  type F = Todo & { pd: string | null; pt: string | null };
  const [v, setV] = useState<F>({ ...todo, pd: todo.plan?.date ?? null, pt: todo.plan?.start ?? null });
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<F>) => { setErr(null); setV((x) => ({ ...x, ...p })); };
  const goal = s.goals.find((g) => g.id === v.goalId);
  const now = today();
  const from = todoDate(todo);
  const plan = v.pd ? { date: v.pd, start: v.pt } : null;
  const planLater = !isNew && !!from && from <= now && !!todo.plan && (!plan || plan.date > from);
  const dueLater = !isNew && !!todo.due && (!v.due || v.due > todo.due);
  const fields: FieldDef<F>[] = [
    { k: "title", label: "タスク名", required: true },
    { k: "goalId", label: "関連する目標", type: "select", options: goalOptions(s) },
    { k: "stageId", label: "中間目標", type: "select", options: (goal?.stages ?? []).map((x) => [x.id, x.title]), show: () => !!goal?.stages.length },
    { k: "priority", label: "優先度", type: "select", required: true, options: [["high", "高"], ["mid", "中"], ["low", "低"]] },
    { k: "due", label: "達成期限", type: "date" },
    { k: "minutes", label: "所要時間", type: "num", unit: "分", min: 5, max: 1440 },
    { k: "pd", label: "実行予定日", type: "date" },
    { k: "pt", label: "開始時刻(空欄なら時間未定)", type: "time", show: (x) => !!x.pd },
  ];
  const over = plan?.start && v.minutes ? conflicts(s, plan.date, plan.start, toTime(Math.min(toMin(plan.start) + v.minutes, 1439)), v.id) : [];
  const save = () => {
    const e = validate(fields, v) ?? (v.repeat?.unit === "week" && !v.repeat.days?.length ? "繰り返す曜日を選んでください。" : v.repeat && !v.due && !v.pd ? "繰り返しには、達成期限か実行予定日が必要です。" : null);
    if (e) return setErr(e);
    update((d) => {
      const { pd: _a, pt: _b, ...t } = v;
      t.title = t.title.trim();
      if (!d.goals.find((g) => g.id === t.goalId)?.stages.some((x) => x.id === t.stageId)) t.stageId = null;
      const i = d.todos.findIndex((x) => x.id === t.id);
      if (i < 0) { d.todos.push({ ...t, plan }); return; }
      const old = d.todos[i];
      d.todos[i] = { ...t, plan: old.plan, done: old.done, doneAt: old.doneAt, postpones: [...old.postpones] };
      if (dueLater) d.todos[i].postpones.push({ at: now, from: old.due, to: t.due, reason });
      if (planLater && !dueLater) moveTodo(d, t.id, plan, now, reason);
      d.todos[i].plan = plan;
    });
    close();
  };
  return (
    <Sheet title={isNew ? "ToDoを追加" : "ToDoを編集"} footer={<>
      {!isNew && <Btn kind="danger" onClick={() => { if (confirm("このToDoを削除しますか?")) { update((d) => deleteTodo(d, todo.id)); close(); } }}>削除</Btn>}
      <Btn kind="gold" className="flex-1" onClick={save}>保存</Btn></>}>
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-lg border border-bad p-3 text-sm text-bad">{err}</p>}
        {fields.filter((f) => !f.show || f.show(v)).map((f) => <Input key={f.k} f={f} v={v} set={set} />)}
        <Overlap items={over} />
        {(planLater || dueLater) && <div><p className="mb-2 text-sm text-sub">先に延ばす理由(任意・延期履歴に残ります)</p><ReasonPicker value={reason} onChange={setReason} /></div>}
        <RepeatInput value={v.repeat} onChange={(repeat) => set({ repeat })} base={v.due ?? v.pd ?? now} />
        <Input<F> f={{ k: "detail", label: "詳細", type: "long" }} v={v} set={set} />
        <Input<F> f={{ k: "memo", label: "メモ", type: "long" }} v={v} set={set} />
        {todo.postpones.length > 0 && <div className="text-sm"><h3 className="mb-1 text-gold">延期履歴({todo.postpones.length}回)</h3>
          {todo.postpones.map((p, i) => <p key={i} className="border-b border-line py-1.5">{fmt(p.from)} → {p.to ? fmt(p.to) : "日付なし"}<span className="text-sub">{p.reason && ` ・${p.reason}`}</span></p>)}</div>}
      </div>
    </Sheet>
  );
}

/** ToDoをいつやるか決める。空き時間を見て選ぶ。 */
export function PlanSheet({ todoId, date }: { todoId: string; date?: string }) {
  const s = useApp();
  const { close } = useSheet();
  const t = s.todos.find((x) => x.id === todoId);
  const now = today();
  type F = { date: string | null; start: string | null; minutes: number | null };
  const [v, setV] = useState<F>({ date: date ?? (t?.plan && t.plan.date >= now ? t.plan.date : now), start: t?.plan?.start ?? null, minutes: t?.minutes ?? 30 });
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  if (!t) return null;
  const set = (p: Partial<F>) => { setErr(""); setV((x) => ({ ...x, ...p })); };
  const min = v.minutes ?? 30;
  const without = { ...s, todos: s.todos.filter((x) => x.id !== t.id) };
  const free = v.date ? freeSlots(without, v.date, v.date === now ? toMin(nowTime()) : 0).filter((f) => f.end - f.start >= min) : [];
  const over = v.date && v.start ? conflicts(s, v.date, v.start, toTime(Math.min(toMin(v.start) + min, 1439)), t.id) : [];
  const load = v.date ? plannedMinutes(without, v.date) + min : 0;
  const from = todoDate(t);
  const later = !!from && from <= now && !!v.date && v.date > from;
  return (
    <Sheet title="いつやるか決める" footer={<>
      {t.plan && <Btn onClick={() => { update((d) => moveTodo(d, t.id, null, now, reason)); close(); }}>予定から外す</Btn>}
      <Btn kind="gold" className="flex-1" onClick={() => {
        if (!v.date) return setErr("日付を選んでください。");
        if (!Number.isFinite(min) || min < 5 || min > 1440) return setErr("所要時間は5〜1440分で入力してください。");
        update((d) => { moveTodo(d, t.id, { date: v.date!, start: v.start }, now, reason); d.todos.find((x) => x.id === t.id)!.minutes = min; });
        close();
      }}>この日時で決める</Btn></>}>
      <div className="space-y-4">
        <p className="font-semibold">{t.title}</p>
        {err && <p role="alert" className="text-sm text-bad">{err}</p>}
        <div className="flex gap-2">{[["今日", now], ["明日", addDays(now, 1)], ["明後日", addDays(now, 2)]].map(([l, d]) => <Btn key={l} className="flex-1" kind={v.date === d ? "gold" : "plain"} onClick={() => set({ date: d })}>{l}</Btn>)}</div>
        <Input<F> f={{ k: "date", label: "実行日", type: "date" }} v={v} set={set} />
        <div className="grid grid-cols-2 gap-3">
          <Input<F> f={{ k: "start", label: "開始時刻", type: "time" }} v={v} set={set} />
          <Input<F> f={{ k: "minutes", label: "所要時間", type: "num", unit: "分" }} v={v} set={set} />
        </div>
        <div><p className="mb-2 text-sm text-sub">空いている時間(設定の配置時間帯から)</p>
          <div className="flex flex-wrap gap-2">{free.length ? free.map((f) => <button type="button" key={f.start} onClick={() => set({ start: toTime(f.start) })} className={cx("min-h-10 rounded-lg border px-3 text-sm tabular-nums", v.start === toTime(f.start) ? "border-gold text-gold" : "border-line bg-raise")}>{toTime(f.start)}〜{toTime(f.end)}</button>) : <span className="text-sm">この日は空きがありません。</span>}</div></div>
        <Overlap items={over} />
        {load > s.settings.dailyLimit && <p className="rounded-xl border border-warn p-3 text-sm text-warn">この日のToDoは合計{load}分で、上限({s.settings.dailyLimit}分)を超えます。</p>}
        {later && <div><p className="mb-2 text-sm text-sub">先に延ばす理由(任意)</p><ReasonPicker value={reason} onChange={setReason} /></div>}
      </div>
    </Sheet>
  );
}

export const newEvent = (p: Partial<CalEvent> = {}): CalEvent => ({
  id: newId(), title: "", date: today(), start: "19:00", end: "20:00", category: "other", goalId: null, memo: "", repeat: null, skip: [], ...p,
});
export function EventEditor({ event, date }: { event: CalEvent; date?: string }) {
  const s = useApp();
  const { close, open } = useSheet();
  const isNew = !s.events.some((e) => e.id === event.id);
  const [v, setV] = useState(event);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<CalEvent>) => { setErr(null); setV((x) => ({ ...x, ...p })); };
  const single = !!event.repeat && !event.needsSetup && !isNew && !!date && eventOn(event, date);
  const fields: FieldDef<CalEvent>[] = [
    { k: "title", label: "予定名", required: true },
    { k: "date", label: v.repeat ? "開始日" : "日付", type: "date", required: true },
    { k: "start", label: "開始", type: "time" }, { k: "end", label: "終了", type: "time" },
    { k: "category", label: "カテゴリ", type: "select", options: catOptions, required: true },
    { k: "goalId", label: "関連する目標", type: "select", options: goalOptions(s) },
  ];
  const over = v.date ? eventConflicts(s, v) : [];
  const check = () => validate(fields, v) ??
    (!v.start !== !v.end ? "開始と終了は両方入れるか、両方空欄にしてください。" : v.start && v.start === v.end ? "開始と終了が同じ時刻です。" :
      v.repeat?.unit === "week" && !v.repeat.days?.length ? "繰り返す曜日を選んでください。" : null);
  const save = (only: boolean) => {
    const e = check();
    if (e) return setErr(e);
    update((d) => {
      const clean = { ...v, title: v.title.trim(), needsSetup: false };
      const i = d.events.findIndex((x) => x.id === v.id);
      if (only) { d.events[i].skip.push(date!); d.events.push({ ...clean, id: newId(), repeat: null, skip: [], date: v.date === event.date ? date! : v.date }); }
      else if (i < 0) d.events.push(clean);
      else d.events[i] = clean;
    });
    close();
  };
  const remove = () => {
    const all = () => update((d) => { d.events = d.events.filter((x) => x.id !== event.id); });
    if (!single) { if (confirm("この予定を削除しますか?")) { all(); close(); } return; }
    open(<Sheet title="繰り返し予定の削除"><div className="space-y-3">
      <Btn className="w-full" onClick={() => { update((d) => { d.events.find((x) => x.id === event.id)!.skip.push(date!); }); close(); close(); }}>{fmt(date!)} の回だけ削除</Btn>
      <Btn kind="danger" className="w-full" onClick={() => { all(); close(); close(); }}>すべての回を削除</Btn></div></Sheet>);
  };
  return (
    <Sheet title={isNew ? "予定を追加" : event.needsSetup ? "曜日・時間を決める" : "予定を編集"} footer={<>
      {!isNew && <Btn kind="danger" onClick={remove}>削除</Btn>}
      {single && <Btn className="flex-1" onClick={() => save(true)}>この回だけ</Btn>}
      <Btn kind="gold" className="flex-1" onClick={() => save(false)}>{single ? "すべて保存" : "保存"}</Btn></>}>
      <div className="space-y-4">
        {event.timesPerWeek && event.needsSetup && <p className="rounded-xl border border-gold p-3 text-sm">週{event.timesPerWeek}回の想定です。実際の曜日と時間を選んでください。</p>}
        {single && <p className="text-sm text-sub">{fmt(date!)} の回を開いています。</p>}
        {err && <p role="alert" className="rounded-lg border border-bad p-3 text-sm text-bad">{err}</p>}
        <Input f={fields[0]} v={v} set={set} /><Input f={fields[1]} v={v} set={set} />
        <div className="grid grid-cols-2 gap-3"><Input f={fields[2]} v={v} set={set} /><Input f={fields[3]} v={v} set={set} /></div>
        {v.start && v.end && v.end < v.start && <p className="text-sm text-sub">翌日の {v.end} までの予定になります。</p>}
        <Overlap items={over.map((x) => ({ title: x.title, when: fmt(x.date) }))} />
        <RepeatInput value={v.repeat} onChange={(repeat) => set({ repeat })} base={v.date || today()} />
        <Input f={fields[4]} v={v} set={set} /><Input f={fields[5]} v={v} set={set} />
        <Input f={{ k: "memo", label: "メモ", type: "long" }} v={v} set={set} />
      </div>
    </Sheet>
  );
}

export const newGoal = (p: Partial<Goal> = {}): Goal => ({
  id: newId(), kind: "must", title: "", description: "", criteria: "", start: today(), deadline: "2027-12-31", provisional: false, category: "other", module: "none",
  targetAmount: null, certId: null, gentle: false, stages: [], fields: [], refs: [], memo: "", manualProgress: null, confirmed: null, touchedAt: today(), achievements: [], ...p,
});
export function GoalEditor({ goal, onDeleted }: { goal: Goal; onDeleted?: () => void }) {
  const s = useApp();
  const isNew = !s.goals.some((g) => g.id === goal.id);
  type F = Goal & { stageText: string };
  const fields: FieldDef<F>[] = [
    { k: "title", label: "目標", required: true },
    { k: "kind", label: "区分", type: "select", required: true, options: [["must", "必達目標"], ["stretch", "努力目標"]] },
    { k: "description", label: "内容", type: "long" }, { k: "criteria", label: "達成条件", type: "long" },
    { k: "start", label: "取り組みを始める日", type: "date", required: true, hint: "この日より前は停滞の警告を出しません。" },
    { k: "deadline", label: "達成期限", type: "date" }, { k: "provisional", label: "期限は暫定", type: "bool" },
    { k: "category", label: "カテゴリ", type: "select", required: true, options: catOptions },
    { k: "module", label: "個別管理", type: "select", required: true, options: [["none", "なし(本人確認で達成)"], ["study", "資格・学習"], ["training", "筋トレ"], ["assets", "資産"], ["property", "賃貸物件"]] },
    { k: "targetAmount", label: "目標額", type: "num", unit: "円", show: (g) => g.module === "assets" },
    { k: "certId", label: "資格", type: "select", options: s.certs.map((c) => [c.id, c.name]), show: (g) => g.module === "study" && s.certs.length > 0, hint: "「なし」のまま保存すると、新しい資格を作ります。" },
    { k: "gentle", label: "警告と達成率の対象にしない", type: "bool", hint: "本人だけでは決められない目標に使います。" },
    { k: "stageText", label: "中間目標(1行に1つ)", type: "long" },
  ];
  return <FormSheet<F> title={isNew ? "目標を追加" : "目標を編集"} fields={fields} value={{ ...goal, stageText: goal.stages.map((x) => x.title).join("\n") }}
    deleteNote="この目標を削除しますか? 関連するToDoと予定は残り、目標との紐付けだけが外れます。"
    onDelete={isNew ? undefined : () => { onDeleted?.(); update((d) => { deleteGoal(d, goal.id); }); }}
    onSave={({ stageText, ...g }) => update((d) => {
      const titles = stageText.split("\n").map((x) => x.trim()).filter(Boolean);
      // 同じ名前を優先し、残りは行の位置で対応づける(名前を変えてもToDoとの紐付けを保つ)。
      const rest = g.stages.filter((x) => !titles.includes(x.title));
      g.stages = titles.map((title) => g.stages.find((x) => x.title === title) ?? { id: rest.shift()?.id ?? newId(), title });
      for (const t of d.todos) if (t.goalId === g.id && t.stageId && !g.stages.some((x) => x.id === t.stageId)) t.stageId = null;
      if (g.module === "study" && !g.certId) { g.certId = newId(); d.certs.push(newCert(g.certId, g.title)); }
      g.touchedAt = today();
      const i = d.goals.findIndex((x) => x.id === g.id);
      if (i < 0) d.goals.push(g); else d.goals[i] = g;
    })} />;
}
export const newCert = (id: string, name: string) => ({
  id, name, method: "", startDate: null, examDate: null, applyDeadline: null, targetMonth: null, targetDate: null, targetHours: null, weak: "",
  result: null, resultDate: null, materials: [], scores: [], memo: "",
});

export const REWARD_STATUS = { wish: "希望", planned: "計画中", booked: "予約済み", done: "実施済み" };
export function RewardEditor({ reward }: { reward: Reward | null }) {
  const s = useApp();
  return <FormSheet<Reward> title={reward ? "ご褒美を編集" : "ご褒美を追加"}
    value={reward ?? { id: newId(), title: "", budget: null, timing: "", goalIds: [], condition: "", status: "wish", medical: false, memo: "" }}
    fields={[{ k: "title", label: "名称", required: true }, { k: "budget", label: "予算", type: "num", unit: "円" }, { k: "timing", label: "希望時期" },
      { k: "goalIds", label: "関連する目標", type: "multi", options: goalOptions(s) }, { k: "condition", label: "獲得条件", type: "long" },
      { k: "status", label: "実施状況", type: "select", required: true, options: Object.entries(REWARD_STATUS) },
      { k: "medical", label: "医療・歯科の項目", type: "bool", hint: "必要な治療は、目標の達成にかかわらず受けてください。" }, { k: "memo", label: "メモ", type: "long" }]}
    onSave={(r) => update((d) => { const i = d.rewards.findIndex((x) => x.id === r.id); if (i < 0) d.rewards.push(r); else d.rewards[i] = r; })}
    onDelete={reward ? () => update((d) => { d.rewards = d.rewards.filter((x) => x.id !== reward.id); }) : undefined} />;
}
export function RoadmapEditor({ item }: { item: RoadmapItem | null }) {
  const s = useApp();
  type F = Omit<RoadmapItem, "from" | "to"> & { from: string; to: string };
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1), `${i + 1}月`] as [string, string]);
  const base = item ?? { id: newId(), title: "", from: Math.max(1, +monthOf(today()).slice(5)), to: 12, goalId: null, provisional: true, done: false };
  return <FormSheet<F> title={item ? "計画を編集" : "計画を追加"} value={{ ...base, from: String(base.from), to: String(base.to) }}
    fields={[{ k: "title", label: "内容", required: true }, { k: "from", label: "開始月", type: "select", required: true, options: months }, { k: "to", label: "終了月", type: "select", required: true, options: months },
      { k: "goalId", label: "関連する目標", type: "select", options: goalOptions(s) }, { k: "provisional", label: "暫定の計画", type: "bool" }, { k: "done", label: "完了", type: "bool" }]}
    onSave={(v) => update((d) => { const a = +v.from, b = +v.to; const r = { ...v, from: Math.min(a, b), to: Math.max(a, b) }; const i = d.roadmap.findIndex((x) => x.id === r.id); if (i < 0) d.roadmap.push(r); else d.roadmap[i] = r; })}
    onDelete={item ? () => update((d) => { d.roadmap = d.roadmap.filter((x) => x.id !== item.id); }) : undefined} />;
}

/** ToDo 1行。丸を1タップで完了、本文で編集、右のボタンで日時決定。 */
export function TodoRow({ t, showGoal = true, extra }: { t: Todo; showGoal?: boolean; extra?: ReactNode }) {
  const s = useApp();
  const { open } = useSheet();
  const now = today();
  const goal = s.goals.find((g) => g.id === t.goalId);
  const late = !t.done && !!t.due && t.due < now;
  return (
    <div data-todo={t.title} className="flex items-center gap-1 border-b border-line py-2.5 last:border-0">
      <Check done={t.done} title={t.title} onToggle={() => update((d) => toggleTodo(d, t.id, today()))} />
      <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => open(<TodoEditor todo={t} />)}>
        <span className={cx("block break-words text-[15px]", t.done && "text-sub line-through")}>{t.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub">
          {t.priority === "high" && <span className="text-gold">優先 高</span>}
          {t.plan && <span className={cx(!t.done && t.plan.date < now && "text-warn")}>{fmt(t.plan.date)} {t.plan.start ?? "時間未定"}</span>}
          {t.due && <span className={cx(late && (goal?.gentle ? "text-sub" : "font-semibold text-bad"))}>期限 {fmt(t.due)}{late && !goal?.gentle && " 超過"}</span>}
          {t.repeat && <span>↻ {repeatLabel(t.repeat)}</span>}
          {t.postpones.length > 0 && <span className="text-warn">延期{t.postpones.length}回</span>}
          {showGoal && goal && <span className="max-w-full truncate">{goal.title}</span>}
        </span>
      </button>
      {extra ?? (!t.done && <button type="button" aria-label={`${t.title} の日時を決める`} onClick={() => open(<PlanSheet todoId={t.id} />)} className="min-h-11 shrink-0 px-2 text-sm text-gold">{t.plan ? "変更" : "予定へ"}</button>)}
    </div>
  );
}
export const OutcomeBadge = ({ state }: { state: "achieved" | "not_yet" | "unconfirmed" }) =>
  state === "achieved" ? <Badge tone="good">✓ 達成</Badge> : state === "not_yet" ? <Badge tone="gold">進行中</Badge> : <Badge tone="sub">未確認</Badge>;
