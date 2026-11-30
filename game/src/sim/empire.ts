// Version 70:天下統一のあとも続く帝国の運営(仮想シナリオ「炎漢再興」の楚・漢の国だけ。災害はすべての国)。
// 1. 国家発展の指標(13)と、その年ごとの記録(グラフ用)
// 2. 国家制度の改革(12。時代にない制度は入れない:均田制は485年から、府兵制は550年から、三省六部は583年から、科挙は587年から)
// 3. 自然災害(8。地域・季節・地形で起こりやすさが変わる)と、皇帝の救済の選択(救済・減税・放置)
// 4. 宮廷政治(立太子・廃太子・皇子の対立・外戚・摂政・功臣の対立・官僚の派閥・汚職の摘発・地方の軍閥・皇族の反乱・退位と太上皇)
// 王朝を絶対に滅びないようにはしない(地方の軍閥の自立・皇族の反乱は、実際に国を割ることがある)。
import { persons, personById, scenario } from "../data";
import type { City, Person } from "../data/types";
import type { Campaign } from "./Campaign";
import { distanceKm } from "./pathfinding";
import { chance } from "./spoils";
import type { TraitEffect } from "./virtualTraits";

export const INDEX_KEYS = ["人口", "農業", "商業", "文化", "技術", "軍事", "財政", "交通", "教育", "民心", "皇帝の権威", "官僚の腐敗", "地方の統制力"] as const;
export type IndexKey = (typeof INDEX_KEYS)[number];

/** 国家制度の改革(年によって、その時代にある制度の名前になる。from より前は選べない) */
export interface ReformDef { id: string; from: number; label: (y: number) => string; cost: number; fx: Partial<Record<"agri" | "commerce" | "order" | "support" | "tech" | "transport" | "education" | "corruption" | "control" | "authority" | "stability" | "culture", number>> }
export const REFORMS: ReformDef[] = [
  { id: "bureau", from: 300, label: (y) => (y < 583 ? "官僚制度の改革(九品中正の公平化)" : "官僚制度の改革(三省六部の整備)"), cost: 2500, fx: { corruption: -15, control: 8, authority: 5 } },
  { id: "tax", from: 300, label: (y) => (y < 485 ? "税制の改革(戸調式の改定)" : "税制の改革(租調制)"), cost: 2000, fx: { commerce: 5, support: 5, corruption: -4 } },
  { id: "land", from: 300, label: (y) => (y < 485 ? "土地制度の改革(占田・課田の整理)" : "土地制度の改革(均田制)"), cost: 3000, fx: { agri: 10, support: 5, corruption: -3 } },
  { id: "army", from: 300, label: (y) => (y < 550 ? "軍制の改革(軍戸の整理)" : "軍制の改革(府兵制)"), cost: 3000, fx: { order: 3, stability: 3, control: 5 } },
  { id: "water", from: 300, label: () => "水利事業(陂塘・渠の修築)", cost: 2500, fx: { agri: 12 } },
  { id: "road", from: 300, label: () => "道路の整備(駅伝の整備)", cost: 2500, fx: { transport: 15, commerce: 4, control: 5 } },
  { id: "learning", from: 300, label: () => "学問の奨励(太学・国子学の振興)", cost: 2000, fx: { education: 12, culture: 8, tech: 5 } },
  { id: "capital", from: 300, label: () => "都城の建設(宮城と外郭の造営)", cost: 5000, fx: { authority: 8, support: -3 } },
  { id: "frontier", from: 300, label: () => "辺境の開発(屯田と移民)", cost: 2500, fx: { control: 8, agri: 5 } },
  { id: "trade", from: 300, label: () => "交易の奨励(関市・互市の整備)", cost: 2000, fx: { commerce: 10 } },
  { id: "royal", from: 300, label: () => "皇族の教育(宗学の充実)", cost: 1500, fx: { education: 5, authority: 3 } },
  { id: "recruit", from: 300, label: (y) => (y < 587 ? "人材登用の改革(察挙と中正の刷新)" : "人材登用の改革(科挙の創設)"), cost: 2000, fx: { corruption: -5, education: 5, authority: 2 } },
];

