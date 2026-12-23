import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-card p-4", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-gold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
type BtnProps = { children: ReactNode; onClick?: () => void; kind?: "gold" | "plain" | "danger" | "text"; className?: string; disabled?: boolean; label?: string; type?: "button" | "submit" };
export function Btn({ children, onClick, kind = "plain", className, disabled, label, type = "button" }: BtnProps) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} aria-label={label}
      className={cx("min-h-11 whitespace-nowrap rounded-xl px-4 text-[15px] font-medium",
        kind === "gold" && "bg-gold text-ongold", kind === "plain" && "border border-line bg-raise text-ink",
        kind === "danger" && "border border-bad text-bad", kind === "text" && "-mx-2 -my-2 px-2 text-gold", className)}>
      {children}
    </button>
  );
}
export function Bar({ ratio, tone = "gold", label }: { ratio: number | null; tone?: "gold" | "good" | "warn" | "bad"; label: string }) {
  const v = Math.max(0, Math.min(1, ratio ?? 0));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ratio === null ? undefined : Math.floor(v * 100)}
      className="h-2 overflow-hidden rounded-full bg-raise">
      <div className={cx("h-full rounded-full", { gold: "bg-gold", good: "bg-good", warn: "bg-warn", bad: "bg-bad" }[tone])} style={{ width: `${v * 100}%` }} />
    </div>
  );
}
export function Badge({ tone, children }: { tone: "good" | "warn" | "bad" | "sub" | "gold"; children: ReactNode }) {
  const c = { good: "text-good border-good", warn: "text-warn border-warn", bad: "text-bad border-bad", sub: "text-sub border-line", gold: "text-gold border-gold" }[tone];
  return <span className={cx("inline-block shrink-0 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs", c)}>{children}</span>;
}
export function Segments<T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-xl border border-line bg-card p-1">
      {items.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}
          className={cx("min-h-10 flex-1 whitespace-nowrap rounded-lg px-1 text-sm", k === value ? "bg-gold font-semibold text-ongold" : "text-sub")}>{t}</button>
      ))}
    </div>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-2 text-sm text-sub">{children}</p>;
export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
    <span className="shrink-0 text-sub">{label}</span><span className="min-w-0 break-words text-right tabular-nums">{children}</span>
  </div>
);
export function Check({ done, onToggle, title }: { done: boolean; onToggle: () => void; title: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`${title} を完了`} onClick={onToggle}
      className="-my-2 -ml-2 grid size-11 shrink-0 place-items-center">
      <span className={cx("grid size-6 place-items-center rounded-full border-2", done ? "border-good bg-good text-card" : "border-sub")}>
        {done && <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M3 8.5l3.2 3.2L13 5" /></svg>}
      </span>
    </button>
  );
}

