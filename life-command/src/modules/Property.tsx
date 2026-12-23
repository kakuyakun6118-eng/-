import { useEffect, useRef, useState } from "react";
import { deletePhoto, getPhoto, putPhoto } from "../lib/db";
import { fmt, today } from "../lib/date";
import { newId, propertyCash, yen } from "../lib/logic";
import { update, useApp } from "../lib/store";
import type { Property } from "../lib/types";
import { Badge, Bar, Btn, Card, cx, Empty, FormSheet, Row, Sheet, useSheet, type FieldDef } from "../ui/kit";
import { touch } from "../screens/GoalDetail";

const OCC = { preparing: "準備中", recruiting: "募集中", contracted: "契約済み", occupied: "入居中", vacant: "空室" };
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); // 描き直すので撮影位置などの情報も消える
  bmp.close();
  return c.toDataURL("image/jpeg", 0.8);
}
function Photo({ id, caption, className }: { id: string; caption: string; className?: string }) {
  const [src, setSrc] = useState<string | null | undefined>();
  useEffect(() => { let on = true; getPhoto(id).then((d) => on && setSrc(d ?? null), () => on && setSrc(null)); return () => { on = false; }; }, [id]);
  return src ? <img src={src} alt={caption || "物件の写真"} className={cx("object-cover", className)} /> : <span className={cx("grid place-items-center bg-raise p-1 text-center text-xs text-sub", className)}>{src === null ? "この端末に写真がありません" : ""}</span>;
}