/** 自然災害(地域・季節・地形で起こりやすさが変わる) */
interface DisasterDef { id: string; label: string; months: number[]; area: (k: City) => boolean; p: number; popLoss: number; agri: number; order: number; walls?: number }
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const DISASTERS: DisasterDef[] = [
  { id: "yellowFlood", label: "黄河の洪水", months: [6, 7, 8, 9], area: (k) => k.lat >= 34 && k.lat <= 37.6 && k.lon >= 109.5 && k.lon <= 119.5, p: 0.012, popLoss: 0.06, agri: -15, order: -12 },
  { id: "yangtzeFlood", label: "長江の洪水", months: [5, 6, 7, 8], area: (k) => k.lat >= 28 && k.lat <= 32.6 && k.lon >= 103.5 && k.lon <= 122, p: 0.01, popLoss: 0.05, agri: -12, order: -10 },
  { id: "drought", label: "旱魃", months: [4, 5, 6, 7], area: (k) => k.lat >= 33 && k.lon >= 100, p: 0.012, popLoss: 0.03, agri: -18, order: -8 },
  { id: "famine", label: "飢饉", months: ALL, area: (k) => k.lon >= 100, p: 0.003, popLoss: 0.06, agri: -5, order: -15 },
  { id: "plague", label: "疫病", months: [5, 6, 7, 8, 9], area: (k) => (k.population ?? 0) >= 50000, p: 0.005, popLoss: 0.08, agri: 0, order: -8 },
  { id: "locust", label: "蝗害", months: [6, 7, 8], area: (k) => k.lat >= 32 && k.lat <= 40.5 && k.lon >= 110 && k.lon <= 120, p: 0.008, popLoss: 0.02, agri: -20, order: -5 },
  { id: "quake", label: "地震", months: ALL, area: (k) => k.lon <= 112 && k.lon >= 96, p: 0.002, popLoss: 0.04, agri: -3, order: -10, walls: 0.2 },
  { id: "cold", label: "寒波", months: [11, 12, 1, 2], area: (k) => k.lat >= 38, p: 0.008, popLoss: 0.02, agri: -8, order: -5 },
];
export type ReliefChoice = "relief" | "tax" | "none";
export const RELIEF_LABEL: Record<ReliefChoice, string> = { relief: "救済(倉を開き、金を配る)", tax: "減税(1年の税の免除)", none: "放置" };
export interface DisasterRec { id: number; y: number; date: string; day: number; f: string; kind: string; label: string; cities: string[]; severity: number; choice: ReliefChoice | null; popLost: number; cost: number }
export interface PoliticsRec { y: number; date: string; f: string; kind: string; text: string }
interface EmpState { tech: number; transport: number; education: number; corruption: number; control: number; authorityAdj: number; reforms: Record<string, number>; history: { y: number; v: number[] }[]; lastReform: number }

const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

export class Empire {
  st: Record<string, EmpState> = {};
  disasters: DisasterRec[] = [];
  politics: PoliticsRec[] = [];
  private nextId = 1;
  constructor(private readonly c: Campaign) {}

  /** 楚・漢の国(劉皓の皇統の君主の国) */
  han(f: string): boolean {
    return !!this.c.history?.hanFaction(f);
  }
  private es(f: string): EmpState {
    return (this.st[f] ??= { tech: 20, transport: 30, education: 20, corruption: 15, control: 70, authorityAdj: 0, reforms: {}, history: [], lastReform: -99 });
  }
  private citiesOf(f: string): City[] {
    return this.c.cities.filter((k) => k.kind !== "pass" && scenario.cityOwners[k.id] === f);
  }

