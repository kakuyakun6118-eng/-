import { useEffect, useRef, useState } from "react";
import { csvOf, CSV_KINDS, parseBackup, type Photos } from "../lib/backup";
import { cloudEnabled } from "../lib/cloud";
import { fmt, today } from "../lib/date";
import { listCopies, type SafetyCopy } from "../lib/db";
import { newId } from "../lib/logic";
import { exportBackup, hasUnsynced, replaceAll, signOutAndWipe, sync, update, useView } from "../lib/store";
import type { AppState, CalEvent, Settings as S } from "../lib/types";
import { EventEditor, newEvent } from "../ui/editors";
import { saveFile } from "../ui/files";
import { Btn, Card, cx, Empty, FormSheet, Row, Segments, Sheet, useSheet } from "../ui/kit";
import { repeatLabel } from "../lib/calendar";

export function RestoreButton({ children, kind = "plain", first }: { children: string; kind?: "gold" | "plain"; first?: boolean }) {
  const { open } = useSheet();
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const pick = async (f?: File) => {
    if (!f) return;
    setErr("");
    try {
      const r = parseBackup(await f.text());
      if (first) await replaceAll(r.state, r.photos, "");
      else open(<ConfirmRestore {...r} />);
    } catch (e) { setErr((e as Error).message); }
  };
  return <div><input ref={ref} type="file" accept="application/json,.json" hidden aria-label="バックアップファイル" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    <Btn kind={kind} className="w-full" onClick={() => ref.current?.click()}>{children}</Btn>{err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}</div>;
}
function ConfirmRestore({ state, photos, reason = "復元の前" }: { state: AppState; photos: Photos; reason?: string }) {
  const { close } = useSheet();
  const [err, setErr] = useState("");
  return <Sheet title="このデータに入れ替えますか?" footer={<Btn kind="gold" className="flex-1" onClick={() => { replaceAll(state, photos, reason).then(close, (e) => setErr(`復元できませんでした。今のデータはそのままです。(${e?.message ?? e})`)); }}>入れ替える</Btn>}>
    <Row label="目標">{state.goals.length}件</Row><Row label="ToDo">{state.todos.length}件</Row><Row label="予定">{state.events.length}件</Row><Row label="筋トレ記録">{state.workouts.length}件</Row><Row label="学習記録">{state.studyLogs.length}件</Row><Row label="写真">{Object.keys(photos).length}枚</Row>
    <p className="mt-3 text-sm text-sub">今のデータは入れ替える前に、この端末の「自動で退避したデータ」に残します。</p>{err && <p role="alert" className="text-sm text-bad">{err}</p>}</Sheet>;
}

const BLOCKS: [string, CalEvent["category"], string, string][] = [["仕事", "work", "09:00", "18:00"], ["通勤", "work", "08:00", "09:00"], ["睡眠", "life", "23:30", "06:30"], ["食事", "life", "19:00", "19:45"], ["休息", "life", "22:00", "23:00"], ["家族との時間", "family", "20:00", "21:00"]];

