// 史実連動型の歴史事件(Version 69 第11工程):事件をデータ(src/data/rules/historicalEvents.json)で書き、
// 条件(関係国家・人物・都市・前提の事件)と効果(即位・国号・遷都・改革・宣戦・建国・政権交代・同盟・安定など)を
// ここで既存の歴史事件の形(HistEventDef)に組み立てる。効果は実際のゲームの処理として行い、文章だけでは終わらせない。
// 都市の持ち主を事件だけで変えるのは、戦いを伴わない政権交代(禅譲・降伏)だけ。征服は、宣戦と国家目標で実際の軍に行わせる。
// 楚・漢(劉皓の皇統の国)の都市・人物は、歴史の事件では動かさない(history.ts の守り)。主要人物が楚・漢に仕えていれば、事件は消滅する。
import { ledgerPerson, persons, scenario } from "../data";
import type { Person } from "../data/types";
import data from "../data/rules/historicalEvents.json";
import { factionOfPersons, H, live, name, owner, P, pick, pw, type ChoiceKind, type Ctx, type HistEventDef } from "./history";

/** 役の国の見つけ方(最初に見つかったもの) */
interface RoleSpec { persons?: string[]; ruler?: boolean; factions?: string[]; nameRe?: string; cityOwner?: string }
interface Effect {
  t: "crown" | "rename" | "capital" | "reform" | "war" | "found" | "usurp" | "peace" | "alliance" | "stability" | "order" | "loyalty" | "annex" | "debut" | "goal";
  role?: string; target?: string; title?: string; name?: string; city?: string; person?: string; state?: string;
  agri?: number; commerce?: number; order?: number; stability?: number; v?: number; latMin?: number; people?: string; ratio?: number; years?: number;
}
interface Req {
  alive?: string[];
  /** この人物たちが、すでに(自然に)亡くなっている(王猛の遺言など。事件で人物を死なせない) */
  dead?: string[];
  /** 役の国の君主が、この人物たちのだれか */
  rulerOf?: { role: string; persons: string[] };
  /** この人物が役の国にいて(君主でなく)、活動できる */
  inRole?: { role: string; person: string; notRuler?: boolean };
  owns?: { role: string; cities: string[] };
  minCities?: { role: string; n: number };
  prereq?: string[];
  /** その国(名前の正規表現)がかつてあり、いまは無い(滅亡の確かめ) */
  gone?: string;
  /** 2つの国の国力の比 */
  powerRatio?: { a: string; b: string; min: number };
  notAllied?: [string, string];
}
interface EventData {
  id: string; name: string; year: number; month: number; kind: string; era: number; importance?: "major" | "critical";
  place: { name: string; lon: number; lat: number }; persons: string[];
  roles: Record<string, RoleSpec | RoleSpec[]>;
  requires?: Req; effect: Effect[];
  alt?: { label: string; desc: string; effect: Effect[] };
  label?: string; desc?: string;
  background: string; history: string; sources: string[]; diff?: string;
  /** この年数を過ぎて条件がそろわなければ消滅(既定10年) */
  window?: number;
}
const LIST = (data as unknown as { events: EventData[] }).events;
/** 事件の種類(指示書の15種) */
export const EVENT_KINDS = ["建国・独立", "皇帝・王の即位", "皇位継承", "国号変更", "遷都", "武将・名臣の登用", "国家改革", "宣戦・遠征", "歴史的会戦", "内乱・反乱", "宮廷政変", "国家分裂", "国家滅亡", "外交・同盟", "文化・宗教・制度の発展"];
/** データの事件の種類と時代(画面・報告で使う) */
export const DATA_EVENT_META: Record<string, { kind: string; era: number; diff?: string; window: number }> = Object.fromEntries(LIST.map((e) => [e.id, { kind: e.kind, era: e.era, diff: e.diff, window: e.window ?? 10 }]));