  /** 国家発展の指標(0〜100) */
  indices(f: string): Record<IndexKey, number> {
    const e = this.es(f), ks = this.citiesOf(f);
    const avg = (fn: (k: City) => number) => (ks.length ? ks.reduce((n, k) => n + fn(k), 0) / ks.length : 0);
    const pop = ks.reduce((n, k) => n + (this.c.cityStates[k.id]?.pop ?? k.population ?? 0), 0);
    const base = ks.reduce((n, k) => n + (k.population ?? 0), 0);
    const rep = this.c.economy.report(f);
    const gold = this.c.factionStates[f]?.gold ?? 0;
    const troops = this.c.strategy.strengthOf(f);
    const court = this.c.court;
    const rec = court.openReign(f);
    const score = rec ? court.reignInterimScore(rec) : 50;
    return {
      人口: Math.round(clamp(base ? (pop / base) * 60 : 0)),
      農業: Math.round(avg((k) => this.c.cityStates[k.id]?.agri ?? 50)),
      商業: Math.round(avg((k) => this.c.cityStates[k.id]?.commerce ?? 50)),
      文化: Math.round(court.culture[f] ?? 0),
      技術: Math.round(e.tech),
      軍事: Math.round(clamp(ks.length ? (troops / (ks.length * 5000)) * 50 : 0)),
      財政: Math.round(clamp((gold / Math.max(1, rep.expense.total * 24)) * 60 + (rep.net > 0 ? 20 : 0))),
      交通: Math.round(e.transport),
      教育: Math.round(e.education),
      民心: Math.round(avg((k) => this.c.cityStates[k.id]?.support ?? 60)),
      皇帝の権威: Math.round(clamp((court.stability[f] ?? 60) * 0.5 + (court.prestige[f] ?? 0) * 0.3 + score * 0.2 + e.authorityAdj)),
      官僚の腐敗: Math.round(e.corruption),
      地方の統制力: Math.round(e.control),
    };
  }

  /** 国への効果(王朝の効果に足す。上限は特性と同じ):腐敗は金の収入を減らし、技術は収入を、教育は人材を、統制力の低さは反乱を増やす */
  effects(f: string): TraitEffect[] {
    if (!scenario.virtual || !this.han(f) || !this.st[f]) return [];
    const e = this.st[f];
    return [{ scope: "faction", label: `国家の発展(腐敗${Math.round(e.corruption)}・技術${Math.round(e.tech)}・教育${Math.round(e.education)}・統制${Math.round(e.control)})`,
      income: (1 - e.corruption / 600) * (1 + e.tech / 1000), talent: 1 + e.education / 500, rebellion: Math.max(0.6, Math.min(1.5, 1 + (60 - e.control) / 150)) }];
  }

  // ===== 毎月 =====
  monthly(): void {
    if (!scenario.virtual) return;
    const { year, month } = this.c.calendar();
    const day = Math.floor(this.c.day);
    this.disasterMonthly(year, month, day);
    for (const g of scenario.factions) {
      if (g.fallen || !this.han(g.id) || !this.citiesOf(g.id).length) continue;
      if (month === 1) this.yearly(g.id, year);
      this.politicsMonthly(g.id, year, month, day);
    }
    // 決めないままの災害(プレイヤー):2か月たてば、AIと同じ考えで決める
    for (const d of this.disasters) if (d.choice === null && day - d.day >= 60) this.resolve(d.id, this.aiChoice(d));
  }

