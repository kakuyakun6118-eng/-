import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { signIn } from "./lib/cloud";
import { loadSaved } from "./lib/db";
import { today } from "./lib/date";
import { boot, resolveConflict, startEmpty, useView } from "./lib/store";
import { GoalDetail } from "./screens/GoalDetail";
import { Goals } from "./screens/Goals";
import { Home } from "./screens/Home";
import { Schedule } from "./screens/Schedule";
import { RestoreButton, Settings } from "./screens/Settings";
import { TodoScreen } from "./screens/TodoScreen";
import { saveFile } from "./ui/files";
import { Btn, cx, SheetHost } from "./ui/kit";

const ICONS: Record<string, ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  goals: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" /></>,
  todo: <><path d="M4 6.5l1.8 1.8L9 5M4 15.5l1.8 1.8L9 14" /><path d="M12.5 7H20M12.5 16H20" /></>,
  schedule: <><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
};
const TABS = [["home", "ホーム"], ["goals", "目標"], ["todo", "ToDo"], ["schedule", "予定"]] as const;
const Ico = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>;
const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, "")) || "home";

const Center = ({ children }: { children: ReactNode }) => <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-6 py-10">{children}</main>;
const Logo = () => <div className="text-center"><p className="serif text-3xl tracking-[0.15em] text-gold">LIFE COMMAND</p><p className="mt-1 tracking-[0.4em] text-sub">2027</p></div>;

function SignIn() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  return <Center><Logo /><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setBusy(true); setErr(""); signIn(email.trim(), pw).then(() => location.reload(), (x) => { setErr(x.message); setBusy(false); }); }}>
    <label className="block text-sm text-sub">メールアドレス<input className="input mt-1" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    <label className="block text-sm text-sub">パスワード<input className="input mt-1" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
    {err && <p role="alert" className="text-sm text-bad">{err}</p>}<Btn type="submit" kind="gold" className="w-full" disabled={busy}>{busy ? "確認中…" : "ログイン"}</Btn></form></Center>;
}
function First() {
  return <Center><Logo /><p className="text-sm leading-relaxed text-sub">お手元の初期データファイル(JSON)を選ぶと、目標やToDoがまとめて登録されます。ファイルの内容はこの端末に保存され、ほかの人からは見えません。</p>
    <RestoreButton kind="gold" first>初期データを読み込む</RestoreButton><Btn onClick={startEmpty}>空の状態から始める</Btn></Center>;
}
function Conflict() {
  const v = useView();
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = (x: "device" | "cloud") => { setBusy(true); setErr(""); resolveConflict(x).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  return <Center><h1 className="text-xl font-semibold">どちらのデータを使いますか?</h1><p className="text-sm text-sub">この端末とクラウドの両方に、別々のデータがあります。選ばなかったほうも、この端末の「自動で退避したデータ」に残します。</p>
    <p className="text-sm">この端末: ToDo {v.state.todos.length}件 ・ 完了 {v.state.todos.filter((t) => t.done).length}件</p>{err && <p role="alert" className="text-sm text-bad">{err}</p>}
    <Btn kind="gold" disabled={busy} onClick={() => go("device")}>この端末のデータを使う</Btn><Btn disabled={busy} onClick={() => go("cloud")}>クラウドのデータを使う</Btn></Center>;
}

export function App({ updateReady }: { updateReady: (() => void) | null }) {
  const v = useView();
  const [route, setRoute] = useState(read);
  const [, tick] = useState(0);
  useEffect(() => { void boot(); }, []);
  useEffect(() => {
    const f = () => setRoute(read());
    addEventListener("hashchange", f);
    // 日付が変わったまま開きっぱなしでも「今日」を更新する
    const re = () => tick((n) => n + 1);
    const t = setInterval(re, 60000);
    document.addEventListener("visibilitychange", re);
    return () => { removeEventListener("hashchange", f); clearInterval(t); document.removeEventListener("visibilitychange", re); };
  }, []);
  const mode = v.state.settings.mode;
  useEffect(() => { document.documentElement.dataset.mode = mode; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "light" ? "#f5f3ee" : "#0b0b0b"); }, [mode]);
  useLayoutEffect(() => { scrollTo(0, 0); }, [route]);
  const go = (h: string) => { location.hash = `/${h}`; };

  if (v.phase === "loading") return <Center><Logo /></Center>;
  if (v.phase === "signin") return <SignIn />;
  if (v.phase === "broken") return <Center><Logo /><p role="alert" className="text-sm">{v.message}</p><Btn kind="gold" onClick={() => location.reload()}>開き直す</Btn>
    <Btn onClick={() => void loadSaved().then(async (s) => { if (s) await saveFile(`life-command-2027-rescue-${today()}.json`, JSON.stringify({ app: "life-command-2027", state: s.state, photos: {} }), "application/json"); else alert("この端末に保存データはありません。"); }).catch((e) => alert(`読み出せませんでした(${e})`))}>保存データをそのまま書き出す</Btn></Center>;
  if (v.phase === "first") return <SheetHost><First /></SheetHost>;
  if (v.conflict) return <Conflict />;

  const [tab, id] = route.split("/");
  return (
    <SheetHost>
      <div className="mx-auto max-w-2xl px-4 pt-[env(safe-area-inset-top)] pb-[calc(84px+env(safe-area-inset-bottom))]">
        <div className="flex h-12 items-center justify-between"><span className="text-xs tracking-[0.2em] text-sub">LIFE COMMAND {v.state.year}</span>
          <button type="button" aria-label="設定" onClick={() => go("settings")} className="relative -mr-2 grid size-11 place-items-center text-sub"><Ico><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Ico>{(updateReady || v.save === "error" || v.cloud === "error") && <span className="absolute right-2 top-2 size-2 rounded-full bg-warn" />}</button></div>
        {v.message && <p role="alert" className="mb-3 rounded-xl border border-bad p-3 text-sm text-bad">{v.message}</p>}
        <main>{tab === "goals" ? (id ? <GoalDetail key={id} id={id} go={go} /> : <Goals go={go} />) : tab === "todo" ? <TodoScreen /> : tab === "schedule" ? <Schedule /> : tab === "settings" ? <Settings go={go} updateReady={updateReady} /> : <Home go={go} />}</main>
      </div>
      <nav aria-label="メイン" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]"><div className="mx-auto flex max-w-2xl">
        {TABS.map(([k, t]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => go(k)} className={cx("flex min-h-15 flex-1 flex-col items-center justify-center gap-0.5 text-xs", tab === k ? "font-semibold text-gold" : "text-sub")}><Ico>{ICONS[k]}</Ico>{t}</button>)}</div></nav>
    </SheetHost>
  );
}