function resolveRole(x: Ctx, spec: RoleSpec | RoleSpec[]): string | undefined {
  for (const s of Array.isArray(spec) ? spec : [spec]) {
    let f: string | undefined;
    if (s.persons) f = factionOfPersons(x.c, s.persons, !!s.ruler);
    if (!f && s.factions) f = pick(x.c, ...s.factions);
    if (!f && s.nameRe) { const re = new RegExp(s.nameRe); f = scenario.factions.find((g) => !g.passive && re.test(g.name) && live(x.c, g.id))?.id; }
    if (!f && s.cityOwner) { const o = owner(s.cityOwner); if (live(x.c, o)) f = o; }
    if (f) return f;
  }
  return undefined;
}

/** 起きたことのある事件か(史実どおり・選択して分岐・別の形・開始前) */
function happened(x: Ctx, id: string): boolean {
  const r = H(x).records[id];
  return !!r && (r.status === "occurred" || r.status === "duplicate" || r.status === "past" || (r.status === "branched" && Object.keys(r.picks).length > 0));
}

function check(x: Ctx, r: Record<string, string | undefined>, q: Req | undefined): true | string {
  if (!q) return true;
  const c = x.c;
  for (const id of q.alive ?? []) {
    const p = P(id);
    if (!p) return `${ledgerPerson(id)?.name ?? id}は、この時点でゲームにいない(登場の条件がそろわなかった)`;
    if (c.personStatus(id) === "dead") return `${p.name}はすでに亡くなっている`;
  }
  for (const id of q.dead ?? []) {
    const p = P(id);
    if (!p) return `${ledgerPerson(id)?.name ?? id}は、この時点でゲームにいない`;
    if (c.personStatus(id) !== "dead") return `${p.name}はまだ存命(史実の事件は、亡くなったあとに起こる)`;
  }
  if (q.rulerOf) {
    const f = r[q.rulerOf.role];
    const ru = f ? c.rulerOf(f) : undefined;
    if (!ru || !q.rulerOf.persons.includes(ru.id)) return `${f ? name(f) : "その国"}の君主が、史実の君主(${q.rulerOf.persons.map((id) => ledgerPerson(id)?.name ?? id).join("・")})ではない`;
  }
  if (q.inRole) {
    const f = r[q.inRole.role];
    const p = P(q.inRole.person);
    const nm = ledgerPerson(q.inRole.person)?.name ?? q.inRole.person;
    if (!p) return `${nm}は、この時点でゲームにいない`;
    if (c.personStatus(p.id) !== "active" || c.spoils.custodyOf(p.id)) return `${p.name}は活動できない(亡くなった・捕らわれた・負傷)`;
    if (p.factionId !== f) return `${p.name}は${name(p.factionId)}にいて、${f ? name(f) : "その国"}にいない`;
    if (q.inRole.notRuler && p.role === "ruler") return `${p.name}はすでに君主になっている`;
  }
  if (q.owns) {
    const f = r[q.owns.role];
    if (!f || !q.owns.cities.some((id) => owner(id) === f)) return `${f ? name(f) : "その国"}が、${q.owns.cities.map((id) => c.cities.find((k) => k.id === id)?.name ?? id).join("・")}を持っていない`;
  }
  if (q.minCities) {
    const f = r[q.minCities.role];
    const n = f ? c.cities.filter((k) => k.kind !== "pass" && owner(k.id) === f).length : 0;
    if (n < q.minCities.n) return `${f ? name(f) : "その国"}の都市が${n}で、${q.minCities.n}に足りない`;
  }
  for (const id of q.prereq ?? []) if (!happened(x, id)) return `前提の事件「${H(x).def(id)?.name ?? id}」が起きていない`;
  if (q.gone) {
    const re = new RegExp(q.gone);
    const ever = scenario.factions.filter((g) => re.test(g.name));
    if (!ever.length) return `その国(${q.gone.replace(/[\\^$|()]/g, "")})は、このゲームでは生まれなかった`;
    if (ever.some((g) => live(c, g.id))) return `${ever.find((g) => live(c, g.id))!.name}はまだ存続している`;
  }
  if (q.powerRatio) {
    const a = r[q.powerRatio.a], b = r[q.powerRatio.b];
    if (a && b && pw(x, a) < pw(x, b) * q.powerRatio.min) return `${name(a)}の国力が、${name(b)}の${q.powerRatio.min}倍に届かない`;
  }
  if (q.notAllied) {
    const [a, b] = q.notAllied.map((k) => r[k]);
    if (a && b && ["alliance", "vassal"].includes(c.relationOf(a, b))) return `${name(a)}と${name(b)}は${c.relationOf(a, b) === "alliance" ? "同盟" : "従属"}の関係にある`;
  }
  return true;
}

