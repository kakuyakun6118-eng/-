import { useState } from "react";
import { yen } from "../lib/logic";

const VIS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8)"];
/** 資産区分ごとに色を固定する(順位や件数で色が変わらない) */
export const CLS_COLOR = { jp: VIS[0], us: VIS[1], fund: VIS[2], sweep: VIS[3], employer: VIS[4], estate: VIS[5], cash: VIS[6], other: VIS[7] };

export function Donut({ parts, center }: { parts: { id: string; name: string; value: number; color: string }[]; center: string }) {
  const [pick, setPick] = useState<string | null>(null);
  const live = parts.filter((p) => p.value > 0);
  const total = live.reduce((n, p) => n + p.value, 0);
  if (!total) return null;
  const R = 70;
  const C = 2 * Math.PI * R;
  let at = 0;
  const sel = live.find((p) => p.id === pick);
  return (
    <div>
      <svg viewBox="0 0 200 200" className="mx-auto block w-52" role="img" aria-label={`資産内訳: ${live.map((p) => `${p.name} ${((p.value / total) * 100).toFixed(1)}%`).join("、")}`}>
        {live.map((p) => {
          const len = (p.value / total) * C;
          const gap = live.length > 1 ? Math.min(2, len / 2) : 0;
          const el = <circle key={p.id} cx="100" cy="100" r={R} fill="none" stroke={p.color} strokeWidth={pick === p.id ? 32 : 26} strokeDasharray={`${len - gap} ${C - len + gap}`}
            strokeDashoffset={-at} transform="rotate(-90 100 100)" onPointerEnter={() => setPick(p.id)} onPointerLeave={() => setPick(null)} onClick={() => setPick(p.id)} />;
          at += len;
          return el;
        })}
        <text x="100" y="94" textAnchor="middle" fontSize="11" fill="var(--sub)">{sel ? sel.name.slice(0, 11) : "合計"}</text>
        <text x="100" y="112" textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--ink)">{sel ? yen(sel.value) : center}</text>
      </svg>
      <table className="mt-3 w-full text-sm"><tbody>
        {live.map((p) => (
          <tr key={p.id} className="border-b border-line last:border-0">
            <td className="py-1.5"><span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: p.color }} />{p.name}</td>
            <td className="text-right tabular-nums">{yen(p.value)}</td>
            <td className="w-14 text-right tabular-nums text-sub">{((p.value / total) * 100).toFixed(1)}%</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}

const nice = (span: number) => { const p = 10 ** Math.floor(Math.log10(span)); const n = span / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };

/** 1系列の折れ線+目標線。点が1つでも読める。 */
export function Line({ points, goals, format, label, floor }: { floor?: number; points: { label: string; value: number }[]; goals: { value: number; label: string }[]; format: (n: number) => string; label: string }) {
  const [pick, setPick] = useState<number | null>(null);
  const W = 340, H = 180, L = 46, R = 12, T = 14, B = 24;
  const vals = [...points.map((p) => p.value), ...goals.map((g) => g.value), ...(floor === undefined ? [] : [floor])];
  if (!vals.length) return null;
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals);
  const step = nice(Math.max((hi0 - lo0) / 3, hi0 * 0.05, 1));
  const lo = Math.max(0, Math.floor((lo0 - step * 0.3) / step) * step), hi = Math.ceil((hi0 + step * 0.3) / step) * step;
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const x = (i: number) => (points.length === 1 ? (L + W - R) / 2 : L + 8 + (i / (points.length - 1)) * (W - L - R - 16));
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(v);
  const cur = pick !== null && points[pick] ? pick : points.length - 1;
  const every = Math.ceil(points.length / 5);
  return (
    <figure>
      <figcaption className="mb-1 min-h-5 text-sm tabular-nums">{points.length ? <><span className="text-sub">{points[cur].label}</span> <b>{format(points[cur].value)}</b></> : <span className="text-sub">記録するとここに推移が出ます</span>}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${format(p.value)}`).join("、") || "記録なし"}。目標 ${goals.map((g) => g.label).join("、")}`}
        onPointerMove={(e) => { if (!points.length) return; const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W;
          setPick(points.reduce((m, _, i) => (Math.abs(x(i) - px) < Math.abs(x(m) - px) ? i : m), 0)); }} onPointerLeave={() => setPick(null)}>
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--sub)">{format(v)}</text></g>)}
        {goals.map((g) => <g key={g.label}><line x1={L} x2={W - R} y1={y(g.value)} y2={y(g.value)} stroke="var(--gold)" strokeWidth="1.5" strokeDasharray="5 4" /><text x={W - R} y={y(g.value) - 4} textAnchor="end" fontSize="11" fill="var(--gold)">{g.label}</text></g>)}
        {pick !== null && points[pick] && <line x1={x(pick)} x2={x(pick)} y1={T} y2={H - B} stroke="var(--sub)" strokeWidth="1" />}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke="var(--s1)" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => (points.length <= 16 || i === cur) && <circle key={i} cx={x(i)} cy={y(p.value)} r="4" fill="var(--s1)" stroke="var(--card)" strokeWidth="2" />)}
        {points.map((p, i) => (points.length - 1 - i) % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--sub)">{p.label}</text>)}
      </svg>
    </figure>
  );
}
