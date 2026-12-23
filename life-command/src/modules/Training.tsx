import { useState } from "react";
import { fmt, monthEnd, monthOf, today } from "../lib/date";
import { bestSet, habitWeeks, liftSeries, liftState, newId, weekWorkouts, workoutsIn } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { SetRow, Training, Workout, WorkoutTemplate } from "../lib/types";
import { Line } from "../ui/charts";
import { Badge, Btn, Card, cx, Empty, FormSheet, Input, Row, Segments, Sheet, useSheet, type FieldDef } from "../ui/kit";

function Rows({ rows, set }: { rows: SetRow[]; set: (r: SetRow[]) => void }) {
  const s = useApp();
  const names = [...new Set([...s.training.lifts.map((l) => l.exercise), ...s.training.templates.flatMap((t) => t.rows.map((r) => r.exercise)), ...s.workouts.flatMap((w) => w.rows.map((r) => r.exercise))])];
  const F: FieldDef<SetRow>[] = [{ k: "weight", label: "重量", type: "num", unit: "kg" }, { k: "reps", label: "回数", type: "num" }, { k: "sets", label: "セット", type: "num" }];
  return <div className="space-y-4">
    <datalist id="exercises">{names.map((n) => <option key={n} value={n} />)}</datalist>
    {rows.map((r, i) => { const put = (p: Partial<SetRow>) => set(rows.map((x, j) => (j === i ? { ...x, ...p } : x))); return (
      <div key={i} className="rounded-xl border border-line p-3"><div className="mb-2 flex gap-2"><input className="input" list="exercises" aria-label={`種目${i + 1}`} placeholder="種目" value={r.exercise} onChange={(e) => put({ exercise: e.target.value })} /><Btn className="shrink-0" label={`${r.exercise || "種目"}を外す`} onClick={() => set(rows.filter((_, j) => j !== i))}>外す</Btn></div>
        <div className="grid grid-cols-3 gap-2">{F.map((f) => <Input key={f.k} f={f} v={r} set={put} />)}</div></div>); })}
    <Btn className="w-full" onClick={() => set([...rows, { exercise: "", weight: 0, reps: 10, sets: 3 }])}>＋ 種目を追加</Btn>
  </div>;
}
const rowError = (rows: SetRow[]) => !rows.length ? "種目を1つ以上入れてください。" : rows.some((r) => !r.exercise.trim()) ? "種目名を入力してください。"
  : rows.some((r) => ![r.weight, r.reps, r.sets].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) || !Number.isInteger(r.reps) || !Number.isInteger(r.sets) || r.sets < 1) ? "重量・回数・セット数を数字で入力してください。" : null;
const trim = (rows: SetRow[]) => rows.map((r) => ({ ...r, exercise: r.exercise.trim() }));

function WorkoutSheet({ w }: { w: Workout }) {
  const s = useApp();
  const { close } = useSheet();
  const isNew = !s.workouts.some((x) => x.id === w.id);
  const [v, setV] = useState(w);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(0);
  return <Sheet title={isNew ? "トレーニングを記録" : "記録を編集"} footer={<>
    {!isNew && <Btn kind="danger" onClick={() => { if (confirm("この記録を削除しますか?")) { update((d) => { d.workouts = d.workouts.filter((x) => x.id !== w.id); }); close(); } }}>削除</Btn>}
    <Btn kind="gold" className="flex-1" onClick={() => { const e = !v.date ? "実施日を入れてください。" : rowError(v.rows); if (e) return setErr(e); update((d) => { d.workouts = [...d.workouts.filter((x) => x.id !== v.id), { ...v, rows: trim(v.rows) }]; }); close(); }}>保存</Btn></>}>
    <div className="space-y-4">
      {err && <p role="alert" className="rounded-lg border border-bad p-3 text-sm text-bad">{err}</p>}
      {isNew && s.training.templates.length > 0 && <div><p className="mb-1 text-sm text-sub">テンプレートから</p><div className="flex flex-wrap gap-2">{s.training.templates.map((t) => <Btn key={t.id} onClick={() => { setV((x) => ({ ...x, kind: t.kind, rows: structuredClone(t.rows) })); setN((k) => k + 1); }}>{t.name}</Btn>)}</div></div>}
      <Input<Workout> f={{ k: "date", label: "実施日", type: "date" }} v={v} set={(p) => setV((x) => ({ ...x, ...p }))} />
      <Segments label="区分" items={[["パーソナル", "パーソナル"], ["個人", "個人"]]} value={v.kind} onChange={(kind) => setV((x) => ({ ...x, kind }))} />
      <Rows key={n} rows={v.rows} set={(rows) => { setErr(null); setV((x) => ({ ...x, rows })); }} />
      <Input<Workout> f={{ k: "memo", label: "メモ", type: "long" }} v={v} set={(p) => setV((x) => ({ ...x, ...p }))} />
    </div></Sheet>;
}
function TemplateSheet({ t }: { t: WorkoutTemplate }) {
  const s = useApp();
  const { close } = useSheet();
  const isNew = !s.training.templates.some((x) => x.id === t.id);
  const [v, setV] = useState(t);
  const [err, setErr] = useState<string | null>(null);
  return <Sheet title="メニューのテンプレート" footer={<>
    {!isNew && <Btn kind="danger" onClick={() => { if (confirm("このテンプレートを削除しますか?")) { update((d) => { d.training.templates = d.training.templates.filter((x) => x.id !== t.id); }); close(); } }}>削除</Btn>}
    <Btn kind="gold" className="flex-1" onClick={() => { const e = !v.name.trim() ? "名前を入力してください。" : rowError(v.rows); if (e) return setErr(e); update((d) => { const i = d.training.templates.findIndex((x) => x.id === v.id); const n = { ...v, rows: trim(v.rows) }; if (i < 0) d.training.templates.push(n); else d.training.templates[i] = n; }); close(); }}>保存</Btn></>}>
    <div className="space-y-4">{err && <p role="alert" className="text-sm text-bad">{err}</p>}<Input<WorkoutTemplate> f={{ k: "name", label: "名前", required: true }} v={v} set={(p) => setV((x) => ({ ...x, ...p }))} />
      <Segments label="区分" items={[["パーソナル", "パーソナル"], ["個人", "個人"]]} value={v.kind} onChange={(kind) => setV((x) => ({ ...x, kind }))} /><Rows rows={v.rows} set={(rows) => setV((x) => ({ ...x, rows }))} /></div></Sheet>;
}