/** 効果を行う。行ったことの文を返す */
function run(x: Ctx, r: Record<string, string | undefined>, list: Effect[]): string[] {
  const c = x.c, h = H(x);
  const out: string[] = [];
  for (const e of list) {
    const f = e.role ? r[e.role] : undefined;
    const g = e.target ? r[e.target] : undefined;
    const fac = f ? scenario.factions.find((k) => k.id === f) : undefined;
    switch (e.t) {
      case "crown": if (fac && e.title) { fac.title = e.title; c.court.ranks[fac.id] = /皇帝|天王/.test(e.title) ? "emperor" : /王/.test(e.title) ? "king" : c.court.ranks[fac.id]; const ru = c.rulerOf(fac.id); if (ru) c.court.setTitle(ru.id, `${fac.name.replace(/\(.*\)$/, "")}${e.title}`); out.push(`${fac.name}の君主が${e.title}を称した`); } break;
      case "rename": if (fac && e.name) { const old = fac.name; c.renameState(fac.id, e.name); out.push(`${old}が国号を「${e.name}」と改めた`); } break;
      case "capital": if (f && e.city && owner(e.city) === f) { c.moveCapital(f, e.city, "史実の遷都"); out.push(`${name(f)}が${c.cities.find((k) => k.id === e.city)?.name}へ遷都した`); } break;
      case "reform": if (f) {
        for (const k of c.cities) if (owner(k.id) === f && k.kind !== "pass") { const st = c.cityState(k); c.cityStates[k.id] = { ...st, agri: Math.min(100, (st.agri ?? 50) + (e.agri ?? 0)), commerce: Math.min(100, (st.commerce ?? 50) + (e.commerce ?? 0)), order: Math.max(0, Math.min(100, (st.order ?? 60) + (e.order ?? 0))) }; }
        if (e.stability) c.court.addStability(f, e.stability);
        out.push(`${name(f)}で改革が行われた(農業${(e.agri ?? 0) >= 0 ? "+" : ""}${e.agri ?? 0}・商業+${e.commerce ?? 0}・治安${(e.order ?? 0) >= 0 ? "+" : ""}${e.order ?? 0})`);
      } break;
      case "war": if (f && g && f !== g) {
        if (!c.atWar(f, g) && !["alliance", "vassal"].includes(c.relationOf(f, g))) c.diplo.act(f, g, "war");
        if (c.atWar(f, g)) {
          // 国家目標(遠征の目標の都市):AIは、その都市を攻める目標に重みを付ける(実際の軍団で攻める)
          const city = e.city && owner(e.city) === g ? e.city : c.cities.filter((k) => owner(k.id) === g && k.kind !== "pass").sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0]?.id;
          if (city) h.flag(`goal|${f}`, `${city}|${Math.floor(c.day) + 360 * (e.years ?? 3)}`);
          out.push(`${name(f)}が${name(g)}への遠征を始めた${city ? `(目標:${c.cities.find((k) => k.id === city)?.name})` : ""}`);
        }
      } break;
      case "found": if (e.person && e.state) { const p = P(e.person); const was = p?.factionId; const nf = h.found(e.person, e.city ?? "", e.state, e.title ?? "王"); if (nf && nf !== was) out.push(`${p!.name}が「${e.state}」を建てた`); else if (p) out.push(`${p.name}は自立できなかった(拠点か兵が足りない)`); } break;
      case "usurp": if (fac && e.person) { const p = P(e.person); if (p && p.factionId === fac.id && c.historicSuccession(fac.id, p.id)) { if (e.name) c.renameState(fac.id, e.name); if (e.title) { fac.title = e.title; c.court.ranks[fac.id] = "emperor"; c.court.setTitle(p.id, `${(e.name ?? fac.name).replace(/\(.*\)$/, "")}${e.title}`); } out.push(`${p.name}が位を受け継ぎ${e.name ? `、国号を「${e.name}」とした` : ""}(戦いのない政権交代)`); } } break;
      case "peace": if (f && g && c.atWar(f, g)) { c.setRelation(f, g, "peace"); out.push(`${name(f)}と${name(g)}が和した`); } break;
      case "alliance": if (f && g && !c.atWar(f, g)) { c.setRelation(f, g, "alliance"); out.push(`${name(f)}と${name(g)}が結んだ`); } break;
      case "stability": if (f && e.v) { c.court.addStability(f, e.v); out.push(`${name(f)}の宮廷の安定${e.v > 0 ? "+" : ""}${e.v}`); } break;
      case "order": if (f && e.v) { let n = 0; for (const k of c.cities) if (owner(k.id) === f && k.kind !== "pass" && (e.latMin === undefined || k.lat >= e.latMin)) { const st = c.cityState(k); c.cityStates[k.id] = { ...st, order: Math.max(0, Math.min(100, (st.order ?? 60) + e.v)) }; n++; } out.push(`${name(f)}の${n}都市の治安${e.v > 0 ? "+" : ""}${e.v}`); } break;
      case "loyalty": if (f && e.v) { for (const p of persons) if (p.factionId === f && p.role !== "ruler" && (!e.people || p.people === e.people)) c.loyalty.add(p.id, e.v, "史実の事件"); out.push(`${name(f)}の${e.people ?? ""}家臣の忠誠${e.v > 0 ? "+" : ""}${e.v}`); } break;
      case "annex": if (f && g && pw(x, f) >= pw(x, g) * (e.ratio ?? 3) && !c.atWar(f, g)) { const nm = name(g); c.annex(g, f); out.push(`${nm}が${name(f)}に降った(戦いのない降伏)`); } break;
      case "debut": if (f && e.person && !persons.some((p) => p.id === e.person)) {
        const base = ledgerPerson(e.person);
        if (base) { const p: Person = { ...base, factionId: f, role: base.role === "ruler" ? "general" : base.role }; persons.push(p); c.court.added.push(p); c.loyalty.loyalty[p.id] = 75; out.push(`${p.name}が${name(f)}に仕えた`); }
      } break;
      case "goal": if (f) out.push(`${name(f)}が国家目標を定めた`); break;
    }
  }
  return out;
}

