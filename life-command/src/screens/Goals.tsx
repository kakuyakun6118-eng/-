import { fmt, today } from "../lib/date";
import { actionProgress, goalCounts, goalWarnings, nextAction, outcome, pct, yen } from "../lib/logic";
import { useApp } from "../lib/store";
import { GoalEditor, newGoal, OutcomeBadge, REWARD_STATUS, RewardEditor } from "../ui/editors";
import { Badge, Bar, Btn, cx, Empty, useSheet } from "../ui/kit";

export function Goals({ go }: { go: (h: string) => void }) {
  const s = useApp();
  const { open } = useSheet();
  const now = today();
  const warns = goalWarnings(s, now);
  return (
    <div className="space-y-7">
      <h1 className="pt-2 text-2xl font-semibold">{s.year}年の目標</h1>
      {(["must", "stretch"] as const).map((kind) => { const c = goalCounts(s, kind, now), name = kind === "must" ? "必達目標" : "努力目標"; return (
        <section key={kind} aria-label={name} className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="font-semibold text-gold">{name}　<span className="tabular-nums text-ink">{c.done}/{c.total}</span> <span className="text-sm font-normal text-sub">達成率 {c.ratio === null ? "—" : pct(c.ratio)}</span></h2>
            <Btn kind="text" label={`${name}を追加`} onClick={() => open(<GoalEditor goal={newGoal({ kind })} />)}>＋ 追加</Btn></div>
          {!c.total && <Empty>まだ登録がありません。</Empty>}
          {s.goals.filter((g) => g.kind === kind).map((g) => { const o = outcome(s, g, now), p = actionProgress(s, g), n = nextAction(s, g.id), w = warns.filter((x) => x.goalId === g.id); return (
            <button key={g.id} type="button" onClick={() => go(`goals/${g.id}`)} className="block w-full rounded-2xl border border-line bg-card p-4 text-left">
              <span className="flex items-start justify-between gap-3"><span className="min-w-0 font-medium leading-snug">{g.title}</span><OutcomeBadge state={o.state} /></span>
              <span className="mt-1 block text-xs text-sub">{o.text}{g.deadline && ` ・ 期限 ${fmt(g.deadline)}${g.provisional ? "(暫定)" : ""}`}</span>
              <span className="mt-3 flex items-center gap-3"><span className="flex-1"><Bar label={`${g.title} の行動進捗`} ratio={p.ratio} tone={o.state === "achieved" ? "good" : "gold"} /></span><span className="text-xs tabular-nums text-sub">行動 {p.ratio === null ? "—" : pct(p.ratio)}</span></span>
              {o.state !== "achieved" && n && <span className="mt-2 block text-sm"><span className="text-gold">次 </span>{n.title}</span>}
              {w.map((x) => <span key={x.kind} className={cx("mt-1 block text-xs", x.kind === "late" ? "text-bad" : "text-warn")}>⚠ {x.text}</span>)}
            </button>); })}
        </section>); })}
      <section aria-label="ご褒美" className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-gold">ご褒美</h2><Btn kind="text" label="ご褒美を追加" onClick={() => open(<RewardEditor reward={null} />)}>＋ 追加</Btn></div>
        {!s.rewards.length && <Empty>まだ登録がありません。</Empty>}
        {s.rewards.map((r) => { const links = s.goals.filter((g) => r.goalIds.includes(g.id)), ok = links.filter((g) => outcome(s, g, now).state === "achieved").length; return (
          <button key={r.id} type="button" onClick={() => open(<RewardEditor reward={r} />)} className="block w-full rounded-2xl border border-line bg-card p-4 text-left">
            <span className="flex items-start justify-between gap-3"><span className="font-medium">{r.title}</span><Badge tone={r.status === "done" ? "good" : r.status === "booked" ? "gold" : "sub"}>{REWARD_STATUS[r.status]}</Badge></span>
            <span className="mt-1 block text-sm text-sub">予算 {yen(r.budget)} ・ 時期 {r.timing || "未設定"}</span>
            <span className="mt-1 block text-sm">{r.condition ? `条件: ${r.condition}` : "条件は未設定"}</span>
            {links.length > 0 && <span className={cx("mt-1 block text-sm", ok === links.length ? "text-good" : "text-sub")}>関連目標 {ok}/{links.length} 達成</span>}
            {r.medical && <span className="mt-1 block text-xs text-sub">必要な治療は、目標の達成にかかわらず受けられます。</span>}
          </button>); })}
      </section>
    </div>
  );
}
