import { useState } from "react";
import { diffDays, fmt, today } from "../lib/date";
import { actionProgress, goalTodos, goalWarnings, isManual, newId, nextAction, outcome, pct } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { Field, Goal } from "../lib/types";
import { Assets } from "../modules/Assets";
import { PropertyModule } from "../modules/Property";
import { Study } from "../modules/Study";
import { TrainingModule } from "../modules/Training";
import { GoalEditor, newTodo, OutcomeBadge, TodoEditor, TodoRow } from "../ui/editors";
import { Bar, Btn, Card, cx, Empty, FormSheet, Row, useSheet } from "../ui/kit";

/** この目標だけを書き換え、「最後に前進した日」も更新する */
export const touch = (id: string, f: (g: Goal) => void) => update((d) => { const g = d.goals.find((x) => x.id === id); if (g) { f(g); g.touchedAt = today(); } });

const FIELD_TYPES: [string, string][] = [["text", "文字"], ["yen", "金額"], ["date", "日付"], ["percent", "進捗(%)"], ["long", "長文"]];
function FieldsCard({ g }: { g: Goal }) {
  const { open } = useSheet();
  const show = (f: Field) => !f.value ? <span className="text-sub">未確定</span> : f.type === "yen" ? `${Number(f.value).toLocaleString("ja-JP")}円` : f.type === "date" ? fmt(f.value) : f.type === "percent" ? `${f.value}%` : <span className="whitespace-pre-wrap">{f.value}</span>;
  const edit = (f: Field) => {
    const num = f.type === "yen" || f.type === "percent";
    type V = { value: string | number | null };
    open(<FormSheet<V> title={f.label} value={{ value: num ? (f.value === "" ? null : Number(f.value)) : f.value }}
      fields={[{ k: "value", label: f.label, type: num ? "num" : f.type === "date" ? "date" : f.type === "long" ? "long" : "text", unit: f.type === "yen" ? "円" : f.type === "percent" ? "%" : undefined, max: f.type === "percent" ? 100 : undefined }]}
      onSave={(v) => touch(g.id, (x) => { x.fields.find((y) => y.id === f.id)!.value = v.value === null ? "" : String(v.value); })}
      onDelete={() => touch(g.id, (x) => { x.fields = x.fields.filter((y) => y.id !== f.id); })} deleteNote={`管理項目「${f.label}」を削除しますか?`} />);
  };
  const add = () => open(<FormSheet<Field> title="管理項目を追加" value={{ id: newId(), label: "", type: "text", value: "" }} fields={[{ k: "label", label: "項目名", required: true }, { k: "type", label: "種類", type: "select", required: true, options: FIELD_TYPES }]} onSave={(f) => touch(g.id, (x) => { x.fields.push(f); })} />);
  return <Card title="管理項目" action={<Btn kind="text" onClick={add}>＋ 項目</Btn>}>
    {!g.fields.length && <Empty>必要な項目を追加できます。</Empty>}
    {g.fields.map((f) => <button key={f.id} type="button" onClick={() => edit(f)} className="block min-h-11 w-full"><Row label={f.label}>{show(f)}</Row></button>)}
  </Card>;
}