  /** 年に1度:指標の動き・改革・記録 */
  private yearly(f: string, year: number): void {
    const e = this.es(f), ks = this.citiesOf(f);
    const inst = Object.keys(this.c.court.institutions[f] ?? {}).length;
    const cul = this.c.court.culture[f] ?? 0;
    e.corruption = clamp(e.corruption + 0.5 + ks.length / 100);
    e.tech = clamp(e.tech + 0.15 + cul / 250 + inst * 0.05);
    e.education += ((20 + inst * 8 + (e.reforms.learning ? 10 : 0)) - e.education) * 0.1;
    e.transport += ((30 + (e.reforms.road ? 20 : 0)) - e.transport) * 0.08;
    const target = 85 - ks.length * 0.25 + e.transport * 0.15 + (e.reforms.bureau ? 8 : 0) - e.corruption * 0.2;
    e.control = clamp(e.control + (target - e.control) * 0.15);
    e.authorityAdj *= 0.8;
    // 腐敗の害:腐敗が40を超えると、都市の商業と治安が少しずつ下がる(汚職の摘発・官僚制度の改革で下がる)
    if (e.corruption > 40) for (const k of ks) { const cs = this.c.cityState(k); const dd = (e.corruption - 40) / 10; this.c.cityStates[k.id] = { ...cs, commerce: clamp((cs.commerce ?? 50) - dd), order: clamp((cs.order ?? 60) - dd * 0.5) }; }
    // 改革(AIの皇帝。プレイヤーの国は画面から):4年に1度まで、蓄えがあり、30年うちに同じ改革をしていなければ、方針と弱い指標から選ぶ
    if (f !== this.c.playerFactionId && year - e.lastReform >= 4) {
      const gold = this.c.factionStates[f]?.gold ?? 0;
      const ix = this.indices(f);
      const pol = this.c.court.policyOf(f);
      const need: Record<string, number> = { bureau: ix.官僚の腐敗 / 50 + (100 - ix.地方の統制力) / 100, tax: (100 - ix.商業) / 100, land: (100 - ix.農業) / 100 + (pol?.people ?? 0.5) * 0.5, army: (pol?.military ?? 0.5) * 0.8,
        water: (100 - ix.農業) / 120, road: (100 - ix.交通) / 100, learning: (100 - ix.教育) / 100 + (pol?.culture ?? 0.5) * 0.5, capital: (pol?.stability ?? 0.5) * 0.3, frontier: (100 - ix.地方の統制力) / 100,
        trade: (100 - ix.商業) / 120 + (pol?.diplomacy ?? 0.5) * 0.3, royal: 0.3, recruit: (pol?.talent ?? 0.5) * 0.6 + ix.官僚の腐敗 / 100 };
      const cand = REFORMS.filter((r) => year >= r.from && year - (e.reforms[r.id] ?? -999) >= 30 && gold > this.costOf(f, r) * 3).sort((a, b) => (need[b.id] ?? 0) - (need[a.id] ?? 0))[0];
      // 改革の見込み:皇帝の政治・知力しだい(政治の苦手な皇帝は、改革をあまりしない)
      const ru = this.c.rulerOf(f);
      const will = Math.max(0.1, Math.min(0.8, 0.2 + ((ru?.politics ?? 60) + (ru?.intelligence ?? 60) - 120) / 200));
      if (cand && chance(`${year}|${f}|reform`) < will) this.doReform(f, cand.id);
    }
    e.history.push({ y: year, v: INDEX_KEYS.map((k) => this.indices(f)[k]) });
    if (e.history.length > 700) e.history.splice(0, e.history.length - 700);
  }