export function TrainingModule() {
  const s = useApp();
  const { open } = useSheet();
  const now = today(), t = s.training, m = monthOf(now), hw = habitWeeks(s, now);
  const [ex, setEx] = useState(t.lifts[0]?.exercise ?? "");
  const lift = t.lifts.find((l) => l.exercise === ex) ?? t.lifts[0];
  const put = (f: (x: Training) => void) => update((d) => f(d.training));
  type L = Training["lifts"][number]; type P = Training["plans"][number];
  const liftF: FieldDef<L>[] = [{ k: "exercise", label: "種目", required: true }, { k: "weight", label: "目標重量", type: "num", unit: "kg", min: 1, required: true }, { k: "reps", label: "何回挙げたら達成か", type: "num", unit: "回", min: 1, max: 100, hint: "1セットで連続して挙げる回数です。" }];
  const planF: FieldDef<P>[] = [{ k: "from", label: "開始月", type: "month", required: true }, { k: "to", label: "終了月", type: "month", required: true }, { k: "text", label: "内容", type: "long", required: true }];
  const logs = [...s.workouts].sort((a, b) => b.date.localeCompare(a.date));
  return <>
    <Card title="筋トレの記録">
      <div className="grid grid-cols-3 text-center">{[["今週", `${weekWorkouts(s, now)}/${t.weeklyTarget}`], ["今月", workoutsIn(s, `${m}-01`, monthEnd(m))], [`${s.year}年`, workoutsIn(s, `${s.year}-01-01`, `${s.year}-12-31`)]].map(([l, v]) => <div key={l}><p className="text-xs text-sub">{l}</p><p className="text-2xl font-semibold tabular-nums">{v}<span className="text-sm font-normal"> 回</span></p></div>)}</div>
      <Btn kind="gold" className="mt-4 w-full" onClick={() => open(<WorkoutSheet w={{ id: newId(), date: now, kind: "個人", rows: [], memo: "" }} />)}>トレーニングを記録</Btn>
      <div className="mt-3"><Row label={`週${t.weeklyTarget}回以上を達成した週`}>{hw.total ? `${hw.hit}/${hw.total}週` : "まだ集計前"}</Row></div>
      <label className="mt-1 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={t.habitConfirmed} onChange={() => put((x) => { x.habitConfirmed = !x.habitConfirmed; })} />1年を通じて続けられたと本人が確認(年末に)</label>
    </Card>
    <Card title="重量の推移" action={<Btn kind="text" onClick={() => open(<FormSheet<L> title="目標種目を追加" value={{ exercise: "", weight: 0, reps: null }} fields={liftF} onSave={(v) => put((x) => { x.lifts = [...x.lifts.filter((y) => y.exercise !== v.exercise), v]; })} />)}>＋ 目標</Btn>}>
      {!lift && <Empty>目標にする種目を追加してください。</Empty>}
      {lift && <>{t.lifts.length > 1 && <Segments label="種目" items={t.lifts.map((l) => [l.exercise, l.exercise])} value={lift.exercise} onChange={setEx} />}
        <div className="mt-3"><Line key={lift.exercise} floor={t.templates.flatMap((x) => x.rows).find((x) => x.exercise === lift.exercise)?.weight} label={lift.exercise} points={liftSeries(s, lift.exercise).map((p) => ({ label: `${+p.date.slice(5, 7)}/${+p.date.slice(8)}`, value: p.value }))} goals={[{ value: lift.weight, label: `目標 ${lift.weight}kg` }]} format={(n) => `${n}kg`} /></div>
        <Row label="いちばん新しい重量">{liftSeries(s, lift.exercise).at(-1) ? `${liftSeries(s, lift.exercise).at(-1)!.value}kg` : <>{(() => { const r = t.templates.flatMap((x) => x.rows).find((x) => x.exercise === lift.exercise); return r ? `未記録(メニュー ${r.weight}kg)` : "未記録"; })()}</>}</Row>
        <Row label="自己ベスト">{(() => { const b = bestSet(s, lift.exercise); return b ? `${b.weight}kg × ${b.reps}回(${fmt(b.date)})` : "未記録"; })()}</Row>
        <button type="button" className="block min-h-11 w-full" onClick={() => open(<FormSheet<L> title="重量目標" value={lift} fields={liftF} onSave={(v) => { put((x) => { x.lifts = x.lifts.map((y) => (y.exercise === lift.exercise ? v : y)); }); setEx(v.exercise); }} onDelete={() => put((x) => { x.lifts = x.lifts.filter((y) => y.exercise !== lift.exercise); })} />)}><Row label="達成の基準"><span className={cx(lift.reps === null && "text-warn")}>{lift.weight}kg × {lift.reps === null ? "回数を設定する ›" : `${lift.reps}回 ›`}</span> {liftState(s, lift) === "achieved" && <Badge tone="good">✓ 達成</Badge>}</Row></button></>}
    </Card>
    <Card title="メニュー" action={<Btn kind="text" onClick={() => open(<TemplateSheet t={{ id: newId(), name: "", kind: "個人", rows: [] }} />)}>＋ 追加</Btn>}>
      <p className="mb-2 text-xs text-sub">重量は自動では増えません。本人かトレーナーの判断で変更してください。</p>
      {t.templates.map((x) => <button key={x.id} type="button" className="block w-full border-b border-line py-2 text-left last:border-0" onClick={() => open(<TemplateSheet t={x} />)}><span className="text-[15px]">{x.name}</span>{x.rows.map((r, i) => <span key={i} className="block text-sm tabular-nums text-sub">{r.exercise} {r.weight}kg × {r.reps}回 × {r.sets}</span>)}</button>)}
    </Card>
    <Card title="時期ごとの計画" action={<Btn kind="text" onClick={() => open(<FormSheet<P> title="計画を追加" value={{ id: newId(), from: "2027-03", to: "2027-03", text: "" }} fields={planF} onSave={(v) => put((x) => { x.plans.push(v); })} />)}>＋ 追加</Btn>}>
      {!t.plans.length && <Empty>未設定です。</Empty>}{[...t.plans].sort((a, b) => a.from.localeCompare(b.from)).map((p) => <button key={p.id} type="button" className="block w-full border-b border-line py-2 text-left last:border-0" onClick={() => open(<FormSheet<P> title="計画を編集" value={p} fields={planF} onSave={(v) => put((x) => { x.plans = x.plans.map((y) => (y.id === p.id ? v : y)); })} onDelete={() => put((x) => { x.plans = x.plans.filter((y) => y.id !== p.id); })} />)}><span className="text-sm text-gold">{p.from}〜{p.to}</span><span className="block whitespace-pre-wrap text-[15px]">{p.text}</span></button>)}
    </Card>
    <Card title={`履歴　${logs.length}件`}>{!logs.length && <Empty>最初の1回を記録しましょう。</Empty>}
      {logs.slice(0, 30).map((w) => <button key={w.id} type="button" className="block w-full border-b border-line py-2 text-left last:border-0" onClick={() => open(<WorkoutSheet w={w} />)}><span className="text-[15px]">{fmt(w.date)} <span className="text-sm text-sub">{w.kind}</span></span><span className="block text-sm text-sub">{w.rows.map((r) => `${r.exercise} ${r.weight}kg×${r.reps}×${r.sets}`).join(" / ")}</span>{w.memo && <span className="block text-sm">{w.memo}</span>}</button>)}</Card>
  </>;
}