/** データの事件を、歴史事件の形に組み立てる */
export const DATA_EVENTS: HistEventDef[] = LIST.map((e) => {
  const roleNames = Object.keys(e.roles);
  const main = roleNames[0];
  const choices: Record<string, { id: string; label: string; kind: ChoiceKind; desc: string; preview: string }[]> = {
    [main]: [{ id: "hist", label: e.label ?? "史実どおり", kind: "historic", desc: e.desc ?? e.history, preview: e.effect.map((x) => x.t).join("・") }],
  };
  if (e.alt) choices[main].push({ id: "alt", label: e.alt.label, kind: "alt", desc: e.alt.desc, preview: e.alt.effect.map((x) => x.t).join("・") || "なし" });
  const def: HistEventDef = {
    id: e.id, name: e.name, year: e.year, month: e.month, importance: e.importance ?? "major", place: e.place, persons: e.persons,
    background: e.background, history: e.history, sources: e.sources,
    roles: (x) => Object.fromEntries(roleNames.map((k) => [k, resolveRole(x, e.roles[k])])),
    ready: (x, r) => {
      for (const k of roleNames) if (!r[k]) return `${k === main ? "主役" : "相手"}の国(${k})にあたる国が、いまのゲームにない`;
      return check(x, r, e.requires);
    },
    choices,
    apply: (x, r, picks) => {
      const done = run(x, r, picks[main] === "alt" && e.alt ? e.alt.effect : e.effect);
      return done.length ? done.join("。") : "条件は整ったが、変化は起きなかった";
    },
    cond: e.requires ? Object.keys(e.requires).join("・") : undefined,
    // 仮想シナリオ「炎漢再興」だけ(史実のシナリオの歴史事件は変えない)
    scenarios: ["s304v", "s311v"],
  };
  return def;
});