  costOf(f: string, r: ReformDef): number {
    return Math.round(r.cost + this.citiesOf(f).length * 120);
  }
  /** 改革を行う(プレイヤーは画面から、AIは年に1度)。成れば null、できなければ理由 */
  doReform(f: string, id: string): string | null {
    const r = REFORMS.find((x) => x.id === id);
    if (!r) return "その改革はありません";
    const { year } = this.c.calendar();
    if (year < r.from) return "この時代には、まだその制度はありません";
    const e = this.es(f);
    if (year - (e.reforms[id] ?? -999) < 30) return "30年のうちに同じ改革をしています";
    const purse = this.c.factionStates[f];
    const cost = this.costOf(f, r);
    if (!purse || purse.gold < cost) return `金が足りません(${cost}が要る)`;
    purse.gold -= cost;
    e.reforms[id] = year;
    e.lastReform = year;
    const fx = r.fx;
    for (const k of this.citiesOf(f)) {
      const cs = this.c.cityState(k);
      this.c.cityStates[k.id] = { ...cs, agri: clamp((cs.agri ?? 50) + (fx.agri ?? 0)), commerce: clamp((cs.commerce ?? 50) + (fx.commerce ?? 0)), order: clamp((cs.order ?? 60) + (fx.order ?? 0)), support: clamp((cs.support ?? 60) + (fx.support ?? 0)) };
    }
    e.tech = clamp(e.tech + (fx.tech ?? 0)); e.transport = clamp(e.transport + (fx.transport ?? 0)); e.education = clamp(e.education + (fx.education ?? 0));
    e.corruption = clamp(e.corruption + (fx.corruption ?? 0)); e.control = clamp(e.control + (fx.control ?? 0)); e.authorityAdj += fx.authority ?? 0;
    if (fx.stability) this.c.court.addStability(f, fx.stability);
    if (fx.culture) this.c.court.cultureWorks_(f, fx.culture * 400);
    const label = r.label(year);
    this.c.court.chronicle(f, "国家の改革", `${label}を行う(金${cost})`, 2);
    this.c.strategy.note(f, `国家制度の改革:${label}(金${cost})`);
    return null;
  }

