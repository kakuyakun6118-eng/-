import { useState } from "react";
import { diffDays, fmt, fmtMonth, today, weekStart } from "../lib/date";
import { accuracy, hours, materialProgress, newId, pct, studyMinutes } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { Cert, StudyLog } from "../lib/types";
import { Badge, Bar, Btn, Card, Empty, FormSheet, Row, SafeLink, useSheet, type FieldDef } from "../ui/kit";

const KINDS = { video: "動画", book: "参考書", past: "過去問", other: "その他" };
export function Study({ certId }: { certId: string }) {
  const s = useApp();
  const { open } = useSheet();
  const [custom, setCustom] = useState("");
  const [msg, setMsg] = useState("");
  const now = today();
  const c = s.certs.find((x) => x.id === certId);
  if (!c) return <Card title="学習管理"><Empty>資格の情報がありません。目標の編集から設定してください。</Empty></Card>;
  const put = (f: (c: Cert) => void) => update((d) => f(d.certs.find((x) => x.id === certId)!));
  const total = studyMinutes(s, certId), week = studyMinutes(s, certId, weekStart(now));
  const logs = s.studyLogs.filter((l) => l.certId === certId).sort((a, b) => b.date.localeCompare(a.date));
  const add = (minutes: number) => {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return setMsg("1〜1440分で入力してください。");
    update((d) => { d.studyLogs.push({ id: newId(), certId, date: today(), minutes, memo: "" }); });
    setMsg(`${minutes}分を記録しました。`); setCustom("");
  };
  const left = c.examDate ? diffDays(now, c.examDate) : null;
  const past = accuracy(c, "past"), mock = c.scores.filter((x) => x.kind === "mock").sort((a, b) => b.date.localeCompare(a.date)), mat = materialProgress(c);
  type M = Cert["materials"][number]; type Sc = Cert["scores"][number];
  const matF: FieldDef<M>[] = [{ k: "name", label: "教材名", required: true }, { k: "kind", label: "種類", type: "select", required: true, options: Object.entries(KINDS) }, { k: "url", label: "動画などのURL", type: "url" }, { k: "progress", label: "進捗", type: "num", unit: "%", max: 100, required: true }];
  const scF: FieldDef<Sc>[] = [{ k: "date", label: "日付", type: "date", required: true }, { k: "kind", label: "種類", type: "select", required: true, options: [["past", "過去問"], ["mock", "模擬試験"]] }, { k: "label", label: "内容" }, { k: "correct", label: "正解数(得点)", type: "num", required: true }, { k: "total", label: "問題数(満点)", type: "num", min: 1, required: true }];
  const logF: FieldDef<StudyLog>[] = [{ k: "date", label: "日付", type: "date", required: true }, { k: "minutes", label: "学習時間", type: "num", unit: "分", min: 1, max: 1440, required: true }, { k: "memo", label: "メモ" }];
  const editScore = (x: Sc | null) => open(<FormSheet<Sc> title="過去問・模試の結果" value={x ?? { id: newId(), date: now, kind: "past", label: "", correct: null as unknown as number, total: null as unknown as number }} fields={scF}
    onSave={(v) => put((d) => { v.correct = Math.min(v.correct, v.total); d.scores = [...d.scores.filter((y) => y.id !== v.id), v]; })} onDelete={x ? () => put((d) => { d.scores = d.scores.filter((y) => y.id !== x.id); }) : undefined} />);
  return <>
    <Card title="学習時間">
      <div className="flex items-end justify-between"><div><p className="text-xs text-sub">累計</p><p className="text-3xl font-semibold tabular-nums">{hours(total)}</p></div><p className="text-sm text-sub">今週 {hours(week)}</p></div>
      {c.targetHours ? <div className="mt-2"><Bar label="目標学習時間に対する割合" ratio={total / 60 / c.targetHours} /><p className="mt-1 text-right text-xs text-sub">目標 {c.targetHours}時間</p></div> : <p className="mt-1 text-xs text-sub">目標学習時間は未設定</p>}
      <div className="mt-3 grid grid-cols-4 gap-2">{[15, 30, 60, 90].map((m) => <Btn key={m} className="px-0 text-sm!" label={`${m}分を記録`} onClick={() => add(m)}>＋{m}分</Btn>)}</div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(Number(custom.normalize("NFKC"))); }}><input className="input" inputMode="numeric" aria-label="学習時間(分)" placeholder="分を入力" value={custom} onChange={(e) => setCustom(e.target.value)} /><Btn type="submit" className="shrink-0" disabled={!custom}>記録</Btn></form>
      <p role="status" className="mt-1 min-h-5 text-sm text-good">{msg}</p>
      <details><summary className="min-h-11 cursor-pointer py-3 text-sm text-sub">学習記録({logs.length}件)</summary>{logs.slice(0, 60).map((l) => <button key={l.id} type="button" className="block w-full" onClick={() => open(<FormSheet<StudyLog> title="学習記録" value={l} fields={logF} onSave={(v) => update((d) => { d.studyLogs = d.studyLogs.map((x) => (x.id === l.id ? v : x)); })} onDelete={() => update((d) => { d.studyLogs = d.studyLogs.filter((x) => x.id !== l.id); })} />)}><Row label={fmt(l.date)}>{hours(l.minutes)}{l.memo && ` ・ ${l.memo}`}</Row></button>)}</details>
    </Card>
    <Card title="試験" action={<Btn kind="text" onClick={() => open(<FormSheet<Cert> title="試験の情報" value={c} fields={[
      { k: "name", label: "資格名", required: true }, { k: "method", label: "学習方法" }, { k: "startDate", label: "学習開始日", type: "date" }, { k: "examDate", label: "受験予定日", type: "date", hint: "公式の発表を確認してから入力してください。" }, { k: "applyDeadline", label: "受験申込期限", type: "date" },
      { k: "targetMonth", label: "目標月", type: "month" }, { k: "targetDate", label: "合格目標日", type: "date" }, { k: "targetHours", label: "目標学習時間", type: "num", unit: "時間" }, { k: "weak", label: "苦手分野", type: "long" }, { k: "memo", label: "メモ", type: "long" }]} onSave={(v) => put((d) => Object.assign(d, v))} />)}>編集</Btn>}>
      <p className="text-sm text-sub">受験日まで</p><p className="text-3xl font-semibold tabular-nums">{left === null ? <span className="text-xl">試験日は未確認</span> : left > 0 ? `あと ${left}日` : left === 0 ? "本日" : "受験日を経過"}</p>
      <div className="mt-2"><Row label="受験予定日">{c.examDate ? fmt(c.examDate) : "未確認"}</Row><Row label="申込期限">{c.applyDeadline ? <>{fmt(c.applyDeadline)}{c.applyDeadline >= now && ` あと${diffDays(now, c.applyDeadline)}日`}</> : "未確認"}</Row><Row label="目標月">{c.targetMonth ? fmtMonth(c.targetMonth) : "未設定"}</Row><Row label="合格目標日">{fmt(c.targetDate)}</Row><Row label="学習開始日">{fmt(c.startDate)}</Row><Row label="学習方法">{c.method || "未設定"}</Row><Row label="苦手分野">{c.weak || "未入力"}</Row>{c.memo && <Row label="メモ">{c.memo}</Row>}</div>
      <div className="mt-3 flex items-center justify-between"><span className="text-sm text-sub">合否</span>{c.result === null ? <Badge tone="sub">未確認</Badge> : <Badge tone={c.result === "pass" ? "good" : "bad"}>{c.result === "pass" ? "合格" : "不合格"} {fmt(c.resultDate)}</Badge>}</div>
      <div className="mt-2 flex gap-2">{([["pass", "合格を確認"], ["fail", "不合格"]] as const).map(([r, l]) => <Btn key={r} className="flex-1" kind={c.result === r ? "gold" : "plain"} onClick={() => { if (c.result === r) put((d) => { d.result = null; d.resultDate = null; }); else if (confirm(`${c.name} の合否を「${r === "pass" ? "合格" : "不合格"}」で記録しますか?`)) put((d) => { d.result = r; d.resultDate = today(); }); }}>{l}</Btn>)}</div>
      {c.result && <p className="mt-1 text-xs text-sub">同じボタンをもう一度押すと未確認に戻ります。</p>}
    </Card>
    <Card title="教材" action={<Btn kind="text" onClick={() => open(<FormSheet<M> title="教材を追加" value={{ id: newId(), name: "", kind: "video", url: "", progress: 0 }} fields={matF} onSave={(v) => put((d) => { d.materials.push(v); })} />)}>＋ 追加</Btn>}>
      {mat !== null && <p className="mb-2 text-sm text-sub">平均進捗 {pct(mat)}</p>}{!c.materials.length && <Empty>動画のURLや参考書を登録できます。</Empty>}
      {c.materials.map((m) => <div key={m.id} className="border-b border-line py-2 last:border-0"><button type="button" className="w-full text-left" onClick={() => open(<FormSheet<M> title="教材を編集" value={m} fields={matF} onSave={(v) => put((d) => { d.materials = d.materials.map((x) => (x.id === m.id ? v : x)); })} onDelete={() => put((d) => { d.materials = d.materials.filter((x) => x.id !== m.id); })} />)}><span className="mb-1.5 flex justify-between gap-2 text-[15px]"><span>{m.name} <span className="text-xs text-sub">{KINDS[m.kind]}</span></span><span className="tabular-nums">{m.progress}%</span></span><Bar label={`${m.name} の進捗`} ratio={m.progress / 100} /></button>{m.url && <SafeLink url={m.url}>開く</SafeLink>}</div>)}
    </Card>
    <Card title="過去問・模擬試験" action={<Btn kind="text" onClick={() => editScore(null)}>＋ 記録</Btn>}>
      <Row label="過去問の正答率">{past === null ? "未入力" : pct(past)}</Row><Row label="直近の模擬試験">{mock[0] ? `${mock[0].correct}/${mock[0].total}(${pct(mock[0].correct / mock[0].total)})` : "未入力"}</Row>
      {[...c.scores].sort((a, b) => b.date.localeCompare(a.date)).map((x) => <button key={x.id} type="button" className="block w-full" onClick={() => editScore(x)}><Row label={`${fmt(x.date)} ${x.kind === "past" ? "過去問" : "模試"} ${x.label}`}>{x.correct}/{x.total}</Row></button>)}
    </Card>
  </>;
}