export function Settings({ go, updateReady }: { go: (h: string) => void; updateReady: (() => void) | null }) {
  const v = useView(), s = v.state;
  const { open } = useSheet();
  const [msg, setMsg] = useState("");
  const [copies, setCopies] = useState<SafetyCopy[]>([]);
  const arch = useRef<HTMLInputElement>(null);
  useEffect(() => { listCopies().then(setCopies, () => {}); }, [s]);
  const put = (p: Partial<S>) => update((d) => Object.assign(d.settings, p));
  const save = async (name: string, text: () => string | Promise<string>, type: string) => {
    try { const r = await saveFile(name, await text(), type); setMsg(r === "cancelled" ? "保存を取りやめました。" : `${name} を書き出しました。`); } catch (e) { setMsg(`書き出せませんでした(${(e as Error).message})`); }
  };
  const blocks = s.events.filter((e) => e.category === "work" || e.category === "life" || BLOCKS.some((b) => b[0] === e.title));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pt-2"><h1 className="text-2xl font-semibold">設定</h1><Btn kind="text" onClick={() => go("home")}>完了</Btn></div>
      <Card title="表示">
        <Segments label="明るさ" items={[["dark", "ダーク"], ["light", "ライト"]]} value={s.settings.mode} onChange={(mode) => put({ mode })} />
        <button type="button" className="mt-2 block w-full" onClick={() => open(<FormSheet<{ theme: string }> title="年間テーマ" value={{ theme: s.theme }} fields={[{ k: "theme", label: "テーマ", required: true }]} onSave={(x) => update((d) => { d.theme = x.theme.trim(); })} />)}><Row label="年間テーマ">{s.theme || "未設定"} ›</Row></button>
      </Card>
      <Card title="生活の基本時間">
        <p className="mb-2 text-sm text-sub">仕事や睡眠を登録しておくと、その時間を避けてToDoの配置を提案し、重なりを警告します。</p>
        {blocks.map((e) => <button key={e.id} type="button" className="block min-h-11 w-full" onClick={() => open(<EventEditor event={e} />)}><Row label={e.title}>{e.needsSetup ? <span className="text-warn">未設定 ›</span> : `${repeatLabel(e.repeat)} ${e.start ?? ""}〜${e.end ?? ""} ›`}</Row></button>)}
        <div className="mt-2 flex flex-wrap gap-2">{BLOCKS.filter((b) => !s.events.some((e) => e.title === b[0])).map(([title, category, start, end]) => <Btn key={title} onClick={() => open(<EventEditor event={newEvent({ title, category, start, end, repeat: { unit: "week", every: 1, days: category === "work" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6] } })} />)}>＋ {title}</Btn>)}</div>
        <button type="button" className="mt-3 block w-full" onClick={() => open(<FormSheet<S> title="ToDoを置いてよい時間" value={s.settings} fields={[{ k: "weekdayFrom", label: "平日の開始", type: "time", required: true }, { k: "weekdayTo", label: "平日の終了", type: "time", required: true }, { k: "weekendFrom", label: "土日の開始", type: "time", required: true }, { k: "weekendTo", label: "土日の終了", type: "time", required: true }, { k: "dailyLimit", label: "1日に置くToDoの上限", type: "num", unit: "分", min: 15, max: 720, required: true }]} onSave={(x) => put(x)} />)}>
          <Row label="ToDoを置いてよい時間">平日 {s.settings.weekdayFrom}〜{s.settings.weekdayTo} ›</Row><Row label="土日">{s.settings.weekendFrom}〜{s.settings.weekendTo}</Row><Row label="1日の上限">{s.settings.dailyLimit}分</Row></button>
        <button type="button" className="block w-full" onClick={() => open(<FormSheet<S> title="停滞の警告" value={s.settings} fields={[{ k: "staleDays", label: "何日進んでいなければ警告するか", type: "num", unit: "日", min: 1, max: 365, required: true }]} onSave={(x) => put({ staleDays: x.staleDays })} />)}><Row label="停滞の警告">{s.settings.staleDays}日 ›</Row></button>
      </Card>
      <Card title="バックアップ">
        <p className="mb-3 text-sm text-sub">書き出したファイルには資産や家族の情報がそのまま入ります。人に送らず、自分だけが見られる場所に保存してください。</p>
        <div className="space-y-2"><Btn kind="gold" className="w-full" onClick={() => void save(`life-command-2027-${today()}.json`, exportBackup, "application/json")}>バックアップを書き出す(JSON)</Btn><RestoreButton>バックアップから復元</RestoreButton></div>
        <h3 className="mt-4 mb-2 text-sm text-sub">CSVで書き出す</h3><div className="flex flex-wrap gap-2">{(Object.keys(CSV_KINDS) as (keyof typeof CSV_KINDS)[]).map((k) => <Btn key={k} onClick={() => void save(`life-command-2027-${k}-${today()}.csv`, () => csvOf(s, k), "text/csv")}>{CSV_KINDS[k]}</Btn>)}</div>
        <p role="status" className="mt-2 min-h-5 text-sm text-good">{msg}</p>
        {copies.length > 0 && <><h3 className="mt-2 text-sm text-sub">自動で退避したデータ</h3>{copies.map((c) => <button key={c.id} type="button" className="block min-h-11 w-full" onClick={() => open(<ConfirmRestore state={c.state} photos={c.photos} />)}><Row label={new Date(c.at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}>{c.reason} ›</Row></button>)}</>}
      </Card>
      <Card title="旧データの保管">
        <p className="mb-3 text-sm text-sub">以前のLIFE COMMANDのデータを、変換せず元のまま保管します。いつでも取り出せます。</p>
        <input ref={arch} type="file" accept="application/json,.json,.txt,.csv" hidden aria-label="旧データのファイル" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((raw) => { update((d) => { d.archives.push({ id: newId(), name: f.name, date: today(), raw }); }); }, () => setMsg("旧データを読み込めませんでした。")); }} />
        <Btn className="w-full" onClick={() => arch.current?.click()}>旧データを保管する</Btn>
        {s.archives.map((a) => <button key={a.id} type="button" className="block min-h-11 w-full" onClick={() => open(<Sheet title={a.name} footer={<Btn kind="gold" className="flex-1" onClick={() => void save(a.name, () => a.raw, "text/plain")}>元のファイルを取り出す</Btn>}><Row label="保管した日">{fmt(a.date)}</Row><Row label="大きさ">{a.raw.length.toLocaleString()}文字</Row></Sheet>)}><Row label={a.name}>{fmt(a.date)} ›</Row></button>)}
      </Card>
      <Card title="保存先">
        <Row label="この端末">{v.save === "error" ? <span className="text-bad">保存できていません</span> : v.save === "saving" ? "保存中…" : <span className="text-good">✓ 自動保存済み</span>}</Row>
        <Row label="クラウド同期">{!cloudEnabled ? "使っていません(外部送信なし)" : <span className={cx(v.cloud === "error" && "text-bad")}>{{ off: "", synced: "✓ 同期済み", syncing: "同期中…", pending: "未同期の変更あり", error: "同期できていません" }[v.cloud]}</span>}</Row>
        {!cloudEnabled && <Empty>データはこの端末のこのブラウザだけにあります。機種変更や故障に備え、月に1回は書き出してください。</Empty>}
        {cloudEnabled && <><Row label="アカウント">{v.user?.email}</Row><p className="mt-2 text-xs text-sub">写真はクラウドに送らず、この端末とバックアップだけに保存します。</p><div className="mt-3 flex gap-2"><Btn className="flex-1" onClick={() => void sync()}>今すぐ同期</Btn>
          <Btn kind="danger" className="flex-1" onClick={() => { if (confirm(`${hasUnsynced() ? "【注意】クラウドに未同期の変更があります。このままだと失われます。\n" : ""}ログアウトすると、この端末のデータ・写真・退避データをすべて消します。続けますか?`)) signOutAndWipe().catch((e) => setMsg(`ログアウトできませんでした(${e.message})`)); }}>ログアウト</Btn></div></>}
        <Row label="ビルド">{__BUILD_TIME__}</Row>
        {updateReady && <Btn kind="gold" className="mt-2 w-full" onClick={updateReady}>新しい版に更新</Btn>}
      </Card>
    </div>
  );
}