  // ===== 災害 =====
  private disasterMonthly(year: number, month: number, day: number): void {
    for (const def of DISASTERS) {
      if (!def.months.includes(month)) continue;
      for (const g of scenario.factions) {
        if (g.fallen || g.passive) continue;
        const area = this.citiesOf(g.id).filter(def.area);
        if (!area.length) continue;
        const recent = this.disasters.filter((d) => d.f === g.id && day - d.day < 360);
        // 起こりやすさ:地域の都市の数で増える(上限2倍)。飢饉は、1年のうちに同じ国で旱魃・洪水・蝗害があれば2.5倍。蝗害は旱魃のあと2倍
        let p = def.p * 0.35 * Math.min(2, area.length / 6);
        if (def.id === "famine" && recent.some((d) => ["drought", "yellowFlood", "yangtzeFlood", "locust"].includes(d.kind))) p *= 2.5;
        if (def.id === "locust" && recent.some((d) => d.kind === "drought")) p *= 2;
        if (chance(`${day}|${g.id}|dis|${def.id}`) >= p) continue;
        const center = area[Math.floor(chance(`${day}|${g.id}|disc|${def.id}`) * area.length)];
        const hit = area.filter((k) => distanceKm(k, center) < 300).slice(0, 8);
        const sev = 0.6 + chance(`${day}|${g.id}|dsev|${def.id}`) * 0.8;
        const d: DisasterRec = { id: this.nextId++, y: year, date: this.c.dateText(), day, f: g.id, kind: def.id, label: def.label, cities: hit.map((k) => k.id), severity: +sev.toFixed(2), choice: null, popLost: 0, cost: 0 };
        this.disasters.push(d);
        if (this.disasters.length > 400) this.disasters.splice(0, this.disasters.length - 400);
        const names = hit.map((k) => k.name).join("・");
        this.c.addNews(`${g.name}で${def.label}(${names})`);
        if (this.han(g.id)) this.c.court.chronicle(g.id, "災害", `${def.label}が起こる(${names})`, 2);
        else this.c.chronicle?.add("災害", `${g.name}:${def.label}が起こる(${names})`, false, g.id);
        // プレイヤーの楚・漢は画面で選ぶ(2か月で、AIの考えで決まる)。ほかはすぐ決める
        if (!(this.han(g.id) && g.id === this.c.playerFactionId)) this.resolve(d.id, this.aiChoice(d));
      }
    }
  }
  /** 救済の費用(金) */
  reliefCost(d: DisasterRec, c: ReliefChoice): number {
    return c === "relief" ? Math.round(800 * d.cities.length * d.severity) : c === "tax" ? Math.round(300 * d.cities.length * d.severity) : 0;
  }
  /** AIの皇帝の救済の選び方:民生を重んじ、金に余裕があれば救済、少なければ減税、無ければ放置。楚・漢でない国は救済しない */
  aiChoice(d: DisasterRec): ReliefChoice {
    if (!this.han(d.f)) return "none";
    const gold = this.c.factionStates[d.f]?.gold ?? 0;
    const people = this.c.court.policyOf(d.f)?.people ?? 0.5;
    const cr = this.reliefCost(d, "relief"), ct = this.reliefCost(d, "tax");
    // 皇帝の判断:政治と魅力が高く、民生を重んじるほど、正しく救う。能力が高くても、ときに判断を誤る(治世の結果は皇帝ごとに違う)
    const r = this.c.rulerOf(d.f);
    const wise = Math.max(0.15, Math.min(0.97, ((r?.politics ?? 60) + (r?.charisma ?? 60)) / 260 + people * 0.25));
    const right = chance(`${d.id}|${d.f}|wise`) < wise;
    if (!right) return gold >= ct ? "tax" : "none";
    return gold >= cr * (people >= 0.6 ? 2 : 4) ? "relief" : gold >= ct * 2 ? "tax" : "none";
  }
  /** 救済を決める(画面・AI):人口・農業・治安・民心・威信・皇帝の権威が変わる */
  resolve(id: number, choice: ReliefChoice): string | null {
    const d = this.disasters.find((x) => x.id === id);
    if (!d || d.choice !== null) return "すでに決まっています";
    const def = DISASTERS.find((x) => x.id === d.kind)!;
    const cost = this.reliefCost(d, choice);
    const purse = this.c.factionStates[d.f];
    if (cost && (!purse || purse.gold < cost)) return `金が足りません(${cost}が要る)`;
    if (purse && cost) purse.gold -= cost;
    const lossMult = choice === "relief" ? 0.5 : choice === "tax" ? 0.75 : 1;
    const sup = choice === "relief" ? 8 : choice === "tax" ? 5 : -8;
    let lost = 0;
    for (const cid of d.cities) {
      const k = this.c.cities.find((x) => x.id === cid);
      if (!k) continue;
      const cs = this.c.cityState(k);
      const pop0 = cs.pop ?? k.population ?? 0;
      const loss = Math.round(pop0 * def.popLoss * d.severity * lossMult);
      lost += loss;
      this.c.cityStates[k.id] = { ...cs, pop: Math.max(0, pop0 - loss), agri: clamp((cs.agri ?? 50) + def.agri * d.severity * (choice === "relief" ? 0.6 : 1)), order: clamp((cs.order ?? 60) + def.order * d.severity * (choice === "relief" ? 0.5 : 1)), support: clamp((cs.support ?? 60) + sup), wallDamage: Math.min(1, cs.wallDamage + (def.walls ?? 0) * d.severity) };
    }
    d.choice = choice; d.popLost = lost; d.cost = cost;
    if (this.han(d.f)) {
      const e = this.es(d.f);
      e.authorityAdj += choice === "relief" ? 2 : choice === "none" ? -3 : 0;
      if (choice === "relief") this.c.court.notePrestige?.(d.f, 1);
      if (choice === "none") this.c.court.markUnrest(d.f);
      this.c.court.chronicle(d.f, "災害", `${d.label}への対応:${RELIEF_LABEL[choice]}${cost ? `(金${cost})` : ""}。失われた人口 ${lost.toLocaleString("ja-JP")}`, 1);
    }
    return null;
  }

