import { fmt, fmtMonth, today } from "../lib/date";
import { assetSummary, effectiveValue, holdingGap, newId, pct, signedYen, takeSnapshot, yen } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { AssetItem, Holding, Snapshot } from "../lib/types";
import { CLS_COLOR, Donut, Line } from "../ui/charts";
import { Badge, Bar, Btn, Card, cx, Empty, FormSheet, Row, useSheet, type FieldDef } from "../ui/kit";

const CLS: Record<AssetItem["cls"], string> = { jp: "国内株式", us: "米国株式", fund: "投資信託", sweep: "証券口座の預り金", employer: "会社持株", estate: "不動産", cash: "現預金", other: "その他" };
type AF = AssetItem & { ov: string | null };
export function Assets() {
  const s = useApp();
  const { open } = useSheet();
  const a = assetSummary(s);
  const goals = s.goals.filter((g) => g.module === "assets" && g.targetAmount).sort((x, y) => x.targetAmount! - y.targetAmount!);
  const unknown = s.assets.filter((x) => x.overlap?.state === "unknown");
  const name = (id: string) => s.assets.find((x) => x.id === id)?.name ?? "削除済みの資産";
  const setOverlap = (id: string, state: "included" | "separate" | "unknown") => update((d) => { d.assets.find((x) => x.id === id)!.overlap!.state = state; });
  const editAsset = (x: AssetItem | null) => {
    const base: AssetItem = x ?? { id: newId(), name: "", cls: "cash", value: null as unknown as number, pnl: null, asOf: today(), note: "" };
    const fields: FieldDef<AF>[] = [{ k: "name", label: "名称", required: true }, { k: "cls", label: "区分", type: "select", required: true, options: Object.entries(CLS) }, { k: "value", label: "評価額", type: "num", unit: "円", required: true, hint: "本人の持分だけを、評価損益を反映したあとの額で入れます。" },
      { k: "pnl", label: "評価損益(不明なら空欄)", type: "num", unit: "円", min: -1e12 }, { k: "asOf", label: "いつ時点の額か", type: "date" }, { k: "ov", label: "この額に残高が含まれている資産", type: "select", options: s.assets.filter((y) => y.id !== base.id).map((y) => [y.id, y.name]) }, { k: "note", label: "メモ", type: "long" }];
    open(<FormSheet<AF> title={x ? "資産を更新" : "資産を追加"} value={{ ...base, ov: x?.overlap && x.overlap.state !== "separate" ? x.overlap.itemId : null }} fields={fields}
      onSave={({ ov, ...v }) => update((d) => {
        if (!ov) { if (v.overlap) v.overlap.state = "separate"; } else if (v.overlap?.itemId !== ov || v.overlap.state === "separate") v.overlap = { itemId: ov, state: "included" };
        const i = d.assets.findIndex((y) => y.id === v.id); if (i < 0) d.assets.push(v); else d.assets[i] = v;
      })}
      onDelete={x ? () => update((d) => { d.assets = d.assets.filter((y) => y.id !== x.id); d.holdings = d.holdings.filter((h) => h.assetId !== x.id); for (const y of d.assets) if (y.overlap?.itemId === x.id) delete y.overlap; }) : undefined} deleteNote="この資産と、ひもづく保有銘柄を削除しますか?" />);
  };
  const editHolding = (assetId: string, h: Holding | null) => open(<FormSheet<Holding> title={h ? "保有銘柄を更新" : "保有銘柄を追加"} value={h ?? { id: newId(), assetId, name: "", code: "", qty: null, cost: null, price: null, value: null, costTotal: null, account: "未確認", asOf: today(), note: "" }}
    fields={[{ k: "name", label: "銘柄名", required: true }, { k: "code", label: "コード" }, { k: "qty", label: "株数・口数", type: "num" }, { k: "cost", label: "取得単価", type: "num" }, { k: "price", label: "株価", type: "num" }, { k: "value", label: "評価額", type: "num", unit: "円", hint: "空欄のまま株数と株価を入れると計算します。" }, { k: "costTotal", label: "取得総額", type: "num", unit: "円" }, { k: "account", label: "口座区分" }, { k: "asOf", label: "いつ時点か", type: "date" }, { k: "note", label: "メモ", type: "long" }]}
    onSave={(v) => update((d) => { if (h && v.price !== h.price && v.value === h.value) v.value = null; if (h && (v.cost !== h.cost || v.qty !== h.qty) && v.costTotal === h.costTotal) v.costTotal = null;
      if (v.value === null && v.qty !== null && v.price !== null && assetIsYen(v)) v.value = Math.round(v.qty * v.price); if (v.costTotal === null && v.qty !== null && v.cost !== null) v.costTotal = Math.round(v.qty * v.cost);
      const i = d.holdings.findIndex((y) => y.id === v.id); if (i < 0) d.holdings.push(v); else d.holdings[i] = v; })}
    onDelete={h ? () => update((d) => { d.holdings = d.holdings.filter((y) => y.id !== h.id); }) : undefined} />);
  const assetIsYen = (h: Holding) => s.assets.find((x) => x.id === h.assetId)?.cls === "jp"; // 外貨や基準価額は単純な掛け算にならない
  return <>
    <Card title={`総資産${a.provisional ? "(暫定)" : ""}`}>
      <p className="text-[34px] font-semibold leading-tight tabular-nums">{a.entered ? yen(a.total) : "未入力"}</p>
      <p className="mt-1 text-sm text-sub">評価損益 <span className={cx(a.pnl < 0 ? "text-bad" : "text-good")}>{signedYen(a.pnl)}</span>{a.pnlUnknown > 0 && `(ほか${a.pnlUnknown}件は不明)`}</p>
      <p className="mt-1 text-xs text-sub">評価損益は評価額に反映済みのため、合計からは引いていません。</p>
      {goals.map((g) => <div key={g.id} className="mt-4"><div className="mb-1.5 flex justify-between text-sm"><span>{g.kind === "must" ? "必達" : "努力"} {(g.targetAmount! / 10000).toLocaleString()}万円まで <b className="tabular-nums">{yen(Math.max(0, g.targetAmount! - a.total))}</b></span><span className="tabular-nums">{pct(Math.min(1, a.total / g.targetAmount!))}</span></div><Bar label={`${yen(g.targetAmount)}の達成率`} ratio={a.total / g.targetAmount!} tone={a.minTotal >= g.targetAmount! ? "good" : "gold"} /></div>)}
    </Card>
    {unknown.map((x) => <Card key={x.id} className="border-warn" title="確認してください">
      <p className="text-[15px]">「{x.name}」の {yen(x.value)} に、「{name(x.overlap!.itemId)}」の残高は含まれていますか?</p><p className="mt-1 text-sm text-sub">含まれている場合、総資産は {yen(a.minTotal)} になります。</p>
      <div className="mt-3 flex gap-2"><Btn className="flex-1" onClick={() => setOverlap(x.id, "included")}>含まれている</Btn><Btn className="flex-1" onClick={() => setOverlap(x.id, "separate")}>別々の残高</Btn></div></Card>)}
    <Card title="資産の内訳" action={<Btn kind="text" onClick={() => editAsset(null)}>＋ 追加</Btn>}>
      <Donut center={yen(a.total)} parts={s.assets.map((x) => ({ id: x.id, name: x.name, value: effectiveValue(s, x), color: CLS_COLOR[x.cls] }))} />
      <p className="mt-4 mb-1 text-xs text-sub">タップして評価額を更新</p>
      {!s.assets.length && <Empty>資産を追加してください。</Empty>}
      {s.assets.map((x) => <button key={x.id} type="button" onClick={() => editAsset(x)} className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-line py-2 text-left last:border-0">
        <span className="min-w-0 text-[15px]">{x.name}<span className="block text-xs text-sub">{x.asOf ? `${fmt(x.asOf)}時点` : "記録日は未確認"}{x.note && ` ・ ${x.note}`}</span></span>
        <span className="shrink-0 text-right tabular-nums">{yen(x.value)}{x.cls !== "cash" && x.cls !== "sweep" && <span className={cx("block text-xs", x.pnl === null ? "text-sub" : x.pnl < 0 ? "text-bad" : "text-good")}>{signedYen(x.pnl)}</span>}{x.overlap?.state === "included" && <span className="block text-xs text-sub">うち重複を除き {yen(effectiveValue(s, x))}</span>}</span></button>)}
      {s.assets.filter((x) => x.overlap && x.overlap.state !== "unknown").map((x) => <Btn key={x.id} kind="text" onClick={() => setOverlap(x.id, "unknown")}>「{x.name}」の重複確認をやり直す</Btn>)}
    </Card>
    <Card title="月次の推移" action={<Btn kind="text" onClick={() => update((d) => takeSnapshot(d, today()))} disabled={!a.entered}>今月分を記録</Btn>}>
      <Line label="総資産の月次推移" points={s.snapshots.map((x) => ({ label: `${+x.month.slice(5)}月`, value: x.total }))} goals={goals.map((g) => ({ value: g.targetAmount!, label: `目標 ${g.targetAmount! / 10000}万` }))} format={(n) => `${Math.round(n / 1000) / 10}万`} />
      {s.snapshots.map((x) => <button key={x.month} type="button" className="block w-full" onClick={() => open(<FormSheet<Snapshot> title={fmtMonth(x.month)} value={x} fields={[{ k: "total", label: "総資産", type: "num", unit: "円", required: true }, { k: "date", label: "記録日", type: "date", required: true }, { k: "provisional", label: "暫定値", type: "bool" }]} onSave={(v) => update((d) => { d.snapshots = d.snapshots.map((y) => (y.month === x.month ? v : y)); })} onDelete={() => update((d) => { d.snapshots = d.snapshots.filter((y) => y.month !== x.month); })} />)}><Row label={fmtMonth(x.month)}>{yen(x.total)} {x.provisional && <Badge tone="sub">暫定</Badge>}</Row></button>)}
    </Card>
    {s.assets.filter((x) => ["jp", "us", "fund"].includes(x.cls)).map((x) => { const list = s.holdings.filter((h) => h.assetId === x.id), gap = holdingGap(s, x.id); return (
      <Card key={x.id} title={`${x.name}の保有一覧`} action={<Btn kind="text" onClick={() => editHolding(x.id, null)}>＋ 追加</Btn>}>
        {!list.length && <Empty>個別の銘柄はあとから登録できます。</Empty>}
        {list.map((h) => { const pnl = h.value !== null && h.costTotal !== null ? h.value - h.costTotal : null; return <button key={h.id} type="button" onClick={() => editHolding(x.id, h)} className="flex w-full items-start justify-between gap-3 border-b border-line py-2.5 text-left">
          <span className="min-w-0 text-[15px]">{h.name} <span className="text-xs text-sub">{h.code}</span><span className="block text-xs text-sub">{h.qty === null ? "数量未確認" : `${h.qty.toLocaleString()}株`} ・ 取得 {h.cost === null ? "単価未確認" : yen(h.cost)}</span><span className="block text-xs text-sub">口座: {h.account || "未確認"}</span></span>
          <span className="shrink-0 text-right text-sm tabular-nums">{yen(h.value)}<span className={cx("block text-xs", pnl === null ? "text-sub" : pnl < 0 ? "text-bad" : "text-good")}>{signedYen(pnl)}{pnl !== null && h.costTotal ? ` (${((pnl / h.costTotal) * 100).toFixed(2)}%)` : ""}</span>{h.costDerived && <span className="block text-xs text-sub">取得額は逆算値</span>}</span></button>; })}
        {gap && <div className="mt-2"><Row label="銘柄の評価額合計">{yen(gap.sum)}</Row><Row label="取得総額">{yen(gap.cost)}</Row><Row label="総資産に使う評価額">{yen(x.value)}</Row>{gap.gap !== 0 && <><Row label="差額(未照合)"><span className="text-warn">{signedYen(gap.gap)}</span></Row><p className="mt-1 text-xs text-sub">評価時点の違いによる差です。総資産には区分の評価額だけを使い、銘柄の合計は足していません。</p></>}</div>}
      </Card>); })}
  </>;
}