export function GoalDetail({ id, go }: { id: string; go: (h: string) => void }) {
  const s = useApp();
  const { open } = useSheet();
  const [showDone, setShowDone] = useState(false);
  const now = today();
  const g = s.goals.find((x) => x.id === id);
  if (!g) return <div className="space-y-4 pt-4"><p>この目標は見つかりません。</p><Btn onClick={() => go("goals")}>目標一覧へ</Btn></div>;
  const o = outcome(s, g, now), p = actionProgress(s, g), next = nextAction(s, id);
  const todos = goalTodos(s, id), openTodos = todos.filter((t) => !t.done), done = todos.filter((t) => t.done);
  const warns = goalWarnings(s, now).filter((w) => w.goalId === id);
  const groups = [...g.stages.map((x) => ({ id: x.id as string | null, title: x.title })), { id: null, title: g.stages.length ? "その他" : "ToDo" }];
  const text = (k: "memo", title: string) => open(<FormSheet<Goal> title={title} value={g} fields={[{ k, label: title, type: "long" }]} onSave={(v) => touch(id, (x) => { x[k] = v[k]; })} />);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><Btn kind="text" onClick={() => go("goals")}>‹ 目標一覧</Btn><Btn kind="text" onClick={() => open(<GoalEditor goal={g} onDeleted={() => go("goals")} />)}>編集</Btn></div>
      <header><p className="text-sm text-gold">{g.kind === "must" ? "必達目標" : "努力目標"}</p><h1 className="mt-1 text-2xl font-semibold leading-snug">{g.title}</h1>{g.description && <p className="mt-2 whitespace-pre-wrap text-sm text-sub">{g.description}</p>}</header>
      {warns.map((w) => <p key={w.kind} role="status" className={cx("rounded-xl border p-3 text-sm", w.kind === "late" ? "border-bad text-bad" : "border-warn text-warn")}>⚠ {w.text}{w.kind === "late" ? "。期限か計画を見直しましょう。" : w.kind === "stale" ? "。小さな一歩をひとつ予定に入れましょう。" : "。ToDoを1つ追加しましょう。"}</p>)}

      <Card title="成果と進捗">
        <div className="flex items-start justify-between gap-3"><p className="text-[15px]">{o.text}</p><OutcomeBadge state={o.state} /></div>
        {o.ratio !== null && <div className="mt-3"><Bar label="成果の達成率" ratio={o.ratio} tone={o.state === "achieved" ? "good" : "gold"} /><p className="mt-1 text-right text-xs tabular-nums text-sub">成果 {pct(o.ratio)}</p></div>}
        <div className="mt-3"><Bar label="行動の進捗" ratio={p.ratio} /><p className="mt-1 text-right text-xs tabular-nums text-sub">行動 {p.ratio === null ? "未設定" : pct(p.ratio)}{p.manual ? "(本人入力)" : `(${p.done}/${p.total}件)`}</p></div>
        <Row label="達成条件">{g.criteria || "未設定"}</Row>
        <Row label="達成期限">{g.deadline ? `${fmt(g.deadline)}${g.provisional ? "(暫定)" : ""} あと${Math.max(0, diffDays(now, g.deadline))}日` : "未設定"}</Row>
        {!isManual(g) ? <p className="mt-2 text-xs text-sub">成果は下の記録から自動で判定します。ToDoをすべて終えても、それだけでは達成になりません。</p>
          : <p className="mt-2 text-xs text-sub">ToDoをすべて終えても、成果を確認するまでは達成になりません。</p>}
        <div className="mt-3 flex gap-2">
          <Btn className="flex-1" onClick={() => open(<FormSheet<Goal> title="進捗を更新" value={g} fields={[{ k: "manualProgress", label: "進捗", type: "num", unit: "%", max: 100, hint: "空欄にすると、ToDoの完了率を自動で表示します。" }]} onSave={(v) => touch(id, (x) => { x.manualProgress = v.manualProgress; })} />)}>進捗を更新</Btn>
          {isManual(g) && (g.confirmed ? <Btn className="flex-1" onClick={() => confirm("達成の確認を取り消しますか?") && touch(id, (x) => { x.confirmed = null; })}>達成を取り消す</Btn>
            : <Btn kind="gold" className="flex-1" onClick={() => { type C = { date: string; note: string }; open(<FormSheet<C> title="成果を確認して達成にする" value={{ date: now, note: "" }} fields={[{ k: "date", label: "達成日", type: "date", required: true }, { k: "note", label: "確認した内容", hint: g.criteria }]} onSave={(v) => touch(id, (x) => { x.confirmed = v; })} />); }}>達成を確認</Btn>)}
        </div>
        {g.confirmed?.note && <p className="mt-2 text-sm">{g.confirmed.note}</p>}
      </Card>

      <Card title="次に行う行動">{next ? <TodoRow t={next} showGoal={false} /> : <><Empty>次の行動が決まっていません。</Empty><Btn kind="gold" className="w-full" onClick={() => open(<TodoEditor todo={newTodo({ goalId: id })} />)}>行動を追加</Btn></>}</Card>

      {g.module === "property" && <PropertyModule goalId={id} />}
      {g.module === "study" && g.certId && <Study certId={g.certId} />}
      {g.module === "training" && <TrainingModule />}
      {g.module === "assets" && <Assets />}
      {(g.module === "none" || g.fields.length > 0) && <FieldsCard g={g} />}

      <Card title={`関連ToDo　残り${openTodos.length}件`} action={<Btn kind="text" onClick={() => open(<TodoEditor todo={newTodo({ goalId: id })} />)}>＋ 追加</Btn>}>
        {!openTodos.length && <Empty>残っているToDoはありません。</Empty>}
        {groups.map((x) => { const list = openTodos.filter((t) => (x.id ? t.stageId === x.id : !g.stages.some((y) => y.id === t.stageId))); const all = todos.filter((t) => t.stageId === x.id); return list.length > 0 && (
          <details key={x.id ?? "-"} open={!g.stages.length || list.includes(next!)} className="border-b border-line last:border-0"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">{x.title} <span className="text-sub">{x.id ? `${all.length - list.length}/${all.length} 完了` : `${list.length}件`}</span></summary>{list.map((t) => <TodoRow key={t.id} t={t} showGoal={false} />)}</details>); })}
      </Card>

      <Card title={`達成済み　${done.length + g.achievements.length}件`} action={<Btn kind="text" onClick={() => { type A = Goal["achievements"][number]; open(<FormSheet<A> title="達成したことを記録" value={{ id: newId(), date: now, text: "" }} fields={[{ k: "date", label: "日付", type: "date", required: true }, { k: "text", label: "内容", required: true }]} onSave={(a) => touch(id, (x) => { x.achievements.push(a); })} />); }}>＋ 記録</Btn>}>
        {!done.length && !g.achievements.length && <Empty>まだありません。最初の一歩を。</Empty>}
        {g.achievements.map((a) => <button key={a.id} type="button" className="flex min-h-11 w-full items-center gap-3 border-b border-line text-left text-[15px]" onClick={() => open(<FormSheet title="達成したこと" value={a} fields={[{ k: "date", label: "日付", type: "date", required: true }, { k: "text", label: "内容", required: true }]} onSave={(v) => touch(id, (x) => { x.achievements = x.achievements.map((y) => (y.id === a.id ? v : y)); })} onDelete={() => touch(id, (x) => { x.achievements = x.achievements.filter((y) => y.id !== a.id); })} />)}><span className="text-good">✓</span><span className="text-sm text-sub">{fmt(a.date)}</span>{a.text}</button>)}
        {done.length > 0 && <Btn kind="text" onClick={() => setShowDone((x) => !x)}>{showDone ? "閉じる" : `完了したToDo ${done.length}件を表示`}</Btn>}
        {showDone && done.map((t) => <TodoRow key={t.id} t={t} showGoal={false} />)}
      </Card>

      <Card title="メモ" action={<Btn kind="text" onClick={() => text("memo", "メモ")}>編集</Btn>}>{g.memo ? <p className="whitespace-pre-wrap text-sm">{g.memo}</p> : <Empty>メモはありません。</Empty>}</Card>
      {g.refs.map((r) => <Card key={r.id} title={r.title} action={<Btn kind="text" onClick={() => open(<FormSheet title="参考メモ" value={r} fields={[{ k: "title", label: "題名", required: true }, { k: "body", label: "内容", type: "long" }]} onSave={(v) => touch(id, (x) => { x.refs = x.refs.map((y) => (y.id === r.id ? v : y)); })} onDelete={() => touch(id, (x) => { x.refs = x.refs.filter((y) => y.id !== r.id); })} />)}>編集</Btn>}>
        <p className="whitespace-pre-wrap text-sm">{r.body}</p><p className="mt-2 text-xs text-sub">参考メモです。目標の達成率には含みません。</p></Card>)}
    </div>
  );
}