  // ===== 宮廷政治(楚・漢) =====
  private pol(f: string, kind: string, text: string, level = 2): void {
    const { year } = this.c.calendar();
    this.politics.push({ y: year, date: this.c.dateText(), f, kind, text });
    if (this.politics.length > 400) this.politics.splice(0, this.politics.length - 400);
    this.c.court.chronicle(f, kind, text, level);
  }
  private politicsMonthly(f: string, _year: number, month: number, day: number): void {
    const court = this.c.court, e = this.es(f);
    const ruler = this.c.rulerOf(f);
    if (!ruler) return;
    const roll = (k: string, perYear: number) => chance(`${day}|${f}|pol|${k}`) < perYear / 12;
    const age = court.age(ruler) ?? 40;
    const sons = court.childrenOf(ruler.id).filter((p) => p.gender !== "female" && this.c.personStatus(p.id) !== "dead" && p.factionId === f);
    const adult = sons.filter((p) => (court.age(p) ?? 0) >= 15);
    const heir = court.heirOf(f);
    // 立太子:皇太子がいなければ、成人の子のうち能力の高い者を立てる
    if (!heir && adult.length && roll("heir", 2)) {
      const best = [...adult].sort((a, b) => this.sum(b) - this.sum(a))[0];
      court.designateHeir(f, best.id);
      if (court.heirOf(f)?.id === best.id) this.pol(f, "立太子", `${best.name}を皇太子に立てる`);
    }
    // 廃太子:皇太子より大きく優れた皇子がいれば、まれに廃して立て直す(宮廷が揺れる)
    if (heir && adult.length >= 2 && roll("depose", 0.03)) {
      const best = [...adult].sort((a, b) => this.sum(b) - this.sum(a))[0];
      if (best.id !== heir.id && this.sum(best) > this.sum(heir) + 60) { court.designateHeir(f, best.id); if (court.heirOf(f)?.id === best.id) this.pol(f, "廃太子", `皇太子${heir.name}を廃し、${best.name}を立てる(宮廷が揺れる)`, 3); }
    }
    // 皇子の対立:成人の皇子が3人以上で、互いの相性が悪ければ、宮廷が揺れる
    if (adult.length >= 3 && roll("rivalry", 0.05)) { court.addStability(f, -5); this.pol(f, "皇子の対立", `皇子たち(${adult.slice(0, 3).map((p) => p.name).join("・")})が後継を争う`); }
    // 外戚の政治介入:皇帝が若い(20歳未満)か政治が苦手(60未満)で、皇后の一族が国にいれば、腐敗が進み権威が下がる
    const emp = court.primaryOf(ruler.id);
    const kin = emp ? persons.filter((p) => p.factionId === f && (p.id === court.fatherOf(emp.id) || (court.fatherOf(p.id) && court.fatherOf(p.id) === court.fatherOf(emp.id) && p.id !== emp.id)) && this.c.personStatus(p.id) === "active") : [];
    if (kin.length && (age < 20 || ruler.politics < 60) && roll("inlaw", 0.15)) { e.corruption = clamp(e.corruption + 5); e.authorityAdj -= 5; this.pol(f, "外戚", `外戚の${kin[0].name}が政治に口を出す(腐敗が進み、皇帝の権威が下がる)`); }
    // 摂政政治:幼い皇帝に摂政がいれば記す(年に1度)
    const reg = court.regentOf(f);
    if (reg && month === 1) this.pol(f, "摂政", `${reg.name}が摂政として政治を執る(皇帝${ruler.name}は${age}歳)`, 1);
    // 功臣の対立・官僚の派閥・汚職の摘発
    if (e.corruption > 50 && roll("faction", 0.3)) { e.control = clamp(e.control - 3); e.authorityAdj -= 3; this.pol(f, "官僚の派閥", `腐敗${Math.round(e.corruption)}の宮廷で、官僚が派閥を作って争う`); }
    if (e.corruption > 40 && (ruler.politics >= 80 || (court.policyOf(f)?.stability ?? 0) >= 0.8) && roll("purge", 0.2)) { e.corruption = clamp(e.corruption - 15); e.authorityAdj += 3; this.pol(f, "汚職の摘発", `${ruler.name}が汚職を摘発する(腐敗${Math.round(e.corruption + 15)}→${Math.round(e.corruption)})`); }
    const top = persons.filter((p) => p.factionId === f && p.role !== "ruler" && this.c.personStatus(p.id) === "active" && (p.role === "minister" || p.role === "strategist" || p.role === "general")).sort((a, b) => this.sum(b) - this.sum(a)).slice(0, 2);
    if (top.length === 2 && roll("rivals", 0.05)) { court.addStability(f, -3); this.c.loyalty.add(top[1].id, -5, "功臣の対立"); this.pol(f, "功臣の対立", `功臣の${top[0].name}と${top[1].name}が対立する`); }
    // 地方の軍閥:統制力が40未満なら、都から遠い(800km超)忠誠の低い太守が、自立することがある(王朝は割れうる)
    if (e.control < 40 && roll("warlord", 0.3)) {
      const cap = this.c.capitalCityOf(f);
      const gov = this.citiesOf(f).filter((k) => cap && distanceKm(k, cap) > 800).map((k) => personById(this.c.cityStates[k.id]?.governorId ?? k.governorId ?? "")).find((p) => p && p.role !== "ruler" && (this.c.loyalty.loyalty[p.id] ?? 100) < 50);
      if (gov && this.c.secede(gov.id, "地方の軍閥として自立し")) { e.authorityAdj -= 8; this.pol(f, "地方の軍閥", `都から遠い${gov.name}が、地方の軍閥として自立する(統制力${Math.round(e.control)})`, 3); }
    }
    // 退位と太上皇:皇帝が68歳以上、皇太子が25歳以上、宮廷が落ち着いていれば、まれに位を譲る
    if (heir && age >= 68 && (court.age(heir) ?? 0) >= 25 && (court.stability[f] ?? 60) >= 50 && roll("abdicate", 0.15)) {
      if (this.c.historicSuccession(f, heir.id)) { ruler.title = "太上皇"; this.pol(f, "退位", `${ruler.name}が皇太子${heir.name}に位を譲り、太上皇となる`, 3); }
    }
  }
  private sum(p: Person): number {
    return p.leadership + p.war + p.intelligence + p.politics + p.charisma;
  }