// ---------- 下から出るシート ----------
interface SheetApi { open: (n: ReactNode) => void; close: () => void }
// React 18 は inert を知らないので、属性としてそのまま渡す。
const inert = (on: boolean): object => (on ? { inert: "" } : {});
const Ctx = createContext<SheetApi>({ open: () => {}, close: () => {} });
export const useSheet = () => useContext(Ctx);
export function SheetHost({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<{ id: number; node: ReactNode }[]>([]);
  const n = useRef(0);
  const api = useRef<SheetApi>({
    open: (node) => setStack((s) => [...s, { id: ++n.current, node }]),
    close: () => setStack((s) => s.slice(0, -1)),
  }).current;
  useEffect(() => {
    document.body.style.overflow = stack.length ? "hidden" : "";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && stack.length && api.close();
    const nav = () => setStack([]);
    addEventListener("keydown", esc);
    addEventListener("hashchange", nav);
    return () => { removeEventListener("keydown", esc); removeEventListener("hashchange", nav); };
  }, [stack.length, api]);
  return (
    <Ctx.Provider value={api}>
      <div {...inert(stack.length > 0)}>{children}</div>
      {stack.map((s, i) => (
        <div key={s.id} {...inert(i < stack.length - 1)} className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
          {s.node}
        </div>
      ))}
    </Ctx.Provider>
  );
}
export function Sheet({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const { close } = useSheet();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className="sheet-in flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border border-line bg-card outline-none sm:rounded-3xl">
      <div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-5 pr-2">
        <h2 id={id} className="font-semibold">{title}</h2>
        <button type="button" onClick={close} className="min-h-11 px-3 text-sm text-sub">閉じる</button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      {footer && <div className="flex gap-2 border-t border-line px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
    </div>
  );
}

// ---------- 入力フォーム ----------
export type FieldDef<T> = {
  k: keyof T & string;
  label: string;
  type?: "text" | "long" | "num" | "date" | "month" | "time" | "bool" | "select" | "multi" | "url";
  options?: [string, string][];
  required?: boolean;
  min?: number;
  max?: number;
  hint?: string;
  unit?: string;
  show?: (v: T) => boolean;
};
export function Input<T extends object>({ f, v, set }: { f: FieldDef<T>; v: T; set: (p: Partial<T>) => void }) {
  const id = useId();
  const val = (v as Record<string, unknown>)[f.k];
  const put = (x: unknown) => set({ [f.k]: x } as Partial<T>);
  // 数値は入力途中("12." や空)を壊さないよう文字のまま持つ
  const [raw, setRaw] = useState(val === null || val === undefined ? "" : String(val));
  const seen = useRef(val);
  useEffect(() => {
    if (f.type === "num" && val !== seen.current) { seen.current = val; setRaw(val === null || val === undefined ? "" : String(val)); }
  }, [val, f.type]);
  const label = <label htmlFor={id} className="mb-1 block text-sm text-sub">{f.label}{f.unit && `(${f.unit})`}{f.required && <span className="text-gold"> *</span>}</label>;
  const hint = f.hint && <p className="mt-1 text-xs text-sub">{f.hint}</p>;
  if (f.type === "bool")
    return (
      <div className="py-1">
        <label className="flex min-h-11 items-center gap-3 text-[15px]"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!!val} onChange={(e) => put(e.target.checked)} />{f.label}</label>
        {hint}
      </div>
    );
  if (f.type === "multi") {
    const cur = (val as string[]) ?? [];
    return (
      <fieldset><legend className="mb-1 text-sm text-sub">{f.label}</legend>
        <div className="flex flex-wrap gap-2">{f.options!.map(([k, t]) => {
          const on = cur.includes(k);
          return <button type="button" key={k} aria-pressed={on} onClick={() => put(on ? cur.filter((x) => x !== k) : [...cur, k])}
            className={cx("min-h-10 rounded-lg border px-3 text-left text-sm", on ? "border-gold bg-gold text-ongold" : "border-line bg-raise")}>{t}</button>;
        })}</div>{hint}
      </fieldset>
    );
  }
  return (
    <div className="min-w-0">
      {label}
      {f.type === "long" ? <textarea id={id} rows={3} className="input" value={(val as string) ?? ""} onChange={(e) => put(e.target.value)} />
        : f.type === "select" ? (
          <select id={id} className="input" value={(val as string) ?? ""} onChange={(e) => put(e.target.value || (f.required ? e.target.value : null))}>
            {!f.required && <option value="">なし</option>}
            {f.options!.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        ) : f.type === "num" ? (
          <input id={id} className="input" type="text" inputMode={f.min !== undefined && f.min < 0 ? "text" : "decimal"} value={raw}
            onChange={(e) => {
              const t = e.target.value.normalize("NFKC").replace(/[,\s円]/g, "").replace(/^[−ー–]/, "-");
              setRaw(t);
              const n = t === "" ? null : Number(t);
              seen.current = n; put(n);
            }} />
        ) : (
          <input id={id} className="input" type={f.type ?? "text"} value={(val as string) ?? ""} placeholder={f.type === "month" ? "2027-01" : undefined}
            onChange={(e) => put(["date", "month", "time"].includes(f.type ?? "") ? e.target.value || null : e.target.value)} />
        )}
      {hint}
    </div>
  );
}
export function validate<T extends object>(fields: FieldDef<T>[], v: T): string | null {
  for (const f of fields) {
    if (f.show && !f.show(v)) continue;
    const x = (v as Record<string, unknown>)[f.k];
    if (f.required && (x === null || x === undefined || (typeof x === "string" && !x.trim()))) return `「${f.label}」を入力してください。`;
    if (f.type === "num" && typeof x === "number") {
      if (!Number.isFinite(x)) return `「${f.label}」は数字で入力してください。`;
      if (x < (f.min ?? 0)) return `「${f.label}」は${f.min ?? 0}以上で入力してください。`;
      if (f.max !== undefined && x > f.max) return `「${f.label}」は${f.max}以下で入力してください。`;
    }
    if (f.type === "month" && typeof x === "string" && !/^\d{4}-(0[1-9]|1[0-2])$/.test(x)) return `「${f.label}」は 2027-01 の形で入力してください。`;
    if (f.type === "url" && typeof x === "string" && x && !/^https?:\/\//i.test(x)) return `「${f.label}」は http で始まるURLを入力してください。`;
  }
  return null;
}
/** 項目定義から作る編集シート。追加・編集・削除の共通部品。 */
export function FormSheet<T extends object>({ title, fields, value, onSave, onDelete, deleteNote, children }: {
  title: string; fields: FieldDef<T>[]; value: T; onSave: (v: T) => void; onDelete?: () => void; deleteNote?: string; children?: (v: T, set: (p: Partial<T>) => void) => ReactNode;
}) {
  const { close } = useSheet();
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<T>) => { setErr(null); setV((x) => ({ ...x, ...p })); };
  return (
    <Sheet title={title} footer={<>
      {onDelete && <Btn kind="danger" onClick={() => { if (confirm(deleteNote ?? "削除しますか?")) { onDelete(); close(); } }}>削除</Btn>}
      <Btn kind="gold" className="flex-1" onClick={() => { const e = validate(fields, v); if (e) return setErr(e); onSave(v); close(); }}>保存</Btn>
    </>}>
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-lg border border-bad p-3 text-sm text-bad">{err}</p>}
        {fields.filter((f) => !f.show || f.show(v)).map((f) => <Input key={f.k} f={f} v={v} set={set} />)}
        {children?.(v, set)}
      </div>
    </Sheet>
  );
}
export const SafeLink = ({ url, children }: { url: string; children: ReactNode }) =>
  /^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-gold underline">{children}</a> : null;