export function PropertyModule({ goalId }: { goalId: string }) {
  const s = useApp();
  const { open, close } = useSheet();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const p = s.property, cash = propertyCash(s);
  const put = (f: (x: Property) => void) => { update((d) => f(d.property)); touch(goalId, () => {}); };
  const edit = (title: string, fields: FieldDef<Property>[]) => open(<FormSheet<Property> title={title} value={p} fields={fields} onSave={(v) => put((d) => { for (const f of fields) (d as unknown as Record<string, unknown>)[f.k] = v[f.k]; })} />);
  type E = Property["estimates"][number]; type C = Property["costs"][number]; type M = Property["monthlyCosts"][number]; type Ph = Property["photos"][number];
  const list = <T extends { id: string }>(k: "estimates" | "costs" | "monthlyCosts", title: string, blank: Omit<T, "id">, fields: FieldDef<T>[], item: T | null) =>
    open(<FormSheet<T> title={title} value={item ?? ({ id: newId(), ...blank } as T)} fields={fields}
      onSave={(v) => put((d) => { const a = d[k] as unknown as T[]; const i = a.findIndex((x) => x.id === v.id); if (i < 0) a.push(v); else a[i] = v; if (k === "estimates" && (v as unknown as E).chosen) for (const x of d.estimates) x.chosen = x.id === v.id; })}
      onDelete={item ? () => put((d) => { (d as unknown as Record<string, { id: string }[]>)[k] = (d[k] as { id: string }[]).filter((x) => x.id !== item.id); }) : undefined} />);
  const est = (x: E | null) => list<E>("estimates", "見積もり", { vendor: "", amount: null, days: null, content: "", chosen: false, memo: "" }, [{ k: "vendor", label: "業者名", required: true }, { k: "amount", label: "見積額", type: "num", unit: "円" }, { k: "days", label: "工期", type: "num", unit: "日" }, { k: "content", label: "施工内容", type: "long" }, { k: "chosen", label: "この業者に決定", type: "bool" }, { k: "memo", label: "メモ", type: "long" }], x);
  const cost = (x: C | null) => list<C>("costs", "かかった費用", { date: today(), name: "", amount: null as unknown as number }, [{ k: "date", label: "日付", type: "date", required: true }, { k: "name", label: "内容", required: true }, { k: "amount", label: "金額", type: "num", unit: "円", required: true }], x);
  const mon = (x: M | null) => list<M>("monthlyCosts", "毎月の費用", { name: "", amount: null as unknown as number }, [{ k: "name", label: "内容", required: true, hint: "管理費、保険、税金の月割り、修繕の積立など" }, { k: "amount", label: "月額", type: "num", unit: "円", required: true }], x);
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setMsg("写真を保存しています…");
    let ng = 0;
    for (const f of Array.from(files)) try { const id = newId(); await putPhoto(id, await shrink(f)); put((d) => { d.photos.push({ id, caption: "", date: today() }); }); } catch { ng++; }
    setMsg(ng ? `${ng}枚は保存できませんでした(読めない形式か、容量不足です)。` : "");
  };
  return <>
    <Card title="賃貸の収支" action={<Btn kind="text" onClick={() => edit("賃貸の条件", [{ k: "targetRent", label: "目標家賃", type: "num", unit: "円/月" }, { k: "askRent", label: "募集家賃", type: "num", unit: "円/月" }, { k: "contractRent", label: "契約家賃", type: "num", unit: "円/月" }, { k: "rentStart", label: "賃貸開始日", type: "date" }, { k: "occupancy", label: "入居状況", type: "select", required: true, options: Object.entries(OCC) }, { k: "incomeOwner", label: "収益の帰属", hint: "所有者との合意内容を記録します。" }])}>編集</Btn>}>
      <Row label="目標家賃">{yen(p.targetRent)}</Row><Row label="募集家賃">{yen(p.askRent)}</Row><Row label="契約家賃">{yen(p.contractRent)}</Row><Row label="毎月の費用">{cash.costsEntered ? `−${yen(cash.costs)}` : "未入力"}</Row>
      <Row label="月間キャッシュフロー"><b className={cx("text-base", cash.cashflow !== null && (cash.cashflow < 0 ? "text-bad" : "text-good"))}>{cash.cashflow === null ? "契約家賃が未入力" : yen(cash.cashflow)}</b>{cash.cashflow !== null && !cash.costsEntered && <span className="block text-xs text-warn">費用が未入力のため家賃と同額です</span>}</Row>
      <Row label="賃貸開始日">{fmt(p.rentStart)}</Row><Row label="入居状況">{OCC[p.occupancy]}</Row><Row label="収益の帰属">{p.incomeOwner || "未確認"}</Row>
      <p className="mt-2 text-xs text-sub">この物件は総資産には自動で加算しません。</p>
      <div className="mt-3 flex items-center justify-between"><h3 className="text-sm text-sub">毎月の費用</h3><Btn kind="text" onClick={() => mon(null)}>＋ 費用</Btn></div>
      {p.monthlyCosts.map((x) => <button key={x.id} type="button" className="block w-full" onClick={() => mon(x)}><Row label={x.name}>{yen(x.amount)}</Row></button>)}
    </Card>
    <Card title="リフォーム" action={<Btn kind="text" onClick={() => edit("物件・リフォーム", [{ k: "location", label: "所在地" }, { k: "owner", label: "所有者" }, { k: "clearance", label: "家財整理の進捗", type: "num", unit: "%", max: 100, required: true }, { k: "budget", label: "リフォーム予算", type: "num", unit: "円" }, { k: "workStart", label: "着工日", type: "date" }, { k: "workEnd", label: "完成(予定)日", type: "date" }, { k: "memo", label: "メモ", type: "long" }])}>編集</Btn>}>
      <div className="mb-3"><p className="mb-1 flex justify-between text-sm"><span>家財整理</span><span className="tabular-nums">{p.clearance}%</span></p><Bar label="家財整理の進捗" ratio={p.clearance / 100} /></div>
      <Row label="所在地">{p.location || "未入力"}</Row><Row label="所有者">{p.owner || "未入力"}</Row><Row label="予算">{yen(p.budget)}</Row><Row label="実績費用">{p.costs.length ? yen(cash.spent) : "未入力"}</Row>
      {p.budget !== null && p.costs.length > 0 && <Row label="予算の残り"><span className={cx(cash.spent > p.budget && "text-bad")}>{yen(p.budget - cash.spent)}</span></Row>}
      <Row label="工事期間">{p.workStart || p.workEnd ? `${fmt(p.workStart)}〜${fmt(p.workEnd)}` : "未設定"}</Row>{p.memo && <p className="mt-2 whitespace-pre-wrap text-sm">{p.memo}</p>}
      <div className="mt-3 flex items-center justify-between"><h3 className="text-sm text-sub">かかった費用</h3><Btn kind="text" onClick={() => cost(null)}>＋ 費用</Btn></div>
      {p.costs.map((x) => <button key={x.id} type="button" className="block w-full" onClick={() => cost(x)}><Row label={`${fmt(x.date)} ${x.name}`}>{yen(x.amount)}</Row></button>)}
    </Card>
    <Card title="業者の見積もり" action={<Btn kind="text" onClick={() => est(null)}>＋ 追加</Btn>}>
      {!p.estimates.length && <Empty>複数の業者から取ると比べられます。</Empty>}
      {[...p.estimates].sort((a, b) => (a.amount ?? Infinity) - (b.amount ?? Infinity)).map((x) => <button key={x.id} type="button" onClick={() => est(x)} className="block w-full border-b border-line py-2.5 text-left last:border-0"><span className="flex justify-between gap-3 text-[15px]"><span>{x.vendor} {x.chosen && <Badge tone="good">✓ 決定</Badge>}</span><b className="shrink-0 tabular-nums">{yen(x.amount)}</b></span><span className="block text-sm text-sub">工期 {x.days === null ? "未確認" : `${x.days}日`}{x.content && ` ・ ${x.content}`}</span></button>)}
    </Card>
    <Card title={`写真　${p.photos.length}枚`} action={<Btn kind="text" onClick={() => file.current?.click()}>＋ 追加</Btn>}>
      <input ref={file} type="file" accept="image/*" multiple hidden aria-label="写真を選ぶ" onChange={(e) => { void addPhotos(e.target.files).finally(() => { if (file.current) file.current.value = ""; }); }} />
      <p role="status" className="text-sm text-sub">{msg}</p>{!p.photos.length && !msg && <Empty>修繕箇所や募集用の写真を残せます。</Empty>}
      <div className="grid grid-cols-3 gap-2">{p.photos.map((x) => <button key={x.id} type="button" aria-label={`写真 ${x.caption || fmt(x.date)}`} className="overflow-hidden rounded-lg" onClick={() => open(<Sheet title={fmt(x.date)}><Photo id={x.id} caption={x.caption} className="min-h-40 w-full rounded-lg object-contain!" /><p className="my-3 text-sm">{x.caption}</p><Btn className="w-full" onClick={() => { close(); open(<FormSheet<Ph> title="写真の説明" value={x} fields={[{ k: "caption", label: "説明" }, { k: "date", label: "日付", type: "date", required: true }]} onSave={(v) => put((d) => { d.photos = d.photos.map((y) => (y.id === x.id ? v : y)); })} onDelete={() => { put((d) => { d.photos = d.photos.filter((y) => y.id !== x.id); }); void deletePhoto(x.id); }} />); }}>説明の編集・削除</Btn></Sheet>)}><Photo id={x.id} caption={x.caption} className="aspect-square w-full" /></button>)}</div>
    </Card>
  </>;
}