  /** 治世の評価のための数字(在位の年のあいだ):災害の数と救済の割合・指標の増減・改革の数 */
  reignFactors(f: string, from: number, to: number | null): { disasters: number; relief: number; d: Partial<Record<IndexKey, number>>; reforms: number } {
    const ds = this.disasters.filter((d) => d.f === f && d.y >= from && (to === null || d.y <= to) && d.choice !== null);
    const relief = ds.length ? ds.filter((d) => d.choice !== "none").length / ds.length : 1;
    const h = this.st[f]?.history ?? [];
    const a = h.find((x) => x.y >= from), b = [...h].reverse().find((x) => to === null || x.y <= to);
    const d: Partial<Record<IndexKey, number>> = {};
    if (a && b) INDEX_KEYS.forEach((k, i) => { d[k] = b.v[i] - a.v[i]; });
    const reforms = Object.values(this.st[f]?.reforms ?? {}).filter((y) => y >= from && (to === null || y <= to)).length;
    return { disasters: ds.length, relief, d, reforms };
  }

  serialize(): { st: Record<string, EmpState>; disasters: DisasterRec[]; politics: PoliticsRec[]; nextId: number } {
    return JSON.parse(JSON.stringify({ st: this.st, disasters: this.disasters, politics: this.politics, nextId: this.nextId }));
  }
  restore(save: { st?: Record<string, EmpState>; disasters?: DisasterRec[]; politics?: PoliticsRec[]; nextId?: number } | undefined): void {
    this.st = JSON.parse(JSON.stringify(save?.st ?? {}));
    this.disasters = [...(save?.disasters ?? [])];
    this.politics = [...(save?.politics ?? [])];
    this.nextId = save?.nextId ?? 1;
  }
}
