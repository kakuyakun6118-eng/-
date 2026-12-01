// 敵勢力の戦略AI(Version 40で全面改修)。
// 操作していない勢力が、毎月の情勢分析 → 戦略方針 → 攻撃目標の評価 → 軍団の編成・出兵 → 野戦・攻城 → 占領・撤退 を自分で行う。
// 資金や兵を無から増やすことはしない。使えるのは、その勢力の収入と守備兵だけ。
// 判断の理由は、開発用のログ(log)に残す(通常のプレイでは表示しない)。
import { cityLevelOf, initialCityOwners, personById, persons, scenario, totalTroops } from "../data";
import rules from "../data/rules/strategyAi.json";
import type { BattleEvent, BattleSide, City, Faction, Person } from "../data/types";
import type { BattleResult } from "../battle/types";
import type { ArmyState, Campaign } from "./Campaign";
import { wallBonus } from "./autoBattle";
import { distanceKm } from "./pathfinding";
import { cityEcon } from "./economy";
import { affinity } from "./loyalty";
import { chance } from "./spoils";
import { HAN_TYPES } from "./court";
import hanDynastyData from "../data/rules/hanDynasty.json";
import histGoalsData from "../data/rules/historicalFactionGoals.json";
import { aiBias, battleTraitMult, factionTraitEffects } from "./virtualTraits";
import hanPlanData from "../data/rules/hanStrategy.json";
import { acceptSubmission, collectTribute, submissionOffer } from "./tribute";
import { isNomad, isWesternKingdom, nomadAutumn, nomadWinter } from "./nomads";

/** 史実勢力のAIの国家目標(Version 69):国の名前で引き、宣戦の候補の相手に重みを付ける */
const HIST_GOALS = (histGoalsData as unknown as { goals: { match: string; goal: string; targets: string }[] }).goals.map((g) => ({ ...g, re: new RegExp(g.match), tr: new RegExp(g.targets) }));
/** 皇帝の型ごとの戦略AIの性格(仮想シナリオの漢。Version 67) */
const TYPE_PERSONALITY: Record<string, Omit<Personality, "label">> = {
  // Version 69:指示書の9種類(万能型・明君型は Version 68 の明君型・仁君型の値を受け継ぐ)。武帝型・富国型・中興型・仁君型は前の版のセーブのため
  万能型: { aggr: 0.4, caution: 0.3, logistics: 0.6, mobility: 0.4, diplomacy: 0.3, unify: 0.8 },
  覇王型: { aggr: 0.7, caution: 0.1, logistics: 0.5, mobility: 0.6, diplomacy: 0.1, unify: 0.9 },
  軍神型: { aggr: 0.6, caution: 0.3, logistics: 0.6, mobility: 0.7, diplomacy: 0.1, unify: 0.7 },
  智帝型: { aggr: 0.3, caution: 0.5, logistics: 0.5, mobility: 0.4, diplomacy: 0.55, unify: 0.6 },
  明君型: { aggr: 0.15, caution: 0.5, logistics: 0.5, mobility: 0.2, diplomacy: 0.45, unify: 0.45 },
  賢帝型: { aggr: 0.25, caution: 0.4, logistics: 0.5, mobility: 0.3, diplomacy: 0.4, unify: 0.55 },
  守成型: { aggr: 0.2, caution: 0.6, logistics: 0.6, mobility: 0.3, diplomacy: 0.4, unify: 0.45 },
  文化型: { aggr: 0.15, caution: 0.5, logistics: 0.5, mobility: 0.2, diplomacy: 0.45, unify: 0.4 },
  外交型: { aggr: 0.2, caution: 0.5, logistics: 0.5, mobility: 0.3, diplomacy: 0.7, unify: 0.5 },
  仁君型: { aggr: 0.15, caution: 0.5, logistics: 0.5, mobility: 0.2, diplomacy: 0.45, unify: 0.45 },
  武帝型: { aggr: 0.6, caution: 0.2, logistics: 0.6, mobility: 0.5, diplomacy: 0.1, unify: 0.7 },
  富国型: { aggr: 0.25, caution: 0.4, logistics: 0.7, mobility: 0.3, diplomacy: 0.4, unify: 0.5 },
  中興型: { aggr: 0.55, caution: 0.2, logistics: 0.5, mobility: 0.5, diplomacy: 0.2, unify: 0.8 },
};
/** 劉皓の建国の段階(Version 68):荊州の安定 → 中原進出 → 漢室再興。即位のあとは皇帝の国家目標(中国統一 → 大漢帝国の発展) */
const FOUNDING = (hanDynastyData as unknown as { founding: { phase: number; label: string; goals: string[] }[] }).founding;
/** 中原(洛陽・許昌・汝南・長安など):建国の第2段階で先に狙う */
const CENTRAL_PLAIN = new Set(["luoyang", "changan", "xuchang", "xingyang", "runan", "hongnong", "fengyi", "ye", "chenliu", "liang", "qiao", "puyang"]);
const HAN_FIXED_TYPE = (hanDynastyData as unknown as { fixed: Record<string, { type: string }> }).fixed;
/** 拡大・征服の国家目標(これがあれば、戦争がなくても外へ出る) */
const EXPAND_GOALS = ["中国統一", "失地回復", "西域遠征", "シルクロードの支配", "軍事力の強化", "中原進出", "軍制改革"];

export type StrategyProfile = (typeof rules.profiles)["normal"];
export const strategyRules = rules;

/** 都市に置ける守備兵の上限 */
/** AIの帰城・軍団結合の使い方(Version 51。調整と確かめのために、場面ごとに切り替えられる) */
export const armyOpsRules = { reorgMerge: true, wornReturn: true, idleReturn: true, rearReturn: true, capitalMerge: true, assemble: true };

export function garrisonCap(city: City): number {
  return city.kind === "pass" ? rules.garrisonCap.pass : rules.garrisonCap.levels[cityLevelOf(city)];
}

/** 国家の戦略方針 */
export type Posture = "invade" | "expand" | "defend" | "develop" | "diplomacy" | "unify";
export const POSTURE_LABEL: Record<Posture, string> = {
  invade: "侵攻重視", expand: "領土拡大", defend: "防衛重視", develop: "内政重視", diplomacy: "外交重視", unify: "統一志向",
};

/** AIの性格(ゲームAIの性格付け。史実の人物評価ではない) */
export interface Personality { aggr: number; caution: number; logistics: number; mobility: number; diplomacy: number; unify: number; label: string }

/** 作戦(1つの軍団に与えた任務) */
export interface Operation {
  id: number;
  factionId: string;
  armyId: string;
  kind: "attack" | "support" | "intercept" | "cover" | "reserve" | "blockade";
  targetCityId?: string;
  targetArmyId?: string;
  /** 主作戦(支援・援護・予備のとき) */
  leadId?: number;
  startDay: number;
  status: "marching" | "arrived" | "retreating";
  troops0: number;
  arrived: boolean;
  /** 出発のときの指揮官(指揮官を失ったかを見るため) */
  commander0?: string;
  /** この作戦で行った攻城戦の数(落とせないまま3回で、攻城をあきらめる) */
  sieges?: number;
  /** 西域への遠征の作戦か */
  expedition?: boolean;
  /** 包囲(兵糧攻め)を始めた日。包囲は1つの作戦で1度だけ */
  blockadeStart?: number;
  blockaded?: boolean;
  /** 到着してから戦いが始まらないまま過ぎた日数を数えるための日付 */
  idleSince?: number;
  vsPlayer: boolean;
  reason: string;
}

/** AIの行動の記録(数) */
export interface AiStats {
  planned: number;
  dispatched: number;
  arrived: number;
  fieldBattles: number;
  sieges: number;
  captures: number;
  retreats: number;
  /** 軍団の移動命令の数 */
  moves: number;
  /** 迎撃・援護の出動(都市を攻める出兵とは別に数える) */
  intercepts: number;
  /** プレイヤーの国家への侵攻(出兵)・攻城・占領 */
  vsPlayer: number;
  vsPlayerSieges: number;
  vsPlayerCaptures: number;
  /** 出兵を見送った理由(計画の段階) */
  notLaunched: Record<string, number>;
  /** 出兵のあとで作戦をやめた理由 */
  aborted: Record<string, number>;
  /** 宣戦 */
  wars: number;
  /** 複数軍団の連携(共同攻撃・援護・予備の投入)と、首都の守りに残した回数 */
  coordinated: number;
  guards: number;
  /** 戦略方針を変えた回数 */
  postureChanges: number;
  /** 膠着した戦争での和平・停戦の申し入れ、従属の要求 */
  peaceTries: number;
  vassalDemands: number;
  /** 軍団の再編成(小さな軍団をまとめる)・包囲(兵糧攻め)・軍備増強 */
  reorganized: number;
  blockades: number;
  buildUps: number;
  /** 長く従えた小さな属国を、併合した数 */
  annexed: number;
  /** 西域への自主的な遠征:計画・従属の要求・従属・出発・到着・占領・失敗・外交での決着 */
  westPlans: number;
  westVassalTries: number;
  westVassals: number;
  westDispatched: number;
  /** 首都(Version 41):敵の首都への出兵・自国の首都の守り・首都の救援・遷都 */
  capitalAttacks: number;
  capitalGuards: number;
  capitalRelief: number;
  capitalMoves: number;
  /** 首都の防衛(Version 42):首都の増兵・軍団の呼び戻し・君主の退避(退避中に捕まった数)・停戦の申し入れ */
  capitalReinforce: number;
  capitalRecall: number;
  rulerEvacuations: number;
  rulerCaught: number;
  /** 危険が去って首都へ戻った回数(Version 69) */
  rulerReturns?: number;
  capitalPeace: number;
  capitalHoldout: number;
  westArrived: number;
  westWon: number;
  westFailed: number;
  westDiplomatic: number;
}

/** 停滞の診断(Version 69):10年領土が増えないとき、1年に1度、理由を調べて記録し、国家戦略を見直す */
export interface StallEntry { day: number; date: string; cities: number; reasons: string[]; rivals: { name: string; why: string }[]; actions: string[] }

export interface AiLogEntry { day: number; date: string; factionId: string; text: string }

export interface StrategySave {
  ops: Operation[];
  stats: Record<string, AiStats>;
  posture: Record<string, { posture: Posture; reason: string; since: number }>;
  log: AiLogEntry[];
  nextOp: number;
  failed?: Record<string, number>;
  lastCapture?: Record<string, number>;
  expeditions?: StrategyAi["expeditions"];
  capitalMoved?: Record<string, number>;
  /** 西域遠征を控える期限(仮想シナリオの漢。Version 68) */
  westPause?: Record<string, { until: number; base: number }>;
  /** 領土が最後に変わった日(停滞の検出。Version 68) */
  lastGrowth?: Record<string, { day: number; cities: number }>;
  /** 停滞の診断の記録(Version 69) */
  stallLog?: Record<string, StallEntry[]>;
  /** 楚・漢の段階的な国家戦略と、停滞の検知の記録(Version 70) */
  hanState?: Record<string, HanState>;
  hanStallLog?: Record<string, HanStallEntry[]>;
}

const emptyStats = (): AiStats => ({ planned: 0, dispatched: 0, arrived: 0, fieldBattles: 0, sieges: 0, captures: 0, retreats: 0, moves: 0, vsPlayer: 0, vsPlayerSieges: 0, vsPlayerCaptures: 0, notLaunched: {}, aborted: {}, wars: 0, coordinated: 0, guards: 0, intercepts: 0, postureChanges: 0, peaceTries: 0, vassalDemands: 0, reorganized: 0, blockades: 0, buildUps: 0, annexed: 0, westPlans: 0, westVassalTries: 0, westVassals: 0, westDispatched: 0, westArrived: 0, westWon: 0, westFailed: 0, westDiplomatic: 0, capitalAttacks: 0, capitalGuards: 0, capitalRelief: 0, capitalMoves: 0, capitalReinforce: 0, capitalRecall: 0, rulerEvacuations: 0, rulerCaught: 0, capitalPeace: 0, capitalHoldout: 0 });
const clamp = (v: number, lo = -1, hi = 1): number => Math.max(lo, Math.min(hi, v));
/** 外交を好む・慎重な性格なら、優勢でも膠着した戦争をやめやすい */
const posture_hint = (p: { diplomacy: number; caution: number }): boolean => p.diplomacy + p.caution > 0.6;
const TERRAIN_DIFFICULTY: Record<string, number> = { highMountain: 1.8, mountain: 1.45, desert: 1.3, hill: 1.15, forest: 1.1, crossing: 1.2, river: 1.1 };

/** 関中の都市(夏の赫連勃勃が狙う。劉裕の北伐の追加) */
const GUANZHONG = ["changan", "fengyi", "anding", "chencang", "shanggui", "puban", "hongnong", "gaonu"];

/** Version 70:劉皓と楚・漢の段階的な国家戦略の設定(src/data/rules/hanStrategy.json) */
const HAN_PLAN = hanPlanData as unknown as {
  phases: Record<string, { label: string; goal: string }>;
  jingzhou: string[];
  routes: Record<string, { name: string; cities: string[] }[]>;
  mission: { needRatio: number; needWhenJinBusy: number; remnantCities: number; remnantRatio: number; remnantReach: number; garrisonWeight: number };
  army: { hoardMonths: number; extraArmies: number };
  stall: { goalYears: number; militaryYears: number; devYears: number; repeatFails: number; blacklistYears: number; truceYears: number; recoveryTroops: number };
  // Version 71:江南統一・二都回復・優先度・北伐の好機・親征の判断・戦略の比べ
  phase2North: { label: string; goal: string };
  jiangnan: Record<string, string[] | string>;
  keyCities: { ids: string[] };
  yangtze: { ids: string[] };
  frontierKm: number;
  routesV70: Record<string, { name: string; cities: string[] }[]>;
  north: { label: string; routes: { name: string; cities: string[]; capital: string; needs?: string[] }[] };
  priority: { defense: number; jingzhou: number; jiangnan: number; twoCapitals: number; twoCapitalsMax: number; restore: number; north: number; far: number; farKm: number };
  opportunity: { threshold: number; cautiousPlus: number; boldMinus: number; points: Record<string, number>; needPower: number; needHold: number; supplyKm: number; southGuard: number; bothPower: number };
  campaign: { minRatio: number; safeRatio: number; maxDays: number; retreatKm: number; capitalDanger: number };
  modes: { default: string };
};
/** Version 71:江南統一の対象の都市(州ごとの一覧を合わせたもの。重なりは1つに) */
const JIANGNAN = [...new Set(Object.entries(HAN_PLAN.jiangnan).filter(([k]) => !k.startsWith("_")).flatMap(([, v]) => v as string[]))];
/** Version 71:国家戦略の比べ(A Version 70 の従来の戦略/B 江南統一を終えてから北伐/C 江南統一を優先しつつ、好機があれば二都回復) */
export type HanMode = "A" | "B" | "C";
/** Version 71:北伐の好機(月に1度の評価) */
export interface HanOpportunity { score: number; need: number; factors: string[]; gates: string[]; target: string; route: string; priority: number; ok: boolean }
export const HAN_PHASES = HAN_PLAN.phases;
/** 楚・漢の国家戦略の状態(Version 70。セーブに残る) */
export interface HanState {
  phase: number; phaseDay: number; route: number; routeDay: number;
  /** 国家目標の進展・軍事行動・発展(領土・外交・経済)の、最後の日 */
  progressDay: number; militaryDay: number; devDay: number;
  cities: number; vassals: number; core: number; bestIncome: number; treaties: number;
  /** 年ごとの兵の数(戦後の回復の判断) */
  troops: number[];
  /** 最後に戦争が終わった日(休戦・戦後の判断) */
  lastWarEnd: number; atWar: boolean;
  /** 同じ目標への失敗の回数と、選ばない期限 */
  fails: Record<string, number>; black: Record<string, number>;
  /** 軍備の増強(金を兵にする)の期限 */
  armUntil: number;
  lastCheck: number;
  /** 都市を攻め取った回数(前の月の値。軍事行動の判断) */
  caps: number;
  /** 発展の最高値(人口・文化・威信。統一のあとの発展の判断) */
  bestPop?: number; bestCulture?: number; bestPrestige?: number;
  /** 西晋が属国になった日(禅譲の判断) */
  jinVassalDay?: number;
  /** Version 71:北伐の好機(いま)・好機の回数・最初の日・西晋の最大の力・好機の相手の君主の記録・軍団の役割・親征の回数・君主 */
  opp?: HanOpportunity | null;
  oppCount?: number; oppFirst?: number;
  jinPeak?: number;
  rulerSeen?: Record<string, { id: string; day: number }>;
  roles?: Record<string, string>;
  royalCampaigns?: number;
  rulerId?: string;
  /** 江南統一・二都回復などの達成の日(記録。長期試験の集計) */
  marks?: Record<string, number>;
}
/** 停滞の検知の記録(Version 70) */
export interface HanStallEntry { day: number; date: string; phase: number; kinds: string[]; rest: string | null; actions: string[]; cities: number }

export class StrategyAi {
  ops: Operation[] = [];
  stats: Record<string, AiStats> = {};
  posture: Record<string, { posture: Posture; reason: string; since: number }> = {};
  log: AiLogEntry[] = [];
  private nextOp = 1;
  /** Version 70:楚・漢の段階的な国家戦略の状態と、停滞の検知の記録 */
  hanState: Record<string, HanState> = {};
  hanStallLog: Record<string, HanStallEntry[]> = {};
  /** 試験用(Version 70 の史実の再現の試験B):楚・漢が攻めてよい都市(荊州の周辺だけで動く)。null なら制限なし。セーブには残さない */
  testOnlyCities: Set<string> | null = null;
  /** Version 71:国家戦略の比べる試験(A・B・C)。正式に採用するのは C。セーブには残さない */
  hanMode: HanMode = (HAN_PLAN.modes.default as HanMode) ?? "C";
  /** 試験の制限の中で、その国を攻めてよいか */
  private hanMayTarget(f: string, g: string): boolean {
    if (!this.testOnlyCities || !this.hanType(f)) return true;
    return this.citiesOf(g).some((k) => this.testOnlyCities!.has(k.id));
  }
  /** その月の攻略目標の都市(段階・経路・西晋の都市。セーブには残さない。毎月作り直す) */
  private hanGoalSet: Record<string, Set<string>> = {};
  /** 攻めて失敗した目標(勢力|都市 → 日)。1年は同じ目標を選ばない */
  failed: Record<string, number> = {};
  /** 出兵の判断の記録(Version 42。セーブには残さない) */
  decisions: { date: string; faction: string; army: string; from: string; target: string; owner: string; routeKm: number; straightKm: number; days: number; foodNeed: number; food: number; value: number; ratio: number; score: number; nearestMine: number; posture: string; homeGuards: number; others: string[] }[] = [];
  /** 遷都した日(勢力ごと。1年に1度まで) */
  capitalMoved: Record<string, number> = {};
  /** 2つの国のあいだで、最後に都市が奪われた日(膠着の判断に使う) */
  lastCapture: Record<string, number> = {};
  /** 兵力不足で出兵を見送った回数の、前の月の値(増えていれば軍備を増強する) */
  private shortSeen: Record<string, number> = {};
  /** 軍備増強中の勢力(月ごとに見直す) */
  buildUp: Record<string, boolean> = {};
  /** 軍団を編成した日(できたばかりの軍団を、すぐ再編成でまとめないため) */
  raised: Record<string, number> = {};
  /** 西域への遠征(勢力ごとに1つ):目標の国・都市、出す軍団、段階(集結→進軍) */
  expeditions: Record<string, { target: string; cityId: string; gateId: string; armyId: string; since: number; state: "gather" | "march"; foodNeed: number }> = {};

  constructor(private readonly c: Campaign) {}

  // ===== 共通 =====
  private profile(): StrategyProfile {
    return rules.profiles[this.c.difficulty] ?? rules.profiles.normal;
  }

  private st(f: string): AiStats {
    return (this.stats[f] ??= emptyStats());
  }

  /** 全勢力の合計(報告用) */
  totals(): AiStats {
    const t = emptyStats();
    for (const s of Object.values(this.stats)) {
      for (const k of Object.keys(t) as (keyof AiStats)[]) {
        if (typeof t[k] === "number") (t as unknown as Record<string, number>)[k] += s[k] as number;
      }
      for (const [k, v] of Object.entries(s.notLaunched)) t.notLaunched[k] = (t.notLaunched[k] ?? 0) + v;
      for (const [k, v] of Object.entries(s.aborted)) t.aborted[k] = (t.aborted[k] ?? 0) + v;
    }
    return t;
  }

  private name(f: string | undefined): string {
    return scenario.factions.find((x) => x.id === f)?.name ?? f ?? "";
  }

  /** 開発用のログ(同じ勢力の同じ文は、30日のうちに繰り返さない) */
  note(f: string, text: string): void {
    const day = Math.floor(this.c.day);
    const line = `${this.name(f)}:${text}`;
    if (this.log.some((l) => l.factionId === f && l.text === line && day - l.day < 30)) return;
    this.log.push({ day, date: this.c.dateText(), factionId: f, text: line });
    if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
  }

  private armyPower(s: ArmyState): number {
    return totalTroops(s.army) * (0.5 + s.army.morale / 200);
  }

  private citiesOf(factionId: string): City[] {
    return this.c.cities.filter((c) => scenario.cityOwners[c.id] === factionId);
  }

  /** 勢力の兵の総数(軍団と守備兵) */
  strengthOf(factionId: string): number {
    const armies = this.c.armies.filter((s) => s.army.factionId === factionId).reduce((sum, s) => sum + totalTroops(s.army), 0);
    return armies + this.citiesOf(factionId).reduce((sum, c) => sum + this.c.cityState(c).garrison, 0);
  }

  /** 首都(いちばん格の高い自国の都市) */
  /** 国の中心(都市の格で重みを付けた重心。首都は重く) */
  coreOf(f: string): { lon: number; lat: number } | null {
    const mine = this.citiesOf(f).filter((c) => c.kind !== "pass");
    if (!mine.length) return null;
    const cap = this.c.capitalCityOf?.(f);
    let w = 0, lon = 0, lat = 0;
    for (const c of mine) {
      const k = Math.pow(cityLevelOf(c) + 1, 2) * (c.id === cap?.id ? 3 : 1);
      w += k;
      lon += c.lon * k;
      lat += c.lat * k;
    }
    return { lon: lon / w, lat: lat / w };
  }

  /**
   * 戦略的な関心(Version 42):0〜1。国の中心と前線からの近さ、もとの自国の地(シナリオ開始時の持ち主)、国内の安定、
   * 歴史のモード(史実重視ほど本拠から遠い所に関心が薄い)で決める。遠い目標を一律には禁じない(関心が薄いだけ)。
   */
  interest(f: string, city: { id: string; lon: number; lat: number }): number {
    const mine = this.citiesOf(f);
    const core = this.coreOf(f);
    if (!mine.length || !core) return 0;
    const dNear = Math.min(...mine.map((m) => distanceKm(m, city)));
    const dCore = distanceKm(core, city);
    const mode = this.c.historyMode === "historic" ? 1.35 : this.c.historyMode === "free" ? 0.75 : 1;
    let v = Math.exp(-Math.max(0, dNear - 200) / (650 / mode)) * Math.exp(-Math.max(0, dCore - 700) / (900 / mode));
    if (initialCityOwners[city.id] === f) v = Math.min(1, v * 1.5 + 0.1); // もとの自国の地
    // Version 70:史実の重要人物の活動地域の都市は、遠くても攻める候補にする(史実上の活動地域への進出)
    if (this.c.history?.agents.regionInterest(f, city.id)) v = Math.max(v, 0.6);
    const stab = this.c.court.stability[f] ?? 60;
    if (stab < 45 && dCore > 500) v *= 0.6; // 国内が揺れているときは、遠くへ手を伸ばさない
    // 本拠の近くで戦争が続いているとき(内乱など)は、遠い所への関心がさらに薄い
    const homeWar = scenario.factions.some((g) => !g.fallen && g.id !== f && this.c.atWar(f, g.id) && this.citiesOf(g.id).some((t) => distanceKm(t, core) < 600));
    if (homeWar && dCore > 900) v *= 0.5;
    return Math.max(0, Math.min(1, v));
  }

  /** 退避中の君主が捕まった(記録用) */
  noteCaught(f: string): void {
    this.st(f).rulerCaught++;
  }

  /** 首都の危うさ:首都へ向かう・首都のそばにいる敵の力 ÷ 首都の守り(守備兵と、そばの自国の軍団) */
  capitalDanger(f: string, cap: City): { level: number; foes: ArmyState[]; foePower: number; own: number } {
    // 首都へ向かう敵・首都のそばの敵は重み1。首都から300km以内にいる戦争相手の軍団は、これから向かいうるので重み0.4
    let foePower = 0;
    const foes: ArmyState[] = [];
    for (const o of this.c.armies) {
      if (!this.c.atWar(f, o.army.factionId)) continue;
      const d = distanceKm(o.army, cap);
      if (d > 350) continue;
      const end = o.route?.points[o.route.points.length - 1];
      const heading = d < 150 || (!!end && distanceKm(end, cap) < 80) || this.opOf(o.army.id)?.targetCityId === cap.id || o.targetCityId === cap.id;
      if (heading) foes.push(o);
      if (heading || d < 300) foePower += this.armyPower(o) * (heading ? 1 : 0.4);
    }
    const cs = this.c.cityState(cap);
    const own = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(cap.defense ?? 40) + this.c.armies.filter((x) => x.army.factionId === f && distanceKm(x.army, cap) < 80).reduce((s2, x) => s2 + this.armyPower(x), 0);
    return { level: foePower / Math.max(1, own), foes, foePower, own };
  }

  private capDefDay: Record<string, Record<string, number>> = {};
  private capitalDefense(f: string, _p: StrategyProfile, mine: City[], cap: City, idle: () => ArmyState[], guard: ArmyState | undefined): void {
    const d = this.capitalDanger(f, cap);
    if (d.level < 0.6) return;
    // 迫る敵がまだいない(近くにいるだけ)なら、増兵と籠城の備えだけをする
    if (!d.foes.length) {
      const near0 = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId)).sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap))[0];
      if (near0) d.foes.push(near0);
      else return;
    }
    const day = Math.floor(this.c.day);
    const last = (this.capDefDay[f] ??= {});
    const due = (k: string, every: number): boolean => {
      if (day - (last[k] ?? -9999) < every) return false;
      last[k] = day;
      return true;
    };
    const near = d.foes.sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap))[0];
    // 1) 首都の増兵(金があれば)
    if (due("recruit", 30) && this.c.recruit(cap.id, 2000) === null) {
      this.st(f).capitalReinforce++;
      this.note(f, `${near.army.name}が首都${cap.name}に迫るため、首都で兵を募る(危うさ${d.level.toFixed(1)})`);
    }
    // 2) 近くの軍団を呼び戻し、迫る敵を迎え撃つ(勝算がやや低くても)
    if (due("recall", 20)) {
      for (const r of idle().filter((x) => x !== guard && this.ready(x) && distanceKm(x.army, cap) < 600).sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap)).slice(0, 2)) {
        if (this.ops.some((o) => o.factionId === f && o.targetArmyId === near.army.id)) break;
        // 迎え撃つのは、迫る敵に野戦で勝てそう(1.1倍以上)なときだけ。勝てなければ首都へ戻って籠城する
        const toFoe = this.armyPower(r) >= this.armyPower(near) * 1.1;
        if (toFoe ? this.goTo(r, near.army.lon, near.army.lat) : distanceKm(r.army, cap) > 40 && this.goTo(r, cap.lon, cap.lat)) {
          if (toFoe) this.addOp(f, r, "intercept", { targetArmyId: near.army.id, reason: `首都${cap.name}へ迫る敵の迎撃` });
          this.st(f).guards++; // 首都へ迫る敵の迎撃も、首都の守りに戻すのも、首都の守り
          this.st(f).capitalRecall++;
          this.note(f, `${r.army.name}を${toFoe ? `首都${cap.name}へ迫る${near.army.name}の迎撃` : `首都${cap.name}の守り`}に向ける`);
        }
      }
    }
    // 2b) 籠城:首都のそばまで戻った軍団は、敵が強いあいだ、兵を城に入れて守備兵にする(城壁の利で守る)
    if (d.level >= 1 && d.foePower > d.own * 0.8) {
      for (const r of this.c.armies.filter((x) => x.army.factionId === f && x.status === "camping" && distanceKm(x.army, cap) < 30 && !this.opOf(x.army.id))) {
        if (this.armyPower(r) * 1.1 > this.armyPower(near)) continue; // 野戦で勝てるなら、軍団のまま
        const n = totalTroops(r.army);
        if (this.c.disbandArmy(r.army.id) === null) {
          this.st(f).capitalHoldout++;
          this.st(f).guards++;
          this.note(f, `${r.army.name}(${n}人)を首都${cap.name}に入れて籠城する(迫る${near.army.name}が強いため)`);
        }
      }
    }
    // 3) 君主の退避:守りきれない見込み(危うさ1.3以上)で、君主が首都にいれば、敵から離れた自国の都市へ、道に沿って移る
    const ruler = this.c.rulerOf(f);
    if (ruler && d.level >= 1.3 && !this.c.placement.travels[ruler.id] && due("evac", 60)) {
      const loc = this.c.placement.locationOf(ruler.id);
      const atCap = (loc.kind === "court" || loc.kind === "city") && loc.cityId === cap.id;
      if (atCap) {
        // 退避先:敵から150km以上離れ、首都より敵から遠い自国の都市(格の高い順)
        // 敵の軍団すべて(首都へ向かう敵だけでなく、近くにいる戦争相手の軍団)から離れていること
        const hostile = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < 600);
        const foeDist = (m: { lon: number; lat: number }): number => Math.min(9999, ...hostile.map((o) => distanceKm(o.army, m)));
        // 候補を格の高い順に見て、道が敵の近く(30km以内。移動中に捕まりうる距離25kmに余裕をみた)を通らない最初の都市へ退避する
        // (首都のすぐそば20km以内は、包囲の中を抜けるので避けられない。そこで捕まるおそれは、移動の処理が受け持つ)
        let safe: City | undefined;
        let path: ReturnType<Campaign["pathBetween"]> = null;
        // Version 71(楚・漢):遠すぎる所(Version 70 の M7:襄陽から姑臧へ)へは逃げない。格・敵からの遠さに加え、首都からの近さを重んじる
        const hanEvac = scenario.virtual && !!this.hanType(f) && this.hanMode !== "A";
        const evacKey = (x: City): number => hanEvac ? cityLevelOf(x) * 120 + Math.min(foeDist(x), 500) * 0.3 - distanceKm(cap, x) * 0.6 : 0;
        for (const m of mine.filter((x) => x.id !== cap.id && x.kind !== "pass" && foeDist(x) > 150 && foeDist(x) > foeDist(cap) + 60 && (!hanEvac || distanceKm(cap, x) < 700))
          .sort((x, y) => hanEvac ? evacKey(y) - evacKey(x) : cityLevelOf(y) - cityLevelOf(x) || foeDist(y) - foeDist(x))) {
          const pth = this.c.pathBetween(cap, m);
          if (!pth || pth.points.some((pt) => distanceKm(pt, cap) > 20 && hostile.some((o) => distanceKm(o.army, pt) < 30))) continue;
          safe = m;
          path = pth;
          break;
        }
        if (safe && path) {
          this.c.placement.startTravel(ruler.id, cap.id, safe.id, path.points, path.km, `首都${cap.name}の危機を避けて退避`);
          // 首都の太守を兼ねていれば、その任を離れる(退避先が、いる所になる)
          if (this.c.postOf(ruler.id)?.id === cap.id) this.c.cityStates[cap.id] = { ...this.c.cityState(cap), governorId: null };
          this.st(f).rulerEvacuations++;
          this.note(f, `君主${ruler.name}が、首都${cap.name}の危機を避けて${safe.name}へ退避を始める(道のり${Math.round(path.km)}km)`);
          this.c.addNews(`${this.name(f)}の君主${ruler.name}が、${cap.name}から${safe.name}へ退避を始めました`);
        }
      }
    }
    // 4) 停戦の申し入れ:敵の力が首都の守りの2倍を超え、国全体でも劣るとき(半年に1度)
    if (d.level >= 2 && this.strengthOf(f) < this.strengthOf(near.army.factionId) && due("peace", 180)) {
      const r = this.c.diplo.act(f, near.army.factionId, "ceasefire");
      this.st(f).capitalPeace++;
      this.note(f, `首都${cap.name}の危機のため、${this.name(near.army.factionId)}に停戦を申し入れる(${r.ok ? "成立" : "不成立"})`);
    }
  }

  /** その国への関心(相手の都市のうち、いちばん関心の強い都市) */
  interestIn(f: string, g: string): number {
    return Math.max(0, ...this.citiesOf(g).map((c) => this.interest(f, c)));
  }

  capitalOf(f: string): City | undefined {
    const cap = this.c.capitalCityOf?.(f);
    if (cap) return cap;
    return this.citiesOf(f).filter((c) => c.kind !== "pass").sort((a, b) => (b.rank === "capital" ? 10 : 0) + cityLevelOf(b) - ((a.rank === "capital" ? 10 : 0) + cityLevelOf(a)))[0];
  }

  /** 人物の性格(表にない人物は、能力値から決める) */
  personalityOf(p: Person | undefined): Personality {
    const table = rules.personalities.people as Record<string, Personality>;
    if (p && table[p.id]) return table[p.id];
    if (!p) return { aggr: 0, caution: 0, logistics: 0, mobility: 0, diplomacy: 0, unify: 0, label: "標準" };
    return {
      aggr: clamp((p.war + p.leadership - p.politics - p.intelligence) / 120),
      caution: clamp((p.intelligence - 60) / 60),
      logistics: clamp((p.politics - 60) / 60),
      mobility: clamp((p.leadership - 60) / 60),
      diplomacy: clamp((p.charisma + p.politics - 120) / 80),
      unify: clamp((p.charisma - 70) / 60),
      label: "能力値による",
    };
  }

  /** 国家の性格:君主に、重臣(王猛など、表にある文官・軍師)の考えを少し混ぜる */
  /** 西域遠征を控える期限(仮想シナリオの漢。失敗が続いたとき) */
  westPause: Record<string, { until: number; base: number }> = {};
  /** 停滞の診断の記録(Version 69。国ごとに最新30件) */
  stallLog: Record<string, StallEntry[]> = {};
  /** 蓄えを軍備と開発に回す(停滞の再評価。Version 69) */
  private hoard: Record<string, boolean> = {};
  /** 領土が最後に変わった日(停滞の検出) */
  lastGrowth: Record<string, { day: number; cities: number }> = {};

  /** 仮想シナリオの漢:宣帝の血統の君主の国なら、その皇帝の型(即位前の劉皓などは台帳の型) */
  hanType(f: string): string | null {
    if (!scenario.virtual) return null;
    const r = this.c.rulerOf(f);
    if (!r || r.bloodline !== "xuandi") return null;
    return this.c.court.emperorTypes[r.id] ?? HAN_FIXED_TYPE[r.id]?.type ?? "万能型";
  }

  /** 仮想シナリオの漢:いまの皇帝の国家目標(即位前は型の目標) */
  hanGoals(f: string): string[] {
    const t = this.hanType(f);
    if (!t) return [];
    const r = this.c.rulerOf(f);
    const rec = this.c.court.openReign(f);
    if (rec && rec.personId === r?.id && rec.goals?.length) return rec.goals;
    // 即位の前:建国の段階の目標(荊州の安定 → 中原進出 → 漢室再興)
    const ph = this.foundingPhase(f);
    if (ph) return ph.goals;
    return HAN_TYPES[t]?.goals ?? [];
  }

  /** 建国の段階:都市8未満は荊州の安定、西晋があるうちは中原進出、西晋が滅べば漢室再興。皇帝に即位していれば null */
  foundingPhase(f: string): { phase: number; label: string; goals: string[] } | null {
    if (!scenario.virtual || this.c.court.rankOf(f) === "emperor" || !this.hanType(f)) return null;
    const n = this.citiesOf(f).filter((k) => k.kind !== "pass").length;
    const jinAlive = scenario.factions.some((g) => g.id === "jin" && !g.fallen && this.isLive("jin") && (this.c.rulerOf("jin")?.name ?? "").startsWith("司馬"));
    return FOUNDING[n < 8 ? 0 : jinAlive ? 1 : 2] ?? null;
  }

  // ===== Version 70:劉皓と楚・漢の段階的な国家戦略 =====
  /** 西晋(司馬氏の朝廷)が続いているか(漢の皇帝への即位の条件と同じ判定) */
  jinAlive(): boolean {
    const g = scenario.factions.find((x) => x.id === "jin");
    return !!g && !g.fallen && this.isLive("jin") && (this.c.rulerOf("jin")?.name ?? "").startsWith("司馬");
  }
  private hanSt(f: string): HanState {
    return (this.hanState[f] ??= { phase: 0, phaseDay: Math.floor(this.c.day), route: 0, routeDay: Math.floor(this.c.day), progressDay: Math.floor(this.c.day), militaryDay: Math.floor(this.c.day), devDay: Math.floor(this.c.day), cities: 0, vassals: 0, core: 0, bestIncome: 0, treaties: 0, troops: [], lastWarEnd: -99999, atWar: false, fails: {}, black: {}, armUntil: -1, lastCheck: Math.floor(this.c.day), caps: this.st(f).captures ?? 0 });
  }
  /**
   * 国家戦略の段階(1〜5)。1 荊州の完全掌握 → 2 中原進出(西晋があるあいだ) → 3 漢王朝の再興(西晋が滅び、まだ皇帝でない) → 4 中国統一 → 5 大漢帝国の発展。
   * 荊州をすでに持つか、中国本土の2割5分を持てば、段階1は終わる(一つの州に固執しない)
   */
  hanPhase(f: string): number {
    if (!scenario.virtual || !this.hanType(f)) return 0;
    const core = this.c.court.coreShare(f);
    if (this.c.court.rankOf(f) === "emperor") return core >= 0.9 || this.c.history?.flags.vh_unified === f ? 5 : 4;
    if (!this.jinAlive()) return 3;
    const jz = HAN_PLAN.jingzhou.filter((id) => this.c.cities.some((k) => k.id === id));
    // 荊州の7都市のうち6つを持つ・中国本土の18%を持つ、のどれかで段階2へ(一つの州に固執しない。Version 70 の L3 で、荊州の2都市のために80年止まった)
    const own = jz.filter((id) => scenario.cityOwners[id] === f).length;
    return own >= Math.min(jz.length, 6) || core >= 0.18 ? 2 : 1;
  }
  /** 段階の名前(画面・記録用)。Version 71:段階2は、江南をほぼ収めたあと「二都回復と北伐」になる。戦略Aは Version 70 の「中原進出」 */
  hanPhaseLabel(f: string): string | null {
    const ph = this.hanPhase(f);
    if (ph === 2 && this.hanMode === "A") return "中原進出";
    if (ph === 2 && this.hanSub(f) === "north") return HAN_PLAN.phase2North.label;
    return ph ? HAN_PLAN.phases[String(ph)]?.label ?? null : null;
  }
  /** Version 71:江南統一の対象の都市(地図にあるもの) */
  jiangnanCities(): City[] {
    return this.c.cities.filter((k) => JIANGNAN.includes(k.id));
  }
  /** Version 71:江南の都市のうち、自国・属国が持つ割合 */
  jiangnanShare(f: string): number {
    const js = this.jiangnanCities();
    if (!js.length) return 0;
    return js.filter((k) => { const o = scenario.cityOwners[k.id]; return o === f || (!!o && this.c.diplo.overlord[o] === f); }).length / js.length;
  }
  isJiangnan(cityId: string): boolean { return JIANGNAN.includes(cityId); }
  /** Version 71:段階2の中の目標:江南統一(江南の85%を収めるまで)か、二都回復と北伐か(戦略A では使わない) */
  hanSub(f: string): "jiangnan" | "north" {
    return this.jiangnanShare(f) >= 0.85 ? "north" : "jiangnan";
  }
  /** Version 71:いまの北伐の好機(戦略C。戦略Bは江南統一のあとの北伐の計画) */
  hanOpportunity(f: string): HanOpportunity | null {
    const o = this.hanState[f]?.opp;
    return o && o.ok ? o : null;
  }
  /** Version 71:二都回復・北伐の目標が有効か(戦略C は好機・江南のあと、戦略B は江南のあとだけ、戦略A は従来どおり) */
  private northActive(f: string): boolean {
    const ph = this.hanPhase(f);
    if (this.hanMode === "A" || ph >= 3) return true;
    if (ph === 2 && this.hanSub(f) === "north") return true;
    return this.hanMode === "C" && !!this.hanOpportunity(f);
  }
  /** Version 71:国家目標の優先度(指示書の表)。攻撃の目標の重みは 優先度÷90 */
  hanPriority(f: string, city: City, nearestMine: number): { value: number; label: string } {
    const P = HAN_PLAN.priority;
    if (!this.hanType(f) || this.hanMode === "A" || !scenario.virtual) return { value: P.jiangnan, label: "" };
    const ph = this.hanPhase(f);
    const cap = this.capitalOf(f);
    if (cap && distanceKm(cap, city) < 150) return { value: P.defense, label: "本土防衛" };
    if (HAN_PLAN.jingzhou.includes(city.id)) return { value: P.jingzhou, label: "荊州の安定" };
    if (this.isJiangnan(city.id)) return { value: P.jiangnan, label: "江南統一" };
    const opp = this.hanState[f]?.opp;
    const north = HAN_PLAN.north.routes.find((r) => r.cities.includes(city.id));
    if (north && this.northActive(f)) return { value: opp?.ok ? opp.priority : P.twoCapitals, label: "二都回復" };
    if (this.hanRemnantCity(f, city.id)) return { value: P.restore, label: "漢王朝再興" };
    if (ph <= 2) {
      if (nearestMine > P.farKm) return { value: P.far, label: "遠方への遠征" };
      // 前線の好機:すでに戦争の相手で、自国の都市から250km以内の都市(敵の弱りに乗じる。遠征ではない)
      const o = scenario.cityOwners[city.id];
      if (this.hanMode === "C" && nearestMine <= 250 && o && this.c.atWar(f, o)) return { value: P.twoCapitals, label: "前線の好機" };
      return { value: P.north, label: "北方の領土拡大" };
    }
    return { value: P.jiangnan, label: "" };
  }
  /**
   * Version 71:江南統一が条約で止まっているか:自国のものでない江南の都市の持ち主が、すべて同盟・不可侵・属国の関係
   * (条約は期限まで守る)。このあいだは、ふつうの北方の領土拡大(優先度50)に宣戦してよい(何もしない停滞を避ける)
   */
  jiangnanBlocked(f: string): boolean {
    const owners = new Set(this.jiangnanCities().map((k) => scenario.cityOwners[k.id]).filter((o): o is string => !!o && o !== f && this.c.diplo.overlord[o] !== f));
    if (!owners.size) return false;
    return [...owners].every((o) => ["alliance", "nonaggression", "vassal"].includes(this.c.relationOf(f, o)) || this.c.diplo.overlord[f] === o);
  }
  /** Version 71:楚・漢が宣戦してよい相手か(戦略B・C の段階1・2:江南の都市を持つ国・二都回復の相手・攻めてきた国だけ。江南が条約で止まっていれば北方も) */
  hanAllowsWar(f: string, g: string): boolean {
    if (!scenario.virtual || !this.hanType(f) || this.hanMode === "A") return true;
    if (this.hanPhase(f) >= 3) return true;
    if (this.jiangnanBlocked(f)) return true;
    const theirs = this.citiesOf(g);
    if (theirs.some((k) => this.isJiangnan(k.id))) return true;
    if (this.northActive(f) && theirs.some((k) => HAN_PLAN.north.routes.some((r) => r.cities.includes(k.id)))) return true;
    if (g === "jin" && this.jinAlive()) return this.northActive(f);
    return false;
  }

  /**
   * Version 71:北伐の好機の評価(月に1度)。洛陽・長安の経路ごとに、相手の弱り(西晋の内乱・八王の乱による力の低下・北方の国々の相互の戦争・
   * 都の守備兵の減少・主力の不在・反乱・君主の交代)を点にし、必ずそろえる条件(兵力・補給路・南の守り・攻め取ったあとの維持)を確かめる。
   * 都の歴史の重みだけでは動かない(条件を満たさなければ好機とみない)
   */
  private evalNorth(f: string, st: HanState, day: number): HanOpportunity | null {
    const O = HAN_PLAN.opportunity, P = HAN_PLAN.priority;
    const mine = this.citiesOf(f).filter((k) => k.kind !== "pass");
    if (!mine.length) return null;
    const pol = this.c.court.policyOf?.(f);
    const need = O.threshold + (pol && pol.expansion <= 0.3 ? O.cautiousPlus : 0) - (pol && pol.expansion >= 0.7 ? O.boldMinus : 0);
    const myArmies = this.c.armies.filter((x) => x.army.factionId === f);
    const mobile = myArmies.reduce((n, x) => n + this.armyPower(x), 0);
    const cap = this.capitalOf(f);
    const home = this.c.cities.filter((k) => ["xiangyang", "jiangling", "wan", "xinye", "wuchang"].includes(k.id) && scenario.cityOwners[k.id] === f);
    const homeRate = home.length ? home.reduce((n, k) => n + this.c.cityState(k).garrison / Math.max(1, garrisonCap(k)), 0) / home.length : 0;
    const capSafe = !cap || this.capitalDanger(f, cap).level < 0.6;
    let best: HanOpportunity | null = null;
    for (const r of HAN_PLAN.north.routes) {
      if (r.needs && !r.needs.every((id) => scenario.cityOwners[id] === f)) continue;
      const city = this.c.cities.find((k) => k.id === r.capital);
      const holder = city ? scenario.cityOwners[city.id] : undefined;
      if (!city || !holder || holder === f || this.c.diplo.overlord[holder] === f || !this.isLive(holder)) continue;
      const factors: string[] = [];
      let score = 0;
      const add = (k: string, ok: boolean, label: string): void => { if (ok) { score += O.points[k] ?? 0; factors.push(label); } };
      const jinWar = this.jinAlive() && scenario.factions.some((g) => g.id !== "jin" && g.id !== f && this.isLive(g.id) && this.c.atWar("jin", g.id) && (this.c.rulerOf(g.id)?.name ?? "").startsWith("司馬"));
      add("jinCivilWar", jinWar, "西晋の内乱(司馬氏どうしの戦い)");
      add("jinWeakened", this.jinAlive() && (st.jinPeak ?? 0) > 0 && this.warPower("jin") < (st.jinPeak ?? 0) * 0.7, "八王の乱などで西晋の力が落ちた");
      add("northFighting", scenario.factions.some((g) => g.id !== holder && g.id !== f && this.isLive(g.id) && this.c.atWar(holder, g.id)), `${this.name(holder)}がほかの国と戦っている`);
      const cs = this.c.cityState(city);
      add("capitalThin", cs.garrison < garrisonCap(city) * 0.5, `${city.name}の守備兵が少ない(${Math.round(cs.garrison)})`);
      const guards = this.c.armies.filter((o) => o.army.factionId === holder && distanceKm(o.army, city) < 250);
      add("noMainArmy", !guards.some((o) => totalTroops(o.army) >= 3000), `${city.name}の近くに${this.name(holder)}の主力がいない`);
      add("revolt", (this.c.court.stability[holder] ?? 60) < 35, `${this.name(holder)}の国内が揺れている(反乱・不安)`);
      const seen = st.rulerSeen?.[holder];
      add("rulerChange", !!seen && day - seen.day < 720, `${this.name(holder)}の君主が代わって間もない(継承の揺れ)`);
      // 必ずそろえる条件
      const gates: string[] = [];
      const def = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(city.defense ?? 40) + this.c.armies.filter((o) => o.army.factionId === holder && distanceKm(o.army, city) < 300).reduce((n, o) => n + this.armyPower(o), 0);
      if (mobile < def * O.needPower) gates.push(`兵力が足りない(軍団${Math.round(mobile)}対守り${Math.round(def)})`);
      const near = [...mine].sort((a, b) => distanceKm(a, city) - distanceKm(b, city))[0];
      if (!near || distanceKm(near, city) > O.supplyKm || !this.c.pathBetween(near, city)) gates.push(`補給路が届かない(いちばん近い自国の都市から${near ? Math.round(distanceKm(near, city)) : "-"}km)`);
      if (!capSafe || homeRate < O.southGuard) gates.push(`南の守りが手薄(荊州の守備兵の充足${Math.round(homeRate * 100)}%${capSafe ? "" : "・首都が危うい"})`);
      // 攻め取ったあとに保てるか:相手の都のまわり(500km)の力と比べる(遠い地方の兵は、すぐには取り返しに来られない)
      const holdP = this.regionalPower(holder, (pt) => distanceKm(pt, city) < 500);
      if (this.warPower(f) < holdP * O.needHold) gates.push(`攻め取っても保てない(実際の戦いの力 ${Math.round(this.warPower(f))}対 都のまわりの${Math.round(holdP)})`);
      const ok = score >= need && !gates.length;
      const priority = ok ? Math.min(P.twoCapitalsMax, P.twoCapitals + (score - need)) : P.twoCapitals;
      const o: HanOpportunity = { score, need, factors, gates, target: city.id, route: r.name, priority, ok };
      if (!best || (o.ok && !best.ok) || (o.ok === best.ok && o.score > best.score)) best = o;
    }
    // 二都を同時に:両方とも好機で、兵力に十分な余裕があるときだけ
    if (best?.ok) {
      const other = best.target === "luoyang" ? "changan" : "luoyang";
      const oc = this.c.cities.find((k) => k.id === other);
      const oh = oc ? scenario.cityOwners[oc.id] : undefined;
      if (oc && oh && oh !== f && this.warPower(f) >= this.warPower(oh) * O.bothPower && mobile >= this.c.cityState(oc).garrison * O.bothPower) best.target = "both";
    }
    return best;
  }

  /** Version 71:軍団の役割(月に1度。戦況で変わる)。首都守備軍・荊州防衛軍は、遠い目標へは出ない */
  private hanRoles(f: string, st: HanState): void {
    const ruler = this.c.rulerOf(f);
    const cap = this.capitalOf(f);
    const own = this.c.armies.filter((x) => x.army.factionId === f);
    const roles: Record<string, string> = {};
    const free = own.filter((x) => x.army.commanderId !== ruler?.id && !this.opOf(x.army.id));
    const take = (pred: (x: ArmyState) => boolean, sort: (a: ArmyState, b: ArmyState) => number, role: string): void => {
      const x = free.filter((y) => !roles[y.army.id] && pred(y)).sort(sort)[0];
      if (x) roles[x.army.id] = role;
    };
    for (const x of own) if (x.army.commanderId && x.army.commanderId === ruler?.id) roles[x.army.id] = "劉皓直属の主力軍";
    if (cap && own.length >= 4) take(() => true, (a, b) => distanceKm(a.army, cap) - distanceKm(b.army, cap), "首都守備軍");
    const wan = this.c.cities.find((k) => k.id === "wan");
    if (wan && own.length >= 6 && scenario.cityOwners.wan === f) take(() => true, (a, b) => distanceKm(a.army, wan) - distanceKm(b.army, wan), "荊州防衛軍");
    const jl = this.c.cities.find((k) => k.id === "jiangling");
    if (jl && own.length >= 5) take((y) => distanceKm(y.army, jl) < 260, (a, b) => distanceKm(a.army, jl) - distanceKm(b.army, jl), "長江水軍");
    for (const x of own) {
      if (roles[x.army.id]) continue;
      const op = this.opOf(x.army.id);
      const t = op?.targetCityId ? this.c.cities.find((k) => k.id === op.targetCityId) : undefined;
      if (!t) { roles[x.army.id] = "戦略予備軍"; continue; }
      if (HAN_PLAN.north.routes.some((r) => r.cities.includes(t.id)) || (!this.isJiangnan(t.id) && t.lat > 33.4)) roles[x.army.id] = "北伐軍";
      else if ((HAN_PLAN.jiangnan["巴蜀"] as string[]).includes(t.id) || t.lon < 108.6) roles[x.army.id] = "巴蜀攻略軍";
      else roles[x.army.id] = "江南攻略軍";
    }
    st.roles = roles;
  }
  /** Version 71:軍団の役割(画面・記録用) */
  armyRole(armyId: string): string | null {
    for (const st of Object.values(this.hanState)) if (st.roles?.[armyId]) return st.roles[armyId];
    return null;
  }

  /** いまの攻略経路(段階ごとに複数。停滞や失敗で次の経路へ移る) */
  hanRoute(f: string): { name: string; cities: string[] } | null {
    const ph = this.hanPhase(f);
    const rs = (ph === 2 && this.hanMode === "A" ? HAN_PLAN.routesV70["2"] : ph === 2 && this.hanSub(f) === "north" ? HAN_PLAN.north.routes : HAN_PLAN.routes[String(ph)]) ?? [];
    if (!rs.length) return null;
    const st = this.hanSt(f);
    // 取り終えた経路は飛ばす(自国の都市・属国の都市だけの経路)
    for (let i = 0; i < rs.length; i++) {
      const r = rs[(st.route + i) % rs.length];
      if (r.cities.some((id) => { const o = scenario.cityOwners[id]; return !!o && o !== f && this.c.diplo.overlord[o] !== f; })) return r;
    }
    return null;
  }
  /** その月の攻略目標の都市かどうか(攻める目標の重み・西晋の残りの都市の遠さ) */
  hanGoalCity(f: string, cityId: string): boolean {
    return !!this.hanGoalSet[f]?.has(cityId);
  }
  /** 西晋の残りの都市(4都市以下):遠くても攻める(西晋がある間は漢の皇帝に即位できないため) */
  hanRemnantCity(f: string, cityId: string): boolean {
    if (!this.hanType(f) || scenario.cityOwners[cityId] !== "jin" || !this.jinAlive()) return false;
    return this.citiesOf("jin").filter((k) => k.kind !== "pass").length <= HAN_PLAN.mission.remnantCities;
  }
  /** 繰り返し失敗した目標(しばらく選ばない) */
  hanBlocked(f: string, cityId: string): boolean {
    const until = this.hanState[f]?.black[cityId];
    return until !== undefined && this.c.day < until;
  }
  /**
   * 実際の戦いの力(Version 70。宣戦の見積もり):軍団の兵×(1+指揮官の能力)×特性と国の補正の倍率(会戦と同じ式・上限2倍)+守備兵×0.6。
   * 兵の数だけで比べると、能力120の指揮官を持つ楚が、兵の多い西晋を相手に何百年も宣戦できなかった(Version 69 の X4 の停滞)。
   * 双方を同じ式で数える(楚だけを強く見ない)
   */
  warPower(f: string): number {
    let s2 = 0;
    for (const a of this.c.armies) {
      if (a.army.factionId !== f) continue;
      const cmd = personById(a.army.commanderId) ?? null;
      const lead = cmd ? (cmd.leadership * 0.6 + cmd.war * 0.25 + cmd.intelligence * 0.15) / 300 : 0;
      const side = { commander: cmd, factionId: f, troops: a.army.troops, name: a.army.name } as unknown as BattleSide;
      const tm = scenario.virtual ? battleTraitMult(side, true, false, "plain", false).mult : 1;
      s2 += totalTroops(a.army) * (1 + lead) * tm;
    }
    for (const k of this.citiesOf(f)) s2 += this.c.cityState(k).garrison * HAN_PLAN.mission.garrisonWeight;
    return s2;
  }
  /** Version 71:ある国の、決まった地域での実際の戦いの力(軍団と守備兵。warPower と同じ式) */
  regionalPower(f: string, inRegion: (pt: { lon: number; lat: number }) => boolean): number {
    let s2 = 0;
    for (const a of this.c.armies) {
      if (a.army.factionId !== f || !inRegion(a.army)) continue;
      const cmd = personById(a.army.commanderId) ?? null;
      const lead = cmd ? (cmd.leadership * 0.6 + cmd.war * 0.25 + cmd.intelligence * 0.15) / 300 : 0;
      s2 += totalTroops(a.army) * (1 + lead);
    }
    for (const k of this.citiesOf(f)) if (inRegion(k)) s2 += this.c.cityState(k).garrison * HAN_PLAN.mission.garrisonWeight;
    return s2;
  }

  /** 西晋と条約を結ばない(漢室再興の使命。段階2から。プレイヤーの国は自由) */
  hanForbidsTreaty(a: string, b: string): boolean {
    if (!scenario.virtual || !this.jinAlive()) return false;
    const han = a === "jin" ? b : b === "jin" ? a : null;
    if (!han || han === this.c.playerFactionId || !this.hanType(han)) return false;
    // 段階2から。段階1でも、西晋が荊州の都市を持っていれば結ばない(荊州の掌握を条約で止めない)
    return this.hanPhase(han) >= 2 || HAN_PLAN.jingzhou.some((id) => scenario.cityOwners[id] === "jin");
  }
  /** 金を兵にする軍備の増強のとき、軍団の上限に足す数 */
  hanExtraArmies(f: string): number {
    const st = this.hanState[f];
    return st && this.c.day < st.armUntil ? HAN_PLAN.army.extraArmies : 0;
  }
  /** 攻めて失敗した(撤退した)とき:同じ目標への失敗を数え、3回で3年は選ばない */
  hanNoteFail(f: string, cityId: string): void {
    if (!scenario.virtual || !this.hanType(f)) return;
    const st = this.hanSt(f);
    st.fails[cityId] = (st.fails[cityId] ?? 0) + 1;
    if (st.fails[cityId] >= HAN_PLAN.stall.repeatFails) {
      st.black[cityId] = Math.floor(this.c.day) + HAN_PLAN.stall.blacklistYears * 360;
      st.fails[cityId] = 0;
      this.note(f, `${this.c.cities.find((k) => k.id === cityId)?.name ?? cityId}の攻略に${HAN_PLAN.stall.repeatFails}回失敗したため、${HAN_PLAN.stall.blacklistYears}年はほかの目標・経路を攻める`);
    }
  }

  /**
   * 月に1度(分析のとき):段階と経路、西晋への使命(宣戦)、金を兵にする軍備、停滞の検知(年に1度)。
   * 戦闘の強さ・攻撃の頻度は変えない。目標の選び方と、宣戦の見積もりを実際の戦いの力にすることだけ
   */
  private hanStrategy(f: string, p: StrategyProfile, power: number, mine: City[], enemies: Faction[], rep: ReturnType<Campaign["economy"]["report"]>, purse: { gold: number; grain: number }, day: number, hanBusy: boolean): void {
    const st = this.hanSt(f);
    const ph = this.hanPhase(f);
    if (ph !== st.phase) {
      const was = st.phase;
      st.phase = ph; st.phaseDay = day; st.route = 0; st.routeDay = day; st.progressDay = day;
      if (was) {
        const lb = HAN_PLAN.phases[String(ph)];
        this.note(f, `国家戦略の段階が「${lb?.label}」に進む — ${lb?.goal}`);
        this.c.court.chronicle(f, "国家戦略", `国家戦略の段階が「${lb?.label}」に進む`, 2);
      }
    }
    // Version 71:君主の交代(後継の皇帝が国家目標を受け継ぐ)・相手の君主の交代(北伐の好機)・西晋の最大の力・達成の記録・軍団の役割
    const ruler = this.c.rulerOf(f);
    if (ruler && st.rulerId !== ruler.id) {
      if (st.rulerId && this.hanMode !== "A") {
        const pol = this.c.court.policyOf?.(f);
        this.note(f, `${ruler.name}が国家目標を受け継ぐ(段階「${this.hanPhaseLabel(f)}」・江南${Math.round(this.jiangnanShare(f) * 100)}%)${pol ? `。治世の方針「${pol.label}」に応じ、北伐の好機の見方を${pol.expansion <= 0.3 ? "慎重に" : pol.expansion >= 0.7 ? "積極的に" : "そのままに"}する` : ""}`);
      }
      st.rulerId = ruler.id;
    }
    const seen = (st.rulerSeen ??= {});
    for (const g of scenario.factions) {
      if (g.id === f || !this.isLive(g.id)) continue;
      const r = this.c.rulerOf(g.id);
      if (!r) continue;
      if (!seen[g.id]) seen[g.id] = { id: r.id, day: -99999 };
      else if (seen[g.id].id !== r.id) seen[g.id] = { id: r.id, day };
    }
    if (this.jinAlive()) st.jinPeak = Math.max(st.jinPeak ?? 0, this.warPower("jin"));
    const marks = (st.marks ??= {});
    const has = (id: string): boolean => scenario.cityOwners[id] === f;
    if (marks.jingzhou === undefined && HAN_PLAN.jingzhou.every(has)) marks.jingzhou = day;
    if (marks.yangtze === undefined && HAN_PLAN.yangtze.ids.every(has)) marks.yangtze = day;
    if (marks.jiangnan === undefined && this.jiangnanShare(f) >= 1) marks.jiangnan = day;
    if (marks.luoyang === undefined && has("luoyang")) marks.luoyang = day;
    if (marks.changan === undefined && has("changan")) marks.changan = day;
    if (marks.both === undefined && has("luoyang") && has("changan")) marks.both = day;
    // 北伐の好機(戦略C:段階1・2。戦略B:江南のあとの北伐の見積もりにも使う)
    if (this.hanMode !== "A" && ph <= 2) {
      const was = st.opp?.ok;
      st.opp = this.evalNorth(f, st, day);
      if (st.opp?.ok && !was) {
        st.oppCount = (st.oppCount ?? 0) + 1;
        st.oppFirst ??= day;
        const tn = st.opp.target === "both" ? "洛陽・長安" : this.c.cities.find((k) => k.id === st.opp!.target)?.name;
        this.note(f, `北伐の好機:${tn}(${st.opp.route})— ${st.opp.factors.join("・")}(点${st.opp.score}・要る点${st.opp.need}・優先度${Math.round(st.opp.priority)})${this.hanMode === "B" && this.hanSub(f) !== "north" ? "。戦略B のため、江南統一を終えるまで北伐しない" : ""}`);
      } else if (!st.opp?.ok && was) this.note(f, `北伐の好機が去った(${st.opp?.gates.join("・") || `点が${st.opp?.score ?? 0}に下がった`})`);
    } else if (ph > 2) st.opp = null;
    if (this.hanMode !== "A") this.hanRoles(f, st);

    // 攻略目標の都市:段階1は荊州、段階2・4は経路の都市、段階2・3は西晋の都市。繰り返し失敗した都市は除く
    const set = new Set<string>();
    if (ph === 1) for (const id of HAN_PLAN.jingzhou) if (scenario.cityOwners[id] && scenario.cityOwners[id] !== f) set.add(id);
    const route = this.hanRoute(f);
    const notMine = (id: string): boolean => { const o = scenario.cityOwners[id]; return !!o && o !== f && this.c.diplo.overlord[o] !== f; };
    if (this.hanMode === "A") {
      if (route && (ph === 2 || ph === 4)) for (const id of route.cities) if (notMine(id)) set.add(id);
      if ((ph === 2 || ph === 3) && this.jinAlive()) for (const k of this.citiesOf("jin")) set.add(k.id);
    } else {
      // Version 71:江南統一(長江に沿って、自国の都市から近い江南の都市だけ。飛び地にしない)
      const mineN = this.citiesOf(f).filter((k) => k.kind !== "pass");
      const nearMine = (k: City): number => Math.min(9999, ...mineN.map((m) => distanceKm(m, k)));
      if (ph <= 2 || (ph === 4 && this.jiangnanShare(f) < 1)) for (const k of this.jiangnanCities()) if (notMine(k.id) && nearMine(k) <= HAN_PLAN.frontierKm) set.add(k.id);
      if (route && ph === 4) for (const id of route.cities) if (notMine(id)) set.add(id);
      // 二都回復:戦略C は好機のとき(好機の経路)、戦略B・C とも江南のあとはすべての北の経路と西晋の都市
      if (ph === 2 && this.northActive(f)) {
        const opp = this.hanOpportunity(f);
        const rs = this.hanSub(f) === "north" ? HAN_PLAN.north.routes : HAN_PLAN.north.routes.filter((r) => opp && (opp.target === "both" || r.capital === opp.target) && (!r.needs || r.needs.every(has)));
        for (const r of rs) for (const id of r.cities) if (notMine(id)) set.add(id);
        if (this.hanSub(f) === "north" && this.jinAlive()) for (const k of this.citiesOf("jin")) set.add(k.id);
        // 好機の相手に宣戦(条約は守る。相手がすでに戦争の相手なら不要)
        const tgt = opp ? (opp.target === "both" ? ["luoyang", "changan"] : [opp.target]) : [];
        for (const id of tgt) {
          const o = scenario.cityOwners[id];
          if (!o || o === f || this.c.atWar(f, o) || hanBusy || !this.hanMayTarget(f, o)) continue;
          const rel = this.c.relationOf(f, o);
          if (["alliance", "nonaggression", "vassal"].includes(rel) || this.c.diplo.overlord[o] === f || this.c.relationAge(f, o) < 180) continue;
          if (this.c.diplo.act(f, o, "war").ok) {
            this.st(f).wars++;
            st.militaryDay = day;
            this.note(f, `北伐の好機に、${this.c.cities.find((k) => k.id === id)?.name}を持つ${this.name(o)}に宣戦(二都回復。${opp!.factors.join("・")})`);
          }
        }
      }
    }
    for (const id of [...set]) if (this.hanBlocked(f, id)) set.delete(id);
    this.hanGoalSet[f] = set;

    // 漢室再興の使命:段階2から、西晋に宣戦する(実際の戦いの力で上回るとき)。西晋との条約は、新しく結ばず期限を待つ
    if ((ph >= 2 || (ph === 1 && HAN_PLAN.jingzhou.some((id) => scenario.cityOwners[id] === "jin"))) && this.jinAlive() && f !== this.c.playerFactionId) {
      const rel = this.c.relationOf(f, "jin");
      const jinN = this.citiesOf("jin").filter((k) => k.kind !== "pass").length;
      // 西晋が楚・漢の属国になって2年:西晋の皇帝が楚王に位を譲る(禅譲。戦いを伴わない政権交代)。Version 69 の M1 では、属国の西晋が100年続き、即位できなかった
      if (this.c.diplo.overlord["jin"] === f) {
        st.jinVassalDay ??= day;
        if (day - st.jinVassalDay >= 720) {
          const jn = this.name("jin");
          this.c.annex("jin", f);
          this.st(f).annexed++;
          st.jinVassalDay = undefined;
          this.note(f, `漢室再興の使命:属国となった${jn}の皇帝が、位を楚王に譲った(禅譲。都市・人物・軍団を受け継ぐ)`);
          this.c.addNews(`${jn}の皇帝が${this.name(f)}に位を譲りました(禅譲)`);
          this.c.court.chronicle(f, "禅譲", `${jn}の皇帝が位を譲る(禅譲)`, 3);
        }
      } else st.jinVassalDay = undefined;
      // 西晋の残り(4都市以下)で、実際の戦いの力が5倍以上:年に1度、降伏(禅譲)か臣従を求める(遠くて兵糧が届かない都市を、戦わずに収める)
      if (this.jinAlive() && this.c.diplo.overlord["jin"] !== f && jinN <= HAN_PLAN.mission.remnantCities && day % 360 < 30 && this.warPower(f) >= this.warPower("jin") * 5) {
        const r = this.c.diplo.act(f, "jin", "surrender");
        const r2 = r.ok ? r : this.c.diplo.act(f, "jin", "vassal");
        this.note(f, `漢室再興の使命:西晋の残りの朝廷(${jinN}都市)に${r.ok ? "降伏を求め、受け入れられた" : r2.ok ? "降伏を断られ、臣従を受け入れさせた" : "降伏・臣従を求めたが、断られた"}`);
        if (r.ok) this.c.addNews(`西晋の残りの朝廷が${this.name(f)}に降伏しました`);
      }
      if (this.jinAlive() && rel !== "war" && this.c.diplo.overlord["jin"] !== f && this.hanMayTarget(f, "jin")) {
        const jinCities = this.citiesOf("jin").filter((k) => k.kind !== "pass").length;
        const remnant = jinCities <= HAN_PLAN.mission.remnantCities;
        const busy = scenario.factions.some((h) => h.id !== f && h.id !== "jin" && this.isLive(h.id) && this.c.atWar("jin", h.id));
        let mineP = this.warPower(f), theirs = this.warPower("jin");
        let need = remnant ? HAN_PLAN.mission.remnantRatio : busy ? HAN_PLAN.mission.needWhenJinBusy : HAN_PLAN.mission.needRatio;
        // Version 71(戦略B・C の江南統一):西晋の全体の力ではなく、江南での力(江南の西晋の都市の守備兵と、南にいる西晋の軍団)と比べる。
        // ただし、北からの反撃に耐えられるよう、全体の力の4割5分(西晋がほかと戦っている・朝廷が乱れているときは3割5分)は要る
        if (this.hanMode !== "A" && ph <= 2 && this.hanSub(f) === "jiangnan" && !remnant) {
          const south = this.regionalPower("jin", (pt) => pt.lat < 33.6);
          const floor = theirs * (busy || this.histStrain("jin") ? 0.35 : 0.45);
          if (mineP >= floor) { theirs = south; need = HAN_PLAN.mission.needRatio; }
          else { mineP = mineP * (theirs / Math.max(1, floor)) * 0.999; }
        }
        if (["alliance", "nonaggression"].includes(rel)) {
          if (day % 360 < 30) this.note(f, `漢室再興の使命:西晋との${rel === "alliance" ? "同盟" : "不可侵条約"}は期限まで守り、更新しない(実際の戦いの力 ${Math.round(mineP)}対${Math.round(theirs)})`);
        } else if (hanBusy && !remnant) {
          if (day % 360 < 30) this.note(f, "漢室再興の使命:いまの戦争の相手が手強いため、西晋への宣戦は後にする");
        } else if (this.c.relationAge(f, "jin") >= 180 && mineP >= theirs * need) {
          const r = this.c.diplo.act(f, "jin", "war");
          if (r.ok) {
            this.st(f).wars++;
            st.militaryDay = day;
            this.note(f, `漢室再興の使命:西晋に宣戦 — 実際の戦いの力 ${Math.round(mineP)}対${Math.round(theirs)}(兵の数 ${Math.round(power)}対${Math.round(this.strengthOf("jin"))}${remnant ? "・西晋の残り" + jinCities + "都市" : ""}${busy ? "・西晋はほかの国と戦争中" : ""})`);
          }
        } else if (day % 360 < 30) this.note(f, `漢室再興の使命:西晋への宣戦を待つ — 実際の戦いの力 ${Math.round(mineP)}対${Math.round(theirs)}(${need}倍が要る)`);
      }
    }

    // 軍備:蓄えが多く、収支が黒字で、戦うべき相手(西晋・戦争の相手)がいれば、金を兵にする(軍団の上限を増やす)
    const rival = (ph >= 2 && ph <= 4 && (this.jinAlive() || enemies.length > 0)) || (ph === 1 && enemies.length > 0);
    if (rival && rep.net > 0 && purse.gold > rep.expense.total * HAN_PLAN.army.hoardMonths) {
      if (day >= st.armUntil) this.note(f, `蓄え(金${Math.round(purse.gold)})を兵にする:軍団の上限を${HAN_PLAN.army.extraArmies}つ増やす(${HAN_PLAN.phases[String(ph)]?.label})`);
      st.armUntil = day + 360;
    }

    // 停滞の検知(年に1度):進展・軍事行動・発展の最後の日を毎月記録する
    const n = mine.filter((k) => k.kind !== "pass").length;
    const vass = Object.entries(this.c.diplo.overlord).filter(([v, o]) => o === f && this.isLive(v)).length;
    const core = this.c.court.coreShare(f);
    const income = rep.income?.total ?? 0;
    const treaties = scenario.factions.filter((g) => g.id !== f && this.isLive(g.id) && ["alliance", "nonaggression"].includes(this.c.relationOf(f, g.id))).length + scenario.factions.filter((g) => g.id !== f && this.c.trade.hasPact(f, g.id)).length;
    if (n > st.cities || vass > st.vassals || core > st.core + 0.005) { st.progressDay = day; st.devDay = day; }
    if (income > st.bestIncome * 1.05 || treaties > st.treaties) { st.devDay = day; st.bestIncome = Math.max(st.bestIncome, income); }
    // 発展(統一のあと):人口・文化・威信が伸びていれば、発展しているとみる
    const popNow = mine.reduce((a, k) => a + (this.c.cityStates[k.id]?.pop ?? 0), 0);
    const cul = this.c.court.culture[f] ?? 0, pre = this.c.court.prestige[f] ?? 0;
    if (popNow > (st.bestPop ?? 0) * 1.01 || cul > (st.bestCulture ?? 0) + 1 || pre > (st.bestPrestige ?? 0) + 1) {
      if (st.bestPop !== undefined) st.devDay = day;
      st.bestPop = Math.max(st.bestPop ?? 0, popNow); st.bestCulture = Math.max(st.bestCulture ?? 0, cul); st.bestPrestige = Math.max(st.bestPrestige ?? 0, pre);
    }
    if (this.ops.some((o) => o.factionId === f && (o.kind === "attack" || o.kind === "blockade")) || (this.st(f).captures ?? 0) > st.caps) st.militaryDay = day;
    st.caps = this.st(f).captures ?? 0;
    for (const id of Object.keys(st.fails)) if (scenario.cityOwners[id] === f) delete st.fails[id];
    const atWar = enemies.length > 0;
    if (st.atWar && !atWar) st.lastWarEnd = day;
    st.atWar = atWar;
    st.cities = n; st.vassals = vass; st.core = Math.max(st.core, core); st.treaties = treaties;
    if (day - st.lastCheck < 360) return;
    st.lastCheck = day;
    st.troops.push(Math.round(power)); if (st.troops.length > 4) st.troops.shift();
    this.hanCheckStall(f, ph, st, p, n, day, atWar, power, rep.net > 0 && purse.gold > rep.expense.total * HAN_PLAN.army.hoardMonths);
  }

  /** 停滞の検知と見直し(Version 70。年に1度) */
  private hanCheckStall(f: string, ph: number, st: HanState, p: StrategyProfile, n: number, day: number, atWar: boolean, power: number, rich: boolean): void {
    const S = HAN_PLAN.stall, Y = 360;
    const kinds: string[] = [];
    // 攻略できる相手:条約・属国でなく、届く、中国本土か西域の国(諸部族などの受け身の国は除く)
    const attackable = scenario.factions.some((g) => g.id !== f && !g.passive && this.isLive(g.id) && this.citiesOf(g.id).length > 0 && this.reachable(f, g.id, p)
      && !["alliance", "nonaggression", "vassal"].includes(this.c.relationOf(f, g.id)) && this.c.diplo.overlord[g.id] !== f && this.c.diplo.overlord[f] !== g.id);
    if (ph >= 1 && ph <= 4 && day - st.progressDay > S.goalYears * Y) kinds.push(`国家目標「${HAN_PLAN.phases[String(ph)]?.label}」に${S.goalYears}年進展がない`);
    if (attackable && !atWar && day - st.militaryDay > S.militaryYears * Y) kinds.push(`攻略できる敵国がいるのに、${S.militaryYears}年軍事行動がない`);
    if (day - st.devDay > S.devYears * Y) kinds.push(`${S.devYears}年、領土・外交・経済のどれも発展していない`);
    const repeat = Object.entries(st.black).filter(([, until]) => until > day && until - day > (S.blacklistYears - 1) * Y);
    if (repeat.length) kinds.push(`同じ目標への失敗の繰り返し(${repeat.map(([id]) => this.c.cities.find((k) => k.id === id)?.name ?? id).join("・")})`);
    if (!kinds.length) return;
    // 停滞に数えない期間:休戦・戦後(戦争が終わって2年以内)、戦後の兵力の回復(兵が3年の最大の7割未満)、内政重視の期間(統一のあとの内政の方針)
    const peak = Math.max(...st.troops, 1);
    const pol = this.c.court.policyOf?.(f);
    const rest = day - st.lastWarEnd < S.truceYears * Y ? "戦争が終わって間もない(休戦・戦後の復興)"
      : power < peak * S.recoveryTroops ? `戦後の兵力の回復中(兵${Math.round(power)}・3年の最大${peak})`
      : ph === 5 && pol && pol.expansion <= 0.3 ? `内政重視の治世(${pol.label})`
      // 成熟した帝国(統一のあと):攻略できる相手がなく、人口も伸びきっている(発展の余地は、国家発展の指標で別に見る)
      : ph === 5 && !attackable ? "成熟した帝国(攻略できる相手がなく、人口・都市が上限に近い)"
      : null;
    const actions: string[] = [];
    if (!rest) {
      // 見直し:経路を変える・金を兵にする・西晋との条約を更新しない(hanForbidsTreaty)・繰り返し失敗した目標を外す
      const rs = HAN_PLAN.routes[String(ph)] ?? [];
      if (rs.length > 1) { st.route = (st.route + 1) % rs.length; st.routeDay = day; actions.push(`攻略経路を「${this.hanRoute(f)?.name ?? rs[st.route].name}」に変える`); }
      // 軍備の増強は、財政に余裕(黒字で、蓄えが支出の18か月分以上)があるときだけ(Version 70 の L3 で、毎年の増強が国庫を使い果たした)
      if ((attackable || ph < 5) && rich) { st.armUntil = Math.max(st.armUntil, day + 3 * Y); actions.push(`軍備を増強する(3年、軍団の上限+${HAN_PLAN.army.extraArmies})`); }
      else if (attackable || ph < 5) actions.push("財政に余裕がないため、軍備の増強は見送り、内政で国力を蓄える");
      // 統一のあと(段階5):周りの国と交易・親善を結び、発展の道を探す
      if (ph === 5) {
        const nb = scenario.factions.filter((g) => g.id !== f && !g.passive && this.isLive(g.id) && g.id !== this.c.playerFactionId && !["war", "vassal"].includes(this.c.relationOf(f, g.id)) && this.c.diplo.overlord[g.id] !== f).slice(0, 2);
        for (const g of nb) {
          const tr = this.c.trade.linked(f, g.id) && !this.c.trade.hasPact(f, g.id);
          const r = this.c.diplo.act(f, g.id, tr ? "trade" : "goodwill");
          actions.push(`${g.name}と${tr ? "交易" : "親善"}(${r.ok ? "成った" : "断られた"})`);
        }
      }
      if (this.jinAlive() && ["alliance", "nonaggression"].includes(this.c.relationOf(f, "jin"))) actions.push("西晋との条約は期限まで守り、更新しない");
      st.progressDay = day; st.militaryDay = Math.max(st.militaryDay, day - (S.militaryYears - 1) * Y); st.devDay = Math.max(st.devDay, day - (S.devYears - 2) * Y);
    }
    const e: HanStallEntry = { day, date: this.c.dateText(), phase: ph, kinds, rest, actions, cities: n };
    const log = (this.hanStallLog[f] ??= []);
    log.push(e); if (log.length > 40) log.splice(0, log.length - 40);
    this.note(f, `停滞の検知:${kinds.join("/")}${rest ? `(${rest}のため、停滞に数えない)` : ` → ${actions.join("/")}`}`);
  }

  /**
   * Version 71:史実重視のモード(仮想シナリオ)の、西晋の朝廷の混乱。史実の西晋は、八王の乱(〜306年)と永嘉の乱(311年)・長安の陥落(316年)の
   * あいだ、皇族の争いと飢饉で、周りの胡族の自立を抑えられなかった。江南に移った晋(東晋)は、北への大きな遠征を控えた(祖逖・桓温の北伐は限られた)。
   * それを、攻めるときに要る勝算(1.6倍・1.3倍)と、司馬氏でない国への新しい宣戦の見込み(0.35倍・0.5倍)で表す。戦闘の強さは変えない。
   * Version 70 の試験Eで、楚・漢がいなくても西晋が312年までに中国本土をほぼ一つにし、史実の国々が生まれなかったため
   */
  histStrain(f: string): { attack: number; odds: number; label: string } | null {
    // Version 72:東海王 司馬越の国も、八王の乱のあいだは同じく乱れている(劉淵の漢を早くに滅ぼさないため)
    if (!scenario.virtual || this.c.historyMode !== "historic" || (f !== "jin" && f !== "yue")) return null;
    if (!(this.c.rulerOf(f)?.name ?? "").startsWith("司馬")) return null;
    const y = this.c.calendar().year;
    if (y <= 316) return { attack: 1.6, odds: 0.35, label: "八王の乱・永嘉の乱で朝廷が乱れている" };
    const cap = this.capitalOf(f);
    if (cap && cap.lat < 33.5) return { attack: 1.3, odds: 0.5, label: "江南に移った晋の朝廷は、北への大きな遠征を控える" };
    return null;
  }

  /**
   * Version 71:史実重視のモード(仮想シナリオ)では、史実の国(楚・漢でない国)は、民の違う属国(鮮卑の諸部・高句麗・百済・新羅など)や、
   * 史実の重要人物が君主の属国を、平和のうちに併合しない(史実でも、これらは名目の臣従で自治を保ち、のちに前燕・北魏などを建てた)。
   * Version 70 の試験Eで、西晋が属国の慕容部・拓跋部・段部・宇文部を309〜312年に併合し、後の史実の国々の前提が失われたため。
   * 戦争での征服は、これまでどおり起こりうる
   */
  protectsVassal(f: string, v: string): boolean {
    if (!scenario.virtual || this.c.historyMode !== "historic" || this.hanType(f)) return false;
    const pf = scenario.factions.find((x) => x.id === f)?.people ?? "";
    const pv = scenario.factions.find((x) => x.id === v)?.people ?? "";
    if (pf && pv && pf.slice(0, 1) !== pv.slice(0, 1)) return true;
    const r = this.c.rulerOf(v);
    const st = r ? this.c.history?.agents.status[r.id] : undefined;
    return !!st && (st.state === "active" || st.state === "founded");
  }

  /** 仮想シナリオの漢:その国が国家目標の地域(西域・シルクロード・失った都市)にあるか */
  goalRegion(f: string, g: string): boolean {
    const goals = this.hanGoals(f);
    if (!goals.length) return false;
    const theirs = this.citiesOf(g);
    // 西域・シルクロードは、中国本土の6割以上を持つか、天下統一のあとだけ(建国期の無謀な遠征を避ける)
    const west = (goals.includes("西域遠征") || goals.includes("シルクロードの支配")) && (this.c.court.coreShare(f) >= 0.6 || this.c.history?.flags.vh_unified === f);
    if (west && theirs.some((k) => k.lon < 101)) return true;
    if (goals.includes("失地回復") && theirs.some((k) => this.c.court.lostCities[f]?.includes(k.id))) return true;
    return false;
  }

  /**
   * 朝貢・称藩(Version 68。仮想シナリオ):宣戦する前に、相手が自ら朝貢・称藩を申し出るか。申し出があれば、攻める側(AI)は受けるかを決める。
   * 中国統一を目指す覇王型・軍神型の皇帝は、中国本土の国の申し出を半分は断って攻める。攻める側がプレイヤーなら、申し入れとして届く
   */
  trySubmission(f: string, g: string, day: number): boolean {
    const kind = submissionOffer(this.c, f, g, (x) => this.strengthOf(x));
    if (!kind) return false;
    if (f === this.c.playerFactionId) { this.c.propose(g, kind); return true; }
    const t = this.hanType(f);
    const core = this.citiesOf(g).some((k) => k.lon >= 96);
    const refuse = core && (t === "覇王型" || t === "軍神型") && this.hanGoals(f).includes("中国統一") && chance(`${day}|${f}|${g}|refuse`) < 0.5;
    this.note(f, `${this.name(g)}が攻められる前に${kind === "tribute" ? "朝貢" : "称藩"}を申し出た(${refuse ? "断って攻める" : "受けて属国にする"})`);
    if (refuse) return false;
    acceptSubmission(this.c, g, f, kind);
    return true;
  }

  /** 相手の実際に向けられる力(Version 69):ほかの国(自国以外)と戦っていれば3割引き、自国の同盟国がすでに相手と戦っていれば、その力の4割を引く */
  effectiveRivalPower(f: string, g: string): number {
    let pw = this.strengthOf(g);
    const engaged = scenario.factions.filter((h) => h.id !== f && h.id !== g && this.isLive(h.id) && this.c.atWar(g, h.id)).reduce((s2, h) => s2 + this.strengthOf(h.id), 0);
    if (engaged >= pw * 0.3) pw *= 0.7;
    const help = scenario.factions.filter((a) => a.id !== f && a.id !== g && this.isLive(a.id) && this.c.relationOf(f, a.id) === "alliance" && this.c.atWar(a.id, g)).reduce((s2, a) => s2 + this.strengthOf(a.id) * 0.4, 0);
    return Math.max(pw * 0.3, pw - help);
  }

  /**
   * 停滞の診断(Version 69):国が拡大できない理由を調べて記録し(内部の記録と停滞の記録)、打てる手を打つ。
   * 調べること:条約・属国の関係で宣戦できない/相手が強い/軍団の不足/財政・兵糧の不足/軍団が動かない/長い戦争の膠着/
   * 君主の消極性/攻める道が無い/守備兵の上限で蓄えが兵にならない/関心の外。
   * 手:①相手が強いときは、ほかの大国と同盟を結んで共に当たる ②蓄えが多ければ、開発と軍団に回す(act で使う)
   * ③ほかの国と戦っている相手・同盟国が戦っている相手は、手薄とみて宣戦の比べに入れる(effectiveRivalPower)。攻撃の頻度や戦いの強さは上げない
   */
  private diagnoseStall(f: string, p: StrategyProfile, pers: Personality, power: number, mine: City[], enemies: Faction[], rep: ReturnType<Campaign["economy"]["report"]>, purse: { gold: number; grain: number }, posture: Posture, broke: boolean, hungry: boolean, day: number): void {
    const reasons: string[] = [], actions: string[] = [], rivals: { name: string; why: string }[] = [];
    const ratioNeed = p.warRatio * (1 - 0.25 * pers.aggr + 0.15 * pers.caution) * 0.7;
    const others = scenario.factions.filter((g) => g.id !== f && !g.passive && this.isLive(g.id) && this.citiesOf(g.id).length > 0 && this.reachable(f, g.id, p));
    let treaty = 0, strong = 0;
    for (const g of others) {
      const rel = this.c.relationOf(f, g.id);
      const why: string[] = [];
      if (["alliance", "nonaggression", "vassal"].includes(rel) || this.c.diplo.overlord[g.id] === f || this.c.diplo.overlord[f] === g.id) { why.push(rel === "vassal" || this.c.diplo.overlord[g.id] === f ? "属国" : "条約"); treaty++; }
      else if (rel === "war") why.push("戦争中");
      else {
        const eff = this.effectiveRivalPower(f, g.id);
        if (power < eff * ratioNeed) { why.push(`国力で劣る(${Math.round(power)}対${Math.round(eff)})`); strong++; }
        if (this.c.relationAge(f, g.id) < 360) why.push("関係が変わって1年たたない");
        if (this.interestIn(f, g.id) < 0.3) why.push("戦略の関心の外");
      }
      rivals.push({ name: g.name, why: why.join("・") || "宣戦できる" });
    }
    if (!others.length) reasons.push("届く範囲に相手がいない");
    if (others.length && treaty === others.length) reasons.push("届く相手がすべて同盟・不可侵・属国の関係(宣戦できない)");
    if (strong) reasons.push(`届く相手のうち${strong}国が、自国より強い(宣戦に要る国力の比に届かない)`);
    const armies = this.c.armies.filter((s) => s.army.factionId === f);
    if (armies.length < 2) reasons.push(`軍団が少ない(${armies.length})`);
    if (broke) reasons.push("財政が赤字で蓄えが少ない");
    if (hungry) reasons.push("兵糧が足りない");
    if (enemies.length && armies.length && armies.every((s) => s.status === "camping" && !this.opOf(s.army.id))) reasons.push("戦争中なのに、軍団が動いていない(攻める目標が見つからない)");
    for (const g of enemies) {
      const age = Math.min(this.c.relationAge(f, g.id), day), lastCap = this.lastCapture[this.pairKey(f, g.id)] ?? -99999;
      if (age > 1080 && day - lastCap > 1080) reasons.push(`${this.name(g.id)}との戦争が${Math.round(age / 360)}年続き、都市を取れていない`);
    }
    if (pers.aggr < -0.2 || posture === "develop" || posture === "diplomacy") reasons.push(`君主の方針が消極的(方針:${POSTURE_LABEL[posture]}・攻撃性${pers.aggr.toFixed(2)})`);
    const cap = this.capitalOf(f);
    const nearFoe = others.filter((g) => this.c.relationOf(f, g.id) !== "alliance").flatMap((g) => this.citiesOf(g.id)).sort((a, b) => (cap ? distanceKm(a, cap) - distanceKm(b, cap) : 0))[0];
    if (cap && nearFoe && !this.c.pathBetween(cap, nearFoe)) reasons.push(`攻める道が見つからない(${cap.name}から${nearFoe.name})`);
    if (purse.gold > rep.expense.total * 24) reasons.push(`蓄え(金${Math.round(purse.gold)})が多いのに、守備兵の上限で兵にならない`);
    // 手①:相手が強いときは、ほかの大国と同盟を結ぶ(強い相手と同盟していない国のうち、いちばん強い国)
    const target = others.filter((g) => this.c.relationOf(f, g.id) !== "alliance" && this.c.diplo.overlord[g.id] !== f).sort((a, b) => this.strengthOf(b.id) - this.strengthOf(a.id))[0];
    if (strong && target) {
      const partner = scenario.factions.filter((a) => a.id !== f && a.id !== target.id && !a.passive && this.isLive(a.id) && this.citiesOf(a.id).length > 0 && !["war", "alliance"].includes(this.c.relationOf(f, a.id))
        && this.c.relationOf(a.id, target.id) !== "alliance" && this.c.diplo.overlord[a.id] !== target.id && a.id !== this.c.playerFactionId).sort((a, b) => this.strengthOf(b.id) - this.strengthOf(a.id))[0];
      if (partner) {
        const r = this.c.diplo.act(f, partner.id, "alliance");
        actions.push(`${partner.name}に同盟を申し入れる(${this.name(target.id)}に共に当たるため・${r.ok ? "結んだ" : "断られた"})`);
      }
    }
    if (this.hoard[f]) actions.push("蓄えを都市の開発(人口を増やし、募兵の上限を上げる)と軍団の編成に回す");
    if (strong) actions.push("ほかの国と戦っている相手・同盟国が戦っている相手を、手薄とみて宣戦の比べに入れる");
    const e: StallEntry = { day, date: this.c.dateText(), cities: mine.filter((k) => k.kind !== "pass").length, reasons, rivals: rivals.slice(0, 8), actions };
    const log = (this.stallLog[f] ??= []);
    log.push(e);
    if (log.length > 30) log.splice(0, log.length - 30);
    this.note(f, `停滞の診断:${reasons.join("/") || "理由を特定できない"}${actions.length ? ` → ${actions.join("/")}` : ""}`);
  }

  /**
   * 史実勢力の国家目標(Version 69。仮想シナリオ):史実の国家目標の相手なら、宣戦の候補の順で前に出す(0.3)。
   * 楚・漢の皇統の国・完全仮想のモードでは使わない
   */
  histGoalBonus(f: string, g: string): number {
    if (!scenario.virtual || this.c.historyMode === "virtual" || this.hanType(f)) return 0;
    const me = scenario.factions.find((x) => x.id === f)?.name ?? "", them = scenario.factions.find((x) => x.id === g)?.name ?? "";
    const goal = HIST_GOALS.find((x) => x.re.test(me));
    // Version 70:史実の重要人物の歴史的目標の相手(その人物がいる国だけ。補助の強さで重みが変わる)
    return Math.max(goal && goal.tr.test(them) ? 0.3 : 0, this.c.history?.agents.targetBonus(f, g) ?? 0);
  }
  /** 史実勢力の国家目標の文(画面・記録用) */
  histGoalOf(f: string): string | null {
    const me = scenario.factions.find((x) => x.id === f)?.name ?? "";
    return HIST_GOALS.find((x) => x.re.test(me))?.goal ?? null;
  }

  /** 漢の国の停滞:拡大の目標があるのに、10年のあいだ都市が増えていない(統一したあとは数えない) */
  hanStalled(f: string, day: number): boolean {
    const n = this.citiesOf(f).filter((k) => k.kind !== "pass").length;
    const g = (this.lastGrowth[f] ??= { day, cities: n });
    if (n > g.cities) { g.day = day; g.cities = n; }
    else if (n < g.cities) g.cities = n;
    if (this.c.court.coreShare(f) >= 0.8 || !this.hanGoals(f).some((x) => EXPAND_GOALS.includes(x))) return false;
    return day - g.day > 3600;
  }

  /** 実際に戦える相手か:国境を接するか、都市が届く距離にある(海の向こう・遠くの1都市の国との「届かない戦争」を除く) */
  reachable(f: string, g: string, p: StrategyProfile): boolean {
    if (this.c.diplo.neighbors(f, g)) return true;
    const mine = this.citiesOf(f), theirs = this.citiesOf(g);
    if (!mine.length || !theirs.length) return false;
    let d = Infinity;
    for (const a of mine) for (const b of theirs) d = Math.min(d, distanceKm(a, b));
    return d < p.reachKm * 2.4;
  }

  factionPersonality(f: string): Personality {
    const ruler = this.c.rulerOf(f);
    const base = { ...this.personalityOf(ruler) };
    // 仮想シナリオの漢(宣帝の血統の君主):能力値からではなく、皇帝の型と固有特性から性格を決める(Version 67)。
    // 能力値から決めると、能力の高い君主ほど「外交型」になり、戦争のないときに拡大も軍備もしなくなっていた(Version 64 の滅亡の原因)
    // 即位の前(楚王の時代)は、これまでどおり能力値から決める(型の性格は、建国期には無謀な多方面の戦争を招いた)。
    // 漢の皇帝になってからは、型と能力値を半分ずつ合わせ、固有特性の傾き(ai)を足す
    const ht = this.hanType(f);
    if (ht && this.c.court.openReign(f)?.personId === ruler?.id) {
      const t = TYPE_PERSONALITY[ht] ?? TYPE_PERSONALITY["万能型"];
      const b = aiBias(factionTraitEffects(f, Math.floor(this.c.day)));
      const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
      const mix = (k: "aggr" | "caution" | "logistics" | "mobility" | "diplomacy" | "unify") => (t[k] + base[k]) / 2;
      return { aggr: clamp1(mix("aggr") + b.aggr * 0.5), caution: mix("caution"), logistics: mix("logistics"), mobility: mix("mobility"), diplomacy: clamp1(mix("diplomacy") + b.diplomacy * 0.5), unify: clamp1(mix("unify") + b.unify * 0.5), label: `${ht}(${ruler?.name ?? ""})` };
    }
    const table = rules.personalities.people as Record<string, Personality>;
    const adviser = persons.find((p) => p.factionId === f && p.id !== ruler?.id && (p.role === "minister" || p.role === "strategist") && table[p.id] && this.c.personStatus(p.id) === "active");
    if (adviser) {
      const a = table[adviser.id];
      for (const k of ["aggr", "caution", "logistics", "mobility", "diplomacy", "unify"] as const) base[k] = base[k] * 0.65 + a[k] * 0.35;
      base.label = `${base.label}+${adviser.name}(${a.label})`;
    }
    return base;
  }

  /** 生きている国か(滅亡しておらず、都市を持っている) */
  isLive(f: string): boolean {
    return !scenario.factions.find((x) => x.id === f)?.fallen && this.c.cities.some((c) => scenario.cityOwners[c.id] === f);
  }

  private pairKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  private enemyCitiesOf(f: string): City[] {
    return this.c.cities.filter((c) => this.c.atWar(f, scenario.cityOwners[c.id]));
  }

  /**
   * 都市の危うさ(Version 69):近くの敵の軍団の力(近いほど重い)を、守備兵(士気・城壁)と近くの自国の軍団の力で割り、
   * まわりの敵の都市(戦争相手が150km以内に持つ都市)の数を足したもの。0.3未満なら安全、0.6以上なら危険
   */
  cityDanger(f: string, city: City): { level: number; foeKm: number; foePower: number; own: number; enemyCities: number } {
    let foePower = 0, foeKm = 9999;
    for (const o of this.c.armies) {
      if (!this.c.atWar(f, o.army.factionId)) continue;
      const d = distanceKm(o.army, city);
      foeKm = Math.min(foeKm, d);
      if (d < 300) foePower += this.armyPower(o) * (1 - d / 300);
    }
    const cs = this.c.cityState(city);
    const own = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(city.defense ?? 40) + this.c.armies.filter((x) => x.army.factionId === f && distanceKm(x.army, city) < 80).reduce((s2, x) => s2 + this.armyPower(x), 0);
    const enemyCities = this.c.cities.filter((k) => k.kind !== "pass" && k.id !== city.id && distanceKm(k, city) < 150 && this.c.atWar(f, scenario.cityOwners[k.id] ?? "")).length;
    return { level: foePower / Math.max(1, own) + Math.min(0.6, enemyCities * 0.15), foeKm, foePower, own, enemyCities };
  }

  /** 安全な道か(Version 69):道が敵の軍団の30km以内も、戦争相手の都市の25km以内も通らない(出発の都市のそば20kmは除く)。補給路の安全も兼ねる */
  private safePath(f: string, from: City, to: City): ReturnType<Campaign["pathBetween"]> {
    const pth = this.c.pathBetween(from, to);
    if (!pth) return null;
    const hostile = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, from) < 900);
    const foeCities = this.c.cities.filter((k) => k.kind !== "pass" && this.c.atWar(f, scenario.cityOwners[k.id] ?? "") && distanceKm(k, from) < 900);
    for (const pt of pth.points) {
      if (distanceKm(pt, from) <= 20) continue;
      if (hostile.some((o) => distanceKm(o.army, pt) < 30) || foeCities.some((k) => distanceKm(k, pt) < 25)) return null;
    }
    return pth;
  }

  /**
   * 君主の身の安全(Version 68・69。仮想シナリオだけ)。3日に1度、君主のいる都市を調べる。
   * ・首都でない都市にいて危うい(危うさ0.6以上か、敵の軍団が200km以内)なら、首都か、いちばん安全な都市へ、安全な道で移る
   * ・首都でない都市にいて、そこも首都も安全(危うさ0.3未満・敵の軍団が250kmより遠い)になれば、首都へ戻る(原則)
   * ・軍団を率いて出ているとき・移動中は、ここでは扱わない(軍団の処理に任せる)。首都にいるときは、首都の防衛の退避が受け持つ
   * 移動は道に沿って日数をかけ、途中で捕まることもある(瞬間移動はしない)。
   * Version 68 の試験で、劉皓が前線の上邽に住んだまま捕らえられたため(68)、また逃げた先の長安に住み続けて捕らえられたため(69)
   */
  private rulerToSafety(f: string, cap: City): void {
    const ruler = this.c.rulerOf(f);
    if (!ruler || this.c.placement.travels[ruler.id]) return;
    if (this.c.armies.some((s) => s.army.factionId === f && s.army.commanderId === ruler.id)) return;
    const loc = this.c.placement.locationOf(ruler.id);
    if ((loc.kind !== "city" && loc.kind !== "court") || !loc.cityId || loc.cityId === cap.id) return;
    const here = this.c.cities.find((k) => k.id === loc.cityId);
    if (!here || scenario.cityOwners[here.id] !== f) return;
    const day = Math.floor(this.c.day);
    const last = (this.capDefDay[f] ??= {});
    const dh = this.cityDanger(f, here), dc = this.cityDanger(f, cap);
    const go = (m: City, pth: NonNullable<ReturnType<Campaign["pathBetween"]>>, why: string): void => {
      this.c.placement.startTravel(ruler.id, here.id, m.id, pth.points, pth.km, why);
      if (this.c.postOf(ruler.id)?.id === here.id) this.c.cityStates[here.id] = { ...this.c.cityState(here), governorId: null };
      last.rulerSafe = day;
      this.note(f, `君主${ruler.name}が、${why}(道のり${Math.round(pth.km)}km・${here.name}の危うさ${dh.level.toFixed(2)})`);
    };
    if (dh.level >= 0.6 || dh.foeKm < 200) {
      if (day - (last.rulerSafe ?? -9999) < 20) return;
      // 退避:首都が安全で道も安全なら首都へ。だめなら、ここより十分に安全な自国の都市(危うさの低い順・格の高い順)
      const capPath = dc.level < 0.5 && dc.foeKm > 150 ? this.safePath(f, here, cap) : null;
      if (capPath) { this.st(f).rulerEvacuations++; go(cap, capPath, `敵の迫る${here.name}を離れ、首都${cap.name}へ移る`); this.c.addNews(`${this.name(f)}の君主${ruler.name}が、敵の迫る${here.name}から首都${cap.name}へ移りました`); return; }
      const cands = this.citiesOf(f).filter((x) => x.id !== here.id && x.kind !== "pass").map((x) => ({ x, d: this.cityDanger(f, x) }))
        .filter((o) => o.d.level < Math.min(0.4, dh.level - 0.2) && o.d.foeKm > 250).sort((a, b) => a.d.level - b.d.level || cityLevelOf(b.x) - cityLevelOf(a.x)).slice(0, 6);
      for (const o of cands) {
        const pth = this.safePath(f, here, o.x);
        if (!pth) continue;
        this.st(f).rulerEvacuations++;
        go(o.x, pth, `敵の迫る${here.name}を離れ、安全な${o.x.name}へ移る`);
        this.c.addNews(`${this.name(f)}の君主${ruler.name}が、敵の迫る${here.name}から${o.x.name}へ移りました`);
        return;
      }
      return;
    }
    // 首都への帰還:ここも首都も安全になって30日たてば、首都へ戻る
    if (dh.level < 0.3 && dh.foeKm > 250 && dc.level < 0.3 && dc.foeKm > 250 && day - (last.rulerSafe ?? -9999) >= 30 && day - (last.rulerHome ?? -9999) >= 60) {
      last.rulerHome = day;
      const pth = this.safePath(f, here, cap);
      if (!pth) return;
      this.st(f).rulerReturns = (this.st(f).rulerReturns ?? 0) + 1;
      go(cap, pth, `危険が去ったため、首都${cap.name}へ戻る`);
    }
  }

  /**
   * Version 71:君主が率いる軍団の身の安全(3日に1度)。作戦のない(または到着して待つ)君主の軍団が、関所や危うい都市(危うさ1.0以上)に
   * とどまっていれば、安全な自国の都市へ退く(Version 70 の s21:劉皓が前線の函谷関にとどまって捕らわれた)。戦いの最中は扱わない
   */
  private rulerArmySafety(f: string): void {
    const ruler = this.c.rulerOf(f);
    if (!ruler) return;
    const s = this.c.armies.find((x) => x.army.factionId === f && x.army.commanderId === ruler.id);
    if (!s || s.status === "fighting" || s.status === "marching") return;
    const op = this.opOf(s.army.id);
    if (op && (op.status === "retreating" || !op.arrived)) return;
    const at = this.c.cities.find((k) => distanceKm(k, s.army) < 25 && scenario.cityOwners[k.id] === f);
    const hostile = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, s.army) < 200);
    if (!hostile.length) return;
    const foe = hostile.reduce((n, o) => n + this.armyPower(o) * (1 - distanceKm(o.army, s.army) / 200), 0);
    const danger = at ? this.cityDanger(f, at).level : foe / Math.max(1, this.armyPower(s));
    if (!(at?.kind === "pass" && danger >= 0.6) && danger < 1.0) return;
    const day = Math.floor(this.c.day);
    const last = (this.capDefDay[f] ??= {});
    if (day - (last.royalArmy ?? -9999) < 15) return;
    last.royalArmy = day;
    const mine = this.citiesOf(f);
    const to = this.safeRetreat(s, mine);
    if (!to || distanceKm(to, s.army) < 25) return;
    if (op) { op.status = "retreating"; this.st(f).retreats++; }
    if (this.goTo(s, to.lon, to.lat)) this.note(f, `${s.army.name}(君主${ruler.name}が率いる)が、${at ? `${at.kind === "pass" ? "関所の" : ""}${at.name}` : "野営地"}の危うさ(${danger.toFixed(2)})を避けて${to.name}へ退く`);
  }

  // ===== 毎日 =====
  /** 1日に1度呼ぶ。勢力ごとに、月に1度の情勢分析と、難易度で決まる間隔の行動 */
  daily(day: number): void {
    const p = this.profile();
    scenario.factions.forEach((f, i) => {
      if (f.id === this.c.playerFactionId || f.passive || f.fallen) return;
      if (this.citiesOf(f.id).length === 0) return;
      if ((day + i) % rules.plan.analyzeEvery === 0) this.analyze(f.id, p, day);
      // 首都の見張り(Version 42):3日ごとに、首都へ迫る敵を調べ、増兵・呼び戻し・君主の退避・停戦を考える
      if ((day + i) % 3 === 0) {
        const cap = this.capitalOf(f.id);
        if (cap) {
          const all = this.c.armies.filter((s) => s.army.factionId === f.id);
          const idle = (): ArmyState[] => all.filter((s) => this.c.armies.includes(s) && s.status !== "fighting" && s.status !== "marching" && !s.returnCityId && !s.mergeInto && !this.opOf(s.army.id) && !this.c.diplo.aidOf(s.army.id) && !this.c.history?.taggedArmy(s.army.id));
          this.capitalDefense(f.id, p, this.citiesOf(f.id), cap, idle, undefined);
          if (scenario.virtual) this.rulerToSafety(f.id, cap);
          if (scenario.virtual && this.hanType(f.id) && this.hanMode !== "A") this.rulerArmySafety(f.id);
        }
      }
      if ((day + i) % p.interval !== 0) return;
      this.act(f.id, p);
    });
    if (day % 90 === 45) this.c.diplo.aiQuarter(p.aggression, p.warRatio);
    // Version 72:捕らわれた自国の人を取り戻す外交(季節に1度)
    if (day % 90 === 60) this.c.aiRecoverCaptives();
    if (scenario.virtual && day % 360 === 200) collectTribute(this.c);
  }

  // ===== 情勢分析と戦略方針(月に1度) =====
  private analyze(f: string, p: StrategyProfile, day: number): void {
    const mine = this.citiesOf(f);
    const pers = this.factionPersonality(f);
    const power = this.strengthOf(f);
    const rep = this.c.economy.report(f);
    const purse = this.c.factionStates[f] ?? { gold: 0, grain: 0 };
    // 戦争の相手は、生きている国だけ(都市を失った国との戦争は、数えない。これが300年開始の膠着の原因だった)
    const allEnemies = scenario.factions.filter((g) => g.id !== f && this.c.atWar(f, g.id) && this.isLive(g.id));
    // 仮想シナリオ(Version 67):届かない戦争は、方針と宣戦の枠に数えない。2年以上続けば和平を申し入れる
    const enemies = scenario.virtual ? allEnemies.filter((g) => this.reachable(f, g.id, p)) : allEnemies;
    if (scenario.virtual) for (const g of allEnemies) {
      if (enemies.includes(g) || Math.min(this.c.relationAge(f, g.id), day) < 720 || chance(`${day}|${f}|${g.id}|farpeace`) > 0.3) continue;
      if (g.id === this.c.playerFactionId) { this.c.propose(f, "peace"); continue; }
      const r = this.c.diplo.act(f, g.id, chance(`${day}|${f}|${g.id}|farcf`) < 0.5 ? "ceasefire" : "peace");
      this.note(f, `届かない${this.name(g.id)}との戦争をやめる(${r.ok ? "和平・停戦" : "断られた"})`);
    }
    const enemyPower = enemies.reduce((s, g) => s + this.strengthOf(g.id), 0);
    const cap = this.capitalOf(f);
    // 国境の脅威:自国の都市に近い敵の軍団の力
    const threat = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && mine.some((m) => distanceKm(m, o.army) < rules.plan.homeGuardKm)).reduce((s, o) => s + this.armyPower(o), 0);
    const stability = this.c.court.stability[f] ?? 60;
    const broke = rep.net < 0 && purse.gold < rep.expense.total * 2;
    const hungry = purse.grain < rep.expense.grain * 2;
    const weakestEnemy = enemies.map((g) => ({ g, pw: this.strengthOf(g.id) })).sort((a, b) => a.pw - b.pw)[0];
    // 同盟国・属国の動き:同盟国が戦っている相手は、共通の敵になる
    const allies = scenario.factions.filter((g) => this.isLive(g.id) && g.id !== f && ["alliance", "vassal"].includes(this.c.relationOf(f, g.id)));
    const share = power / Math.max(1, scenario.factions.filter((g) => this.isLive(g.id)).reduce((s, g) => s + this.strengthOf(g.id), 0));

    // 軍備増強:前の月より「兵力不足」での見送りが増えていれば、この月は募兵と軍団の編成を増やす
    const short = this.st(f).notLaunched["兵力不足"] ?? 0;
    const wasBuild = this.buildUp[f];
    // Version 70:史実の重要人物の歴史的目標(史実重視のモード):軍備を計画的に増強する(財政が赤字でないとき)
    this.buildUp[f] = (short - (this.shortSeen[f] ?? short) >= 3 || !!this.c.history?.agents.buildUp(f)) && !(rep.net < 0);
    this.shortSeen[f] = short;
    if (this.buildUp[f] && !wasBuild) {
      this.st(f).buildUps++;
      this.note(f, "兵が足りず出兵できないため、軍備を増強する(募兵と軍団の編成を増やす)");
    }

    // 膠着した戦争:3年以上戦って、どちらも都市を奪えていなければ、和平・停戦を申し入れる。ずっと小さな相手には従属を求める
    for (const g of enemies) {
      const age = this.c.relationAge(f, g.id);
      const last = this.lastCapture[this.pairKey(f, g.id)] ?? -99999;
      if (Math.min(age, day) < 1080 || day - last < 1080) continue;
      if (chance(`${day}|${f}|${g.id}|stale`) > 0.25) continue;
      const theirs = this.strengthOf(g.id);
      if (g.id === this.c.playerFactionId) {
        this.c.propose(f, "peace");
        this.st(f).peaceTries++;
        this.note(f, `${this.name(g.id)}との戦争が3年以上膠着したため、和平を申し入れる`);
        continue;
      }
      if (power > theirs * 4) {
        const r = this.c.diplo.act(f, g.id, "vassal");
        this.st(f).vassalDemands++;
        this.note(f, `膠着した${this.name(g.id)}に従属を求める(${r.ok ? "受け入れ" : "拒否"})`);
        if (r.ok) continue;
      }
      // 仮想シナリオの漢(Version 68):弱い相手でも、3年動かない戦争はやめて宣戦の枠を空ける(届かない小国との戦争で止まらない)
      if (power < theirs * 1.5 || posture_hint(pers) || (scenario.virtual && !!this.hanType(f))) {
        const r = this.c.diplo.act(f, g.id, chance(`${day}|${f}|${g.id}|cf`) < 0.5 ? "ceasefire" : "peace");
        this.st(f).peaceTries++;
        this.note(f, `${this.name(g.id)}との戦争が3年以上膠着したため、${r.ok ? "和平・停戦を結んだ" : "和平・停戦を申し入れたが断られた"}`);
      }
    }

    let posture: Posture;
    let reason: string;
    if (threat > power * (0.55 - 0.15 * pers.aggr + 0.15 * pers.caution) || stability < 25) {
      posture = "defend";
      reason = stability < 25 ? `国内が不安定(安定度${Math.round(stability)})なため守りを固める` : `国境に敵の軍団(兵力の目安${Math.round(threat)})が迫るため防衛を優先`;
    } else if (this.c.palace.active && this.c.palace.factionId === f && this.c.palace.affairs.unrest() >= 0.6) {
      // 皇帝生活モード:後宮の争い・皇后の廃立で宮廷が揺れているあいだは、重臣(戦略AI)は外征を控えて内を固める
      posture = "develop";
      reason = `後宮の争いで宮廷が揺れている(揺れ ${Math.round(this.c.palace.affairs.unrest() * 100)})ため、外征を控えて内を固める`;
    } else if (broke || hungry) {
      posture = "develop";
      reason = broke ? "財政が赤字で蓄えも乏しいため内政を優先" : "兵糧が乏しいため内政を優先";
    } else if (scenario.virtual && this.hanType(f) && enemies.length && enemyPower > power * 0.85) {
      // 仮想シナリオの漢(Version 68):いちばん弱い敵ではなく、戦っている相手の総力で判断する(建国期の多方面の戦争で滅ぶのを防ぐ)
      posture = "defend";
      reason = `戦っている相手の総力(${Math.round(enemyPower)})が自国(${Math.round(power)})に迫るため、守りを固めて戦線を広げない`;
    } else if (enemies.length && weakestEnemy && power > weakestEnemy.pw * (1.1 - 0.3 * pers.aggr)) {
      posture = (pers.unify > 0.5 && share > 0.3) || share > 0.5 ? "unify" : "invade";
      reason = `${this.name(weakestEnemy.g.id)}より兵力で優る(${Math.round(power)}対${Math.round(weakestEnemy.pw)})ため攻勢に出る`;
    } else if (enemies.length) {
      posture = "defend";
      reason = `敵(${enemies.map((g) => this.name(g.id)).join("・")})の兵力(${Math.round(enemyPower)})が大きいため守勢`;
    } else if (pers.diplomacy > 0.35 && pers.aggr < 0.2) {
      posture = "diplomacy";
      reason = `戦争をしておらず、君主の性格(${pers.label})から外交で勢力を保つ`;
    } else if (pers.aggr + pers.unify * 0.5 > 0.15 || rep.net > rep.expense.total * 0.3) {
      posture = (pers.unify > 0.5 && share > 0.3) || share > 0.5 ? "unify" : "expand";
      reason = `財政に余裕があり(収支${Math.round(rep.net)})、勢力の拡大をねらう`;
    } else {
      posture = "develop";
      reason = "戦争がなく、内政で国力を蓄える";
    }
    // 仮想シナリオの漢:国家目標で方針を決め直す(戦争がなく、財政・兵糧・国内が落ち着いていれば、拡大の目標のある皇帝は外へ出る)
    const goals = this.hanGoals(f);
    if (goals.length && !enemies.length && !broke && !hungry && stability >= 25 && (posture === "diplomacy" || posture === "develop")) {
      const g = goals.find((x) => EXPAND_GOALS.includes(x));
      if (g) {
        posture = share > 0.3 || g === "中国統一" ? "unify" : "expand";
        reason = `国家目標「${g}」のため、勢力を広げる(皇帝の型:${pers.label})`;
      } else if (posture === "diplomacy") {
        posture = "develop";
        reason = `国家目標「${goals[0]}」のため、内を固める(皇帝の型:${pers.label})`;
      }
    }
    if ((goals.includes("軍事力の強化") || goals.includes("軍制改革")) && !broke && rep.net > 0) this.buildUp[f] = true;
    // 国内安定:国内が揺れているあいだ(安定50未満)は、攻めずに内を固める
    if (goals.includes("国内安定") && stability < 50 && !enemies.length && posture !== "defend") { posture = "develop"; reason = `国家目標「国内安定」:安定${Math.round(stability)}のため、内を固める`; }
    // 治世の基本方針(Version 69):皇帝の型の方針を、国の情勢で調整して行いに反映する(不自然な固執をしない)
    const pol = scenario.virtual ? this.c.court.policyOf(f) : undefined;
    if (pol) {
      const invaded = threat > power * 0.35 || (enemies.length > 0 && enemyPower > power * 0.6);
      // 侵攻を受けていれば、文化・外交・民生の方針の皇帝でも軍備を整える
      if (invaded && pol.military < 0.6) {
        if (!this.buildUp[f]) this.note(f, `侵攻を受けているため、方針(${pol.label})を改め、軍備を整える`);
        this.buildUp[f] = true;
      }
      // 財政難なら、外征の方針の皇帝でも新しい戦争を控えて、内政を立て直す(財政が破綻するまで戦い続けない)
      if (broke && pol.expansion >= 0.7 && posture !== "defend" && !enemies.length) { posture = "develop"; reason = `財政が苦しいため、方針(${pol.label})を改め、内政を立て直す`; }
      // 拡大を重んじない方針(民生・安定・文化・外交):拡大の国家目標が無く、平時なら、内を固める
      if (pol.expansion <= 0.3 && !enemies.length && !invaded && (posture === "unify" || posture === "expand") && !goals.some((x) => EXPAND_GOALS.includes(x))) { posture = "develop"; reason = `治世の方針「${pol.label}」のため、内を固める`; }
      // 軍事を重んじる方針(覇王型・軍神型):財政に余裕があれば、平時も軍備を増やす
      if (pol.military >= 0.9 && !broke && rep.net > 0) this.buildUp[f] = true;
    }
    // 戦況の悪化(Version 68):戦っている相手の総力が自国の1.4倍を超え、2年で都市を3つ以上失っていれば、いちばん強い相手に和平・停戦を申し入れる(半年に1度)
    if (scenario.virtual && this.hanType(f) && enemies.length && enemyPower > power * 1.4 && day % 180 < 30) {
      const lostRecent = (this.c.court.lostCities[f] ?? []).length;
      const strong = [...enemies].sort((a, b) => this.strengthOf(b.id) - this.strengthOf(a.id))[0];
      if (lostRecent >= 3 && strong && strong.id !== this.c.playerFactionId && Math.min(this.c.relationAge(f, strong.id), day) >= 360) {
        const r = this.c.diplo.act(f, strong.id, chance(`${day}|${f}|badcf`) < 0.5 ? "ceasefire" : "peace");
        this.note(f, `戦況が悪いため、${this.name(strong.id)}に和平・停戦を申し入れる(${r.ok ? "結んだ" : "断られた"})`);
      } else if (lostRecent >= 3 && strong?.id === this.c.playerFactionId) this.c.propose(f, "peace");
    }
    if (goals.length && !broke && this.hanStalled(f, day)) {
      if (!this.buildUp[f]) this.note(f, "10年のあいだ領土が増えていないため、軍備を増強し、攻める機会を探す(停滞の打開)");
      this.buildUp[f] = true;
    }
    // 周辺勢力の属国化:3か月に1度、国力が4分の1に満たない隣国に、従属を求める
    if (goals.includes("周辺勢力の属国化") && day % 90 < 30 && !broke) {
      const weak = scenario.factions.filter((g) => !g.fallen && !g.passive && g.id !== f && g.id !== this.c.playerFactionId && this.isLive(g.id) && this.c.diplo.neighbors(f, g.id) && this.c.diplo.overlord[g.id] !== f
        && !["war", "alliance", "vassal"].includes(this.c.relationOf(f, g.id)) && this.strengthOf(g.id) * 4 < power).sort((a, b) => this.strengthOf(a.id) - this.strengthOf(b.id))[0];
      if (weak && chance(`${day}|${f}|${weak.id}|goalvassal`) < 0.5 * Math.min(1.6, factionTraitEffects(f, day).reduce((m, e) => m * (e.vassal ?? 1), 1))) {
        const r = this.c.diplo.act(f, weak.id, "vassal");
        this.st(f).vassalDemands++;
        this.note(f, `国家目標「周辺勢力の属国化」:${weak.name}に従属を求める(${r.ok ? "受け入れ" : "拒否"})`);
      }
    }
    const prev = this.posture[f];
    if (!prev || prev.posture !== posture) {
      if (prev) this.st(f).postureChanges++;
      this.posture[f] = { posture, reason, since: day };
      this.note(f, `方針を「${POSTURE_LABEL[posture]}」にする — ${reason}`);
    } else prev.reason = reason;

    this.westPlan(f, power, posture, pers, day, rep.net > 0 && purse.gold > rep.expense.total * 4);

    // 属国の併合:5年以上従えた、国力が1割5分に満たない属国は、平和のうちに併合することがある(西域の小国は自治を保つので除く)
    for (const [v, o] of Object.entries(this.c.diplo.overlord)) {
      if (o !== f || v === this.c.playerFactionId || !this.isLive(v)) continue;
      // 朝貢国(Version 68)は自治を保つので、併合しない
      if (this.c.diplo.tributary[v]?.kind === "tribute") continue;
      const vc = this.citiesOf(v);
      if (vc.every((k) => k.lon < 96)) continue;
      if (this.c.relationAge(f, v) < 1800 || this.strengthOf(v) > power * 0.15) continue;
      if (this.protectsVassal(f, v)) continue;
      if (chance(`${day}|${f}|${v}|annex`) > 0.08) continue;
      const vn = this.name(v);
      this.c.annex(v, f);
      this.st(f).annexed++;
      this.note(f, `長く従えてきた${vn}を併合した`);
      this.c.addNews(`${this.name(f)}が属国の${vn}を併合しました`);
    }

    // 仮想シナリオの漢(Version 67):国家目標「西域遠征」「シルクロードの支配」の皇帝は、10年以上従えた西域の弱い属国を、直轄の地にする
    // (統一のあとも国家AIが止まらないように。西域の属国は、ふつうは自治を保つ)
    {
      const hg = this.hanGoals(f);
      if ((hg.includes("西域遠征") || hg.includes("シルクロードの支配")) && this.c.court.coreShare(f) >= 0.6) {
        for (const [v, o] of Object.entries(this.c.diplo.overlord)) {
          if (o !== f || v === this.c.playerFactionId || !this.isLive(v)) continue;
          if (!this.citiesOf(v).every((k) => k.lon < 101)) continue;
          if (this.c.relationAge(f, v) < 3600 || this.strengthOf(v) > power * 0.1) continue;
          const silk = this.citiesOf(v).some((k) => this.c.trade.market(k) > 0) && hg.includes("シルクロードの支配");
          if (chance(`${day}|${f}|${v}|westannex`) > (silk ? 0.05 : 0.03)) continue;
          const vn = this.name(v);
          this.c.annex(v, f);
          this.st(f).annexed++;
          this.note(f, `国家目標「${silk ? "シルクロードの支配" : "西域遠征"}」:長く従えた${vn}を直轄の地にした`);
          this.c.addNews(`${this.name(f)}が、西域の属国の${vn}を直轄の地にしました`);
          break;
        }
      }
    }
    // 漢室再興(仮想シナリオ):劉皓の国は、漢の二つの都(洛陽・長安)を持つ国を討つ。その国が自国の属国なら、併合する
    if (scenario.virtual && this.hanType(f)) {
      // Version 71:戦略B・C では、二都への宣戦は好機・江南のあと・段階3以降だけ(都の歴史の重みだけで北へ出ない)
      for (const id of this.northActive(f) ? ["luoyang", "changan"] : []) {
        const o = scenario.cityOwners[id];
        if (!o || o === f || !this.isLive(o)) continue;
        if (this.c.diplo.overlord[o] === f) {
          const on = this.name(o);
          this.c.annex(o, f);
          this.note(f, `漢の都(${this.c.cities.find((k) => k.id === id)?.name})を持つ属国の${on}を併合した(漢室再興)`);
          this.c.addNews(`${this.name(f)}が、漢の都を持つ属国の${on}を併合しました`);
          continue;
        }
        const rel = this.c.relationOf(f, o);
        if (rel === "war" || rel === "alliance" || this.c.relationAge(f, o) < 180) continue;
        // Version 70:実際の戦いの力で比べる(双方を同じ式で)
        if (this.hanMayTarget(f, o) && this.warPower(f) >= this.warPower(o) * 1.2) {
          const r = this.c.diplo.act(f, o, "war");
          if (r.ok) {
            this.st(f).wars++;
            this.note(f, `漢の都(${this.c.cities.find((k) => k.id === id)?.name})を取り戻すため、${this.name(o)}に宣戦(漢室再興)`);
          }
        }
      }
      // 天下統一:漢の二つの都を持ち、戦争の相手がいないときは、中国本土で隣り合う最も強い国に宣戦する(属国・同盟国は除く。国力1.1倍以上のとき)
      const both = ["luoyang", "changan"].every((id) => scenario.cityOwners[id] === f);
      const atWarCore = scenario.factions.some((g) => g.id !== f && this.isLive(g.id) && this.c.atWar(f, g.id) && this.citiesOf(g.id).some((k) => k.lon >= 100));
      if (both && !atWarCore) {
        const rival = scenario.factions.filter((g) => g.id !== f && !g.passive && this.isLive(g.id) && this.c.diplo.overlord[g.id] !== f && !["alliance", "vassal", "war"].includes(this.c.relationOf(f, g.id))
          && this.c.relationAge(f, g.id) >= 180 && this.c.diplo.neighbors(f, g.id) && this.citiesOf(g.id).some((k) => k.lon >= 100))
          .sort((a, b) => this.strengthOf(b.id) - this.strengthOf(a.id))[0];
        if (rival && this.hanMayTarget(f, rival.id) && this.warPower(f) >= this.warPower(rival.id) * 1.1 && this.c.diplo.act(f, rival.id, "war").ok) {
          this.st(f).wars++;
          this.note(f, `天下統一のため、${rival.name}に宣戦(漢の都はすでに手中にある)`);
        }
      }
    }
    // 停滞の診断と国家戦略の見直し(Version 69):10年領土が増えていなければ、1年に1度、理由を調べて記録し、打てる手を打つ
    this.hoard[f] = false;
    if (scenario.virtual && this.hanType(f) && this.hanStalled(f, day)) {
      this.hoard[f] = purse.gold > rep.expense.total * 24 && !broke;
      const log = (this.stallLog[f] ??= []);
      if (!log.length || day - log[log.length - 1].day >= 360) this.diagnoseStall(f, p, pers, power, mine, enemies, rep, purse, posture, broke, hungry, day);
    }
    // 宣戦:拡大・統一の方針で、戦う相手がいないか少ないとき、弱い隣国を選ぶ(同盟・不可侵・従属の相手は除く)
    const wars = enemies.length;
    // 仮想シナリオの漢(Version 68):戦っている相手の総力が自国の4割を超えるあいだは、新しい戦争を始めない(戦線を広げすぎない)
    const hanBusy = scenario.virtual && !!this.hanType(f) && enemies.length > 0 && enemyPower > power * 0.4;
    // Version 70:楚・漢の段階的な国家戦略(段階・経路・漢室再興の使命・軍備・停滞の検知)
    if (scenario.virtual && this.hanType(f) && f !== this.c.playerFactionId) this.hanStrategy(f, p, power, mine, enemies, rep, purse, day, !!hanBusy);
    // 西域の小国(Version 70):領土を広げず、交易と親善を重んじる(3か月に1度、隣国と交易・親善)。攻められれば守り、強い国には臣従・朝貢で身を守る
    const western = isWesternKingdom(this.c, f);
    if (western && f !== this.c.playerFactionId && day % 90 < rules.plan.analyzeEvery) {
      const nb = scenario.factions.filter((g) => g.id !== f && !g.passive && this.isLive(g.id) && g.id !== this.c.playerFactionId && this.c.diplo.neighbors(f, g.id) && !["war", "vassal"].includes(this.c.relationOf(f, g.id))).slice(0, 2);
      for (const g of nb) {
        const tr = this.c.trade.linked(f, g.id) && !this.c.trade.hasPact(f, g.id);
        if (!tr && (this.c.factionStates[f]?.gold ?? 0) < 800) continue;
        const r = this.c.diplo.act(f, g.id, tr ? "trade" : "goodwill");
        this.note(f, `西域の国の運営:${g.name}と${tr ? "交易" : "親善"}(${r.ok ? "成った" : "断られた"})`);
      }
    }
    if (!western && !hanBusy && (posture === "expand" || posture === "unify" || (posture === "invade" && wars === 0)) && wars < (posture === "unify" ? 2 : 1) && cap) {
      // 仮想シナリオの漢(Version 68):拡大の目標があるのに10年領土が増えていなければ、宣戦に要る兵力の比を下げる(停滞の打開)
      const stalled = scenario.virtual && !!this.hanType(f) && this.hanStalled(f, day);
      const ratioNeed = p.warRatio * (1 - 0.25 * pers.aggr + 0.15 * pers.caution) * (stalled ? 0.7 : 1);
      // Version 70:楚・漢は、兵の数ではなく実際の戦いの力(指揮官の能力・特性の倍率。双方を同じ式で)で比べる
      const hanW = scenario.virtual && !!this.hanType(f);
      const myPow = hanW ? this.warPower(f) : power;
      const cands = scenario.factions
        .filter((g) => !g.fallen && !g.passive && g.id !== f && !allies.includes(g))
        .filter((g) => !["war", "alliance", "nonaggression", "vassal"].includes(this.c.relationOf(f, g.id)) && this.c.diplo.overlord[g.id] !== f && this.c.diplo.overlord[f] !== g.id)
        .filter((g) => this.c.relationAge(f, g.id) >= 360 && this.hanMayTarget(f, g.id) && this.hanAllowsWar(f, g.id))
        .map((g) => {
          const theirs = this.citiesOf(g.id);
          const near = theirs.length ? Math.min(...theirs.map((t) => Math.min(...mine.map((m) => distanceKm(m, t))))) : 9999;
          // 停滞しているとき(Version 69):ほかの国と戦っている相手は、その分だけ手薄とみる。同盟国がすでに戦っていれば、その力も足す
          const raw = this.strengthOf(g.id);
          const pw = hanW ? this.warPower(g.id) : raw;
          return { g, pw, pwEff: stalled ? this.effectiveRivalPower(f, g.id) * (pw / Math.max(1, raw)) : pw, near, cities: theirs.length };
        })
        .filter((x) => x.cities > 0 && x.near < p.reachKm * (posture === "unify" ? 2 : 1.2) * (this.goalRegion(f, x.g.id) ? 1.8 : 1) && myPow >= x.pwEff * ratioNeed * (this.goalRegion(f, x.g.id) ? 1.4 : 1))
        // 仮想シナリオの漢(Version 68):建国期(中国本土の半分を持つまで)は、国境から450km以内の相手だけに宣戦する(遠い北方への遠征で主力を失い、都を落とされた)
        .filter((x) => !(scenario.virtual && this.hanType(f) && this.c.court.coreShare(f) < 0.5 && x.near > 450))
        // 戦略的な関心の外の国には、宣戦しない(Version 42:本拠から遠い飛び地のそばの小国など)。漢の国家目標の地域(西域・失った都市)は、関心が薄くても候補にする
        .filter((x) => this.interestIn(f, x.g.id) >= (this.goalRegion(f, x.g.id) ? 0.08 : 0.3))
        // 西域の小国は、遠い中国本土の国には仕掛けない
        .filter((x) => !(mine.every((m) => m.lon < 96) && this.citiesOf(x.g.id).every((t) => t.lon >= 96)))
        // 好機(劉裕の北伐の追加):君主の死・内紛で揺れる国、手薄な関中を持つ国を、先に選ぶ
        .sort((a, b) => a.pw / (myPow + 1) + a.near / 1000 - this.warOpportunity(f, a.g.id) - (this.goalRegion(f, a.g.id) ? 0.35 : 0) - this.histGoalBonus(f, a.g.id) - (b.pw / (myPow + 1) + b.near / 1000 - this.warOpportunity(f, b.g.id) - (this.goalRegion(f, b.g.id) ? 0.35 : 0) - this.histGoalBonus(f, b.g.id)));
      const t = cands[0];
      // 仮想シナリオの漢(Version 68):拡大の国家目標があれば、宣戦の見込みを月25%以上にする(能力値から決まる性格では、何年も「機が熟さない」が続いた)
      // 治世の方針(Version 69):拡大を重んじない方針の皇帝は、宣戦の見込みを半分にする
      const hanOdds = scenario.virtual && this.hanGoals(f).some((g) => EXPAND_GOALS.includes(g)) ? ((this.c.court.policyOf(f)?.expansion ?? 0.5) >= 0.5 ? 0.25 : 0.12) : 0;
      // 遊牧の国(Version 70):冬は宣戦しない、秋(馬が肥える季節)は1.5倍
      const season = isNomad(f) ? (nomadWinter(this.c) ? 0 : nomadAutumn(this.c) ? 1.5 : 1) : 1;
      // Version 71:史実重視の西晋の朝廷の混乱(八王の乱・永嘉の乱・江南に移った晋)は、新しい宣戦の見込みを下げる
      const strain = this.histStrain(f);
      const odds = Math.max(hanOdds, p.aggression * (1 + pers.aggr) * (1 + 0.5 * pers.unify)) * season * (strain && t && !(this.c.rulerOf(t.g.id)?.name ?? "").startsWith("司馬") ? strain.odds : 1);
      if (t && chance(`${day}|${f}|declare|${t.g.id}`) < odds && this.trySubmission(f, t.g.id, day)) {
        // 攻める前に朝貢・称藩を申し出て、属国になった(戦争にしない)
      } else if (t && chance(`${day}|${f}|declare|${t.g.id}`) < odds) {
        const r = this.c.diplo.act(f, t.g.id, "war");
        if (r.ok) {
          this.st(f).wars++;
          this.note(f, `${this.name(t.g.id)}に宣戦 — ${hanW ? "実際の戦いの力" : "兵力"}${Math.round(myPow)}対${Math.round(t.pw)}、国境まで${Math.round(t.near)}km(方針:${POSTURE_LABEL[posture]}、性格:${pers.label})`);
        }
      } else if (t) this.note(f, `${this.name(t.g.id)}への宣戦を見送る(今月は機が熟さない)`);
    }
  }

  // ===== 行動(数日に1度) =====
  private act(factionId: string, p: StrategyProfile): void {
    const mine = this.citiesOf(factionId);
    if (mine.length === 0) return;
    const enemies = this.enemyCitiesOf(factionId);
    const front = (c: City): number => enemies.reduce((best, e) => Math.min(best, distanceKm(c, e)), 9999);
    const posture = this.posture[factionId]?.posture ?? "develop";

    // 予算:維持費と俸禄を先に確保する。蓄えが支出の3か月分を超えた分だけを、募兵・編成・内政に回す
    const rep = this.c.economy.report(factionId);
    const purse = this.c.factionStates[factionId] ?? { gold: 0, grain: 0 };
    const reserve = rep.expense.total * 3;
    const arrears = this.c.economy.arrearsOf(factionId);
    // 財政難:募兵と開発を止め、未払いが2か月続けば、いちばん小さい軍団を都市に戻す
    if (arrears >= 2) {
      const small = this.c.armies.filter((s) => s.army.factionId === factionId && s.status !== "fighting" && s.status !== "marching" && !this.opOf(s.army.id)).sort((x, y) => totalTroops(x.army) - totalTroops(y.army))[0];
      if (small) {
        this.c.disbandArmy(small.army.id);
        this.note(factionId, `給与の未払いが続くため、${small.army.name}を解散して都市に戻す`);
      }
      return this.military(factionId, p, mine, enemies);
    }
    const spare = purse.gold - reserve;
    const atWar = enemies.length > 0;
    // 募兵:戦争中か、拡大・統一の方針で、蓄えに余裕があるとき。敵に近い都市から、守備兵を上限の6割まで
    let recruited = 0;
    const hgo = this.hanGoals(factionId);
    const wantsArmy = atWar || posture === "expand" || posture === "unify" || posture === "defend" || hgo.includes("軍事力の強化") || hgo.includes("国境防衛");
    if (wantsArmy && spare > 0 && rep.net > -rep.expense.total * 0.15 && purse.grain > rep.expense.grain * 2) {
      const capC = scenario.virtual && this.hanType(factionId) ? this.capitalOf(factionId) : undefined;
      for (const city of [...mine].sort((a, b) => (a.id === capC?.id ? -1e9 : front(a)) - (b.id === capC?.id ? -1e9 : front(b)))) {
        const build = this.buildUp[factionId];
        const richExtra = scenario.virtual && this.hanType(factionId) && purse.gold > rep.expense.total * 8 ? 3 : 0;
        const milExtra = scenario.virtual && (this.c.court.policyOf(factionId)?.military ?? 0) >= 0.9 ? 1 : 0;
        if (recruited >= (posture === "defend" || posture === "unify" ? 3 : 2) + (build ? 2 : 0) + richExtra + milExtra) break;
        // 仮想シナリオの漢(Version 68):蓄えが支出の8か月分を超えていれば、守備兵を上限の85%まで集める(金を眠らせない)。首都は先に
        const hanRich = scenario.virtual && !!this.hanType(factionId) && purse.gold > rep.expense.total * 8;
        const want = garrisonCap(city) * (build || hanRich ? 0.85 : 0.6) - this.c.cityState(city).garrison;
        if (want < 100) continue;
        if (this.c.recruit(city.id, Math.min(want, p.recruitPerTurn)) === null) recruited++;
      }
    }
    // 内政:さらに余裕があれば都市を開発する(内政重視の方針なら1都市多く)
    const extra = (posture === "develop" || posture === "diplomacy" ? 1 : 0) + (hgo.includes("経済・人口の発展") || hgo.includes("首都・主要都市の発展") ? 1 : 0);
    // 停滞の見直し(Version 69):蓄えが多いのに兵にできないときは、開発を4つ増やす(人口が増えると、募兵の上限も上がる)
    const projects = Math.min(this.hoard[factionId] ? 8 : 4, (purse.gold - reserve > 3000 ? 3 : purse.gold - reserve > 1200 ? 2 : purse.gold - reserve > 400 ? 1 : 0) + (purse.gold - reserve > 400 ? extra : 0) + (this.hoard[factionId] ? 4 : 0));
    const capId = hgo.includes("首都・主要都市の発展") ? this.capitalOf(factionId)?.id : undefined;
    const ready = [...mine].filter((c) => c.kind !== "pass").sort((a, b) => (b.id === capId ? 1e6 : 0) + (b.economy ?? 0) + (b.food ?? 0) - ((a.id === capId ? 1e6 : 0) + (a.economy ?? 0) + (a.food ?? 0)))
      .filter((c) => { const st = this.c.cityStates[c.id]; return st?.devDay === undefined || Math.floor(this.c.day) - st.devDay >= 60; });
    for (const target of ready.slice(0, projects)) {
      const st = this.c.cityState(target);
      const e = cityEcon(target, st);
      // 治世の方針(Version 69):民生なら人口、経済なら商業・農業、安定なら城壁・倉を先に
      const polA = scenario.virtual ? this.c.court.policyOf(factionId) : undefined;
      const kind = e.order < 50 ? "order" : st.wallDamage > 0.3 ? "walls"
        : polA && polA.people >= 0.9 && e.pop < (target.population ?? 0) * 1.3 ? "population"
        : polA && polA.stability >= 0.9 && e.fortify < 20 ? "walls"
        : e.pop < (target.population ?? 0) * 0.85 ? "population" : e.commerce <= e.agri ? "commerce" : "agri";
      const done = (kind === "agri" && e.agri >= 100) || (kind === "commerce" && e.commerce >= 100);
      this.c.economy.develop(target.id, done ? (e.fortify < 20 ? "walls" : "granary") : kind);
    }
    // 治世の方針(Version 69):文化振興の方針なら文化事業に金を使い(3か月に1度)、国際関係の方針なら隣国と親善・交易を結ぶ(3か月に1度)
    const polB = scenario.virtual ? this.c.court.policyOf(factionId) : undefined;
    const dayB = Math.floor(this.c.day);
    if (polB && dayB % 90 < p.interval) {
      if (polB.culture >= 0.7 && spare > rep.expense.total * 6) {
        const g = Math.min(spare * 0.05, 2000 + 100 * mine.length);
        purse.gold -= g;
        this.c.court.cultureWorks_(factionId, g);
        this.note(factionId, `治世の方針「${polB.label}」:文化事業に金${Math.round(g)}を使う(文化${Math.round(this.c.court.culture[factionId] ?? 0)})`);
      }
      if (polB.diplomacy >= 0.9 && purse.gold > 500) {
        const nb = scenario.factions.filter((g) => g.id !== factionId && !g.passive && this.isLive(g.id) && g.id !== this.c.playerFactionId && this.c.diplo.neighbors(factionId, g.id) && !["war", "vassal"].includes(this.c.relationOf(factionId, g.id))).slice(0, 2);
        for (const g of nb) {
          const tr = this.c.trade.linked(factionId, g.id) && !this.c.trade.hasPact(factionId, g.id);
          const r = this.c.diplo.act(factionId, g.id, tr ? "trade" : "goodwill");
          this.note(factionId, `治世の方針「${polB.label}」:${g.name}と${tr ? "交易" : "親善"}(${r.ok ? "成った" : "断られた"})`);
        }
      }
    }
    // 軍団の維持費をまかなえないなら、新しい軍団は作らない
    // (小国でも、収支に見合えば軍団を持てるように:支出の8%か25の、大きいほうの黒字があればよい)
    // 停滞の見直し(Version 69):収支が細くても、蓄えが支出の24か月分を超えていれば、蓄えで軍団を養える
    const canAffordArmy = (rep.net > Math.max(25, rep.expense.total * 0.08) && spare > 150) || ((!!this.hoard[factionId] || this.hanExtraArmies(factionId) > 0) && spare > rep.expense.total * 12);

    // 軍団の編成:守備兵に余裕のある都市から出す(侵攻・統一の方針なら、1軍団多く持つ)
    const armies = this.c.armies.filter((s) => s.army.factionId === factionId);
    const maxArmies = 1 + Math.floor(mine.length / 5) + p.extraArmies + (posture === "unify" || posture === "invade" ? 1 : 0) + (this.buildUp[factionId] ? 1 : 0) + (this.hoard[factionId] ? 1 : 0) + this.hanExtraArmies(factionId);
    if (armies.length < maxArmies && canAffordArmy && wantsArmy) {
      const base = [...mine].filter((c) => c.kind !== "pass").sort((a, b) => this.c.cityState(b).garrison - this.c.cityState(a).garrison)[0];
      // そばに手の空いた軍団があれば、新しく作らず、その軍団に兵を足す(編成してすぐ合流させる無駄をしない)
      const idleNear = base ? armies.find((x) => x.status !== "fighting" && x.status !== "marching" && !this.opOf(x.army.id) && distanceKm(x.army, base) < 60) : undefined;
      if (base && idleNear) {
        if (totalTroops(idleNear.army) < rules.costs.maxArmy * rules.costs.armyGrowth && this.c.cityState(base).garrison > garrisonCap(base) * 0.45) this.c.reinforce(idleNear.army.id, base.id, 1500);
      } else if (base) {
        const free2 = this.c.cityState(base).garrison - Math.max(rules.costs.minGarrison * 2, garrisonCap(base) * 0.25);
        const troops = Math.min(free2, rules.costs.maxArmy);
        // 都市が3つ以下の小国は、1,500人から軍団を作れる(大国は3,000人から)
        const minTroops = mine.length <= 3 ? 1500 : rules.costs.minArmy;
        if (troops >= minTroops) {
          // 軍団長:役目のない武将のうち、統率と武力の高い人(機動戦を好む君主なら統率を重んじる)
          const free = persons
            .filter((x) => x.factionId === factionId && x.role !== "strategist" && x.role !== "minister" && x.role !== "ruler" && this.c.personStatus(x.id) === "active" && !this.c.postOf(x.id))
            .sort((a, b) => b.leadership * 1.2 + b.war - (a.leadership * 1.2 + a.war))[0];
          const raised = this.c.raiseArmy(base.id, troops, free?.id, minTroops);
          if (typeof raised !== "string") {
            this.raised[raised.army.id] = Math.floor(this.c.day);
            this.note(factionId, `${base.name}で軍団を編成(${Math.round(troops)}人、軍団長:${free?.name ?? "なし"})`);
            // 副将:指揮官と相性のよい、役目のない人
            if (free) {
              const dep = persons.filter((x) => x.factionId === factionId && x.role === "general" && x.id !== free.id && this.c.personStatus(x.id) === "active" && !this.c.postOf(x.id))
                .sort((a, b) => affinity(free, b).value - affinity(free, a).value)[0];
              if (dep && affinity(free, dep).value >= 55) this.c.appoint(dep.id, { kind: "deputy", id: raised.army.id });
            }
          }
        }
      }
    }

    this.military(factionId, p, mine, enemies);
  }

  // ===== 軍事 =====
  opOf(armyId: string): Operation | undefined {
    return this.ops.find((o) => o.armyId === armyId);
  }

  /**
   * 軍団を行かせる。siege を付けたときだけ、行き先のそばの敵の都市を攻める(Version 42:
   * 迎撃・呼び戻し・集結などの行軍が、たまたま行き先のそばにある敵の都市の攻城にならないように)
   */
  private goTo(s: ArmyState, lon: number, lat: number, siege = false): boolean {
    const route = this.c.planRoute(s.army.id, { lon, lat }, 3);
    if (!route) return false;
    this.c.orderMove(s.army.id, route);
    if (!siege) s.targetCityId = null;
    this.st(s.army.factionId).moves++;
    return true;
  }

  /** 結合後の総指揮官:2つの軍団の指揮官のうち、統率の高いほう(Version 51) */
  private betterCommander(a: ArmyState, b: ArmyState): string | undefined {
    const ca = personById(a.army.commanderId), cb = personById(b.army.commanderId);
    return ca && cb ? (cb.leadership > ca.leadership ? cb.id : ca.id) : ca?.id ?? cb?.id;
  }

  /** 大軍団の編成をした日(国ごと。Version 51) */
  private mergedDay: Record<string, number> = {};

  private homeOf(s: ArmyState, mine: City[]): City {
    return [...mine].sort((x, y) => distanceKm(x, s.army) - distanceKm(y, s.army))[0];
  }

  private endOp(op: Operation): void {
    const i = this.ops.indexOf(op);
    if (i >= 0) this.ops.splice(i, 1);
  }

  /**
   * Version 71:君主が率いる軍団の退く先。首都に限らず、距離・敵の軍団・守備兵・道の安全を見て選ぶ(危うい都市・関所は避ける)。
   * 安全な道が無ければ、いちばん近い自国の都市(これまでどおり)
   */
  private safeRetreat(s: ArmyState, mine: City[]): City {
    const f = s.army.factionId;
    const nearest = this.homeOf(s, mine);
    const here = this.c.cities.find((k) => distanceKm(k, s.army) < 30) ?? nearest;
    const cands = mine.filter((k) => k.kind !== "pass").map((k) => ({ k, d: this.cityDanger(f, k), km: distanceKm(k, s.army) }))
      .filter((o) => o.km < 600 && o.d.level < 0.6)
      .sort((x, y) => (x.km / 300 + x.d.level * 2 - this.c.cityState(x.k).garrison / 20000) - (y.km / 300 + y.d.level * 2 - this.c.cityState(y.k).garrison / 20000));
    for (const o of cands.slice(0, 5)) if (this.safePath(f, here, o.k)) return o.k;
    return nearest;
  }
  private retreat(op: Operation, s: ArmyState, mine: City[], why: string, key = why): void {
    const royalArmy = scenario.virtual && !!this.hanType(op.factionId) && this.hanMode !== "A" && !!s.army.commanderId && s.army.commanderId === this.c.rulerOf(op.factionId)?.id;
    const home = royalArmy ? this.safeRetreat(s, mine) : this.homeOf(s, mine);
    if (op.targetCityId) this.failed[`${op.factionId}|${op.targetCityId}`] = Math.floor(this.c.day);
    if (op.targetCityId) this.hanNoteFail(op.factionId, op.targetCityId);
    op.status = "retreating";
    this.st(op.factionId).retreats++;
    this.st(op.factionId).aborted[key] = (this.st(op.factionId).aborted[key] ?? 0) + 1;
    const target = op.targetCityId ? this.c.cities.find((c) => c.id === op.targetCityId)?.name : undefined;
    this.note(op.factionId, `${s.army.name}が${target ? `${target}への作戦を中止し、` : ""}${home.name}へ撤退 — ${why}`);
    if (!this.goTo(s, home.lon, home.lat)) this.endOp(op);
  }

  /** 進行中の作戦の見直し(到着・占領・撤退の判断) */
  private updateOps(f: string, p: StrategyProfile, mine: City[]): void {
    const day = Math.floor(this.c.day);
    const cap = this.capitalOf(f);
    for (const op of this.ops.filter((o) => o.factionId === f)) {
      const s = this.c.stateOf(op.armyId);
      if (!s) {
        this.st(f).aborted["軍団の壊滅"] = (this.st(f).aborted["軍団の壊滅"] ?? 0) + 1;
        this.note(f, `作戦中の軍団を失った`);
        this.endOp(op);
        continue;
      }
      if (op.status === "retreating") {
        if (s.status !== "marching" && s.supplied) this.endOp(op);
        else if (s.status === "camping" && !s.supplied) this.goTo(s, this.homeOf(s, mine).lon, this.homeOf(s, mine).lat);
        continue;
      }
      if (s.status === "fighting") continue;
      const city = op.targetCityId ? this.c.cities.find((c) => c.id === op.targetCityId) : undefined;
      // 目標の都市を落とした・相手と和平した・目標の軍団が消えた
      if (city && scenario.cityOwners[city.id] === f) {
        this.endOp(op);
        continue;
      }
      if (city && !this.c.atWar(f, scenario.cityOwners[city.id])) {
        this.st(f).aborted["和平・停戦"] = (this.st(f).aborted["和平・停戦"] ?? 0) + 1;
        this.note(f, `${city.name}の持ち主と戦争でなくなったため、作戦を終える`);
        this.endOp(op);
        continue;
      }
      if (op.targetArmyId && !this.c.stateOf(op.targetArmyId)) {
        this.endOp(op);
        continue;
      }
      // 到着
      if (city && !op.arrived && distanceKm(s.army, city) < 45) {
        op.arrived = true;
        op.status = "arrived";
        op.idleSince = day;
        this.st(f).arrived++;
        if (op.expedition) this.st(f).westArrived++;
        this.note(f, `${s.army.name}が${city.name}に到着${op.expedition ? "(西域遠征)" : ""}`);
      }
      // 包囲(兵糧攻め):都市のそばに留まり、城の兵糧と士気を削る。士気が落ちるか、120日たてば、もう一度攻める
      if (op.kind === "blockade" && city) {
        if (distanceKm(s.army, city) < 70) {
          const cs = this.c.cityState(city);
          const iv = this.profile().interval;
          const food = Math.max(0, cs.food - iv * 2);
          const garrison = food <= 0 ? Math.floor(cs.garrison * 0.97) : cs.garrison;
          this.c.cityStates[city.id] = { ...cs, food, morale: Math.max(10, cs.morale - iv * 0.6), garrison };
          if (cs.morale < 40 || day - (op.blockadeStart ?? day) > 120) {
            op.kind = "attack";
            op.sieges = 0;
            this.note(f, `${city.name}の包囲で守りが弱った(士気${Math.round(cs.morale)}・兵糧${Math.round(cs.food)})ため、ふたたび攻める`);
            this.goTo(s, city.lon, city.lat, true);
            continue;
          }
        } else if (s.status === "camping" && distanceKm(s.army, city) >= 70) {
          this.goTo(s, city.lon + (s.army.lon > city.lon ? 0.35 : -0.35), city.lat);
        }
      }
      // 撤退の判断(性格で、粘り強さが変わる)
      const pers = this.personalityOf(this.c.rulerOf(f));
      const cmd = this.personalityOf(persons.find((x) => x.id === s.army.commanderId));
      const lossLimit = rules.plan.retreatLoss * (1 + 0.3 * (pers.aggr + cmd.aggr) / 2 - 0.3 * (pers.caution + cmd.caution) / 2);
      const troops = totalTroops(s.army);
      const home = this.homeOf(s, mine);
      const backDays = (distanceKm(home, s.army) * (TERRAIN_DIFFICULTY[this.c.terrainOf(s)] ?? 1) ** 2) / rules.plan.marchKmPerDay;
      const near = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, s.army) < 150);
      const relief = near.reduce((sum, o) => sum + this.armyPower(o), 0);
      const capThreat = cap ? this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < 120).reduce((sum, o) => sum + this.armyPower(o), 0) : 0;
      let why: string | null = null;
      let key = "";
      if (troops < op.troops0 * (1 - lossLimit)) [why, key] = [`兵力が大きく減った(${op.troops0}→${troops})`, "兵力の大幅な減少"];
      else if (!s.supplied && s.army.food < backDays + 3) [why, key] = [`兵糧が尽きかけている(残り${Math.round(s.army.food)}日分)`, "兵糧不足"];
      else if (op.commander0 && !s.army.commanderId) [why, key] = ["指揮官を失った", "指揮官の喪失"];
      else if (relief > this.armyPower(s) * (1.3 + 0.4 * cmd.aggr)) [why, key] = [`敵の援軍が接近(兵力の目安${Math.round(relief)})`, "敵援軍の接近"];
      else if (cap && capThreat > this.c.cityState(cap).garrison * 1.2 && distanceKm(cap, s.army) > 150 && op.kind !== "intercept") [why, key] = [`首都${cap.name}に敵が迫った`, "首都への敵侵攻"];
      else if ((this.c.court.stability[f] ?? 60) < 15) [why, key] = ["国内で反乱の恐れが高まった", "国内の反乱"];
      else if (day - op.startDay > 300) [why, key] = ["作戦が長引いた", "作戦の長期化"];
      else if ((op.sieges ?? 0) >= 3) [why, key] = [`${city?.name ?? "目標"}の攻城を3度試みても落とせない`, "攻城の失敗が続いた"];
      if (why) {
        this.retreat(op, s, mine, why, key);
        continue;
      }
      // 都市の前で止まったまま、戦いが始まらない:攻城をやり直す(それでも始まらなければ作戦を終える)
      if (city && op.arrived && s.status === "camping" && op.kind !== "blockade") {
        if (day - (op.idleSince ?? day) > 20) {
          this.st(f).aborted["攻城が始められない"] = (this.st(f).aborted["攻城が始められない"] ?? 0) + 1;
          this.endOp(op);
          continue;
        }
        this.goTo(s, city.lon, city.lat, true);
        continue;
      }
      // 行軍が止まってしまった(経路の途中で野営):目的地へ向かい直す
      if (city && s.status === "camping" && !op.arrived && op.kind !== "blockade") {
        if (!this.goTo(s, city.lon, city.lat, true)) {
          this.st(f).aborted["経路が見つからない"] = (this.st(f).aborted["経路が見つからない"] ?? 0) + 1;
          this.endOp(op);
        }
      }
      if (op.targetArmyId && s.status === "camping") {
        const t = this.c.stateOf(op.targetArmyId)!;
        // 迎撃・援護は守りの作戦:相手が自国の都市から離れ(守りの範囲の1.5倍より遠く)、自分の領内(自国の都市から80km以内)へ
        // 退いたなら、撃退できたとして作戦を終える。敵の首都の近くまで追い続けない(Version 42)
        const mineNow = this.citiesOf(f);
        const farFromUs = Math.min(9999, ...mineNow.map((m) => distanceKm(m, t.army))) > p.defendKm * 1.5;
        const homeOfThem = this.citiesOf(t.army.factionId).some((m) => distanceKm(m, t.army) < 80);
        if ((op.kind === "intercept" || op.kind === "cover") && farFromUs && homeOfThem) {
          this.note(f, `${s.army.name}は、${t.army.name}を撃退したので、追うのをやめる`);
          this.endOp(op);
        } else if (distanceKm(t.army, s.army) > p.reachKm || !this.goTo(s, t.army.lon, t.army.lat)) this.endOp(op);
      }
    }
  }

  private military(f: string, p: StrategyProfile, mine: City[], enemyCities: City[]): void {
    this.updateOps(f, p, mine);
    this.handleExpedition(f);
    const posture = this.posture[f]?.posture ?? "develop";
    const pers = this.factionPersonality(f);
    const cap = this.capitalOf(f);
    const all = this.c.armies.filter((s) => s.army.factionId === f);
    const free = (): ArmyState[] =>
      all.filter((s) => this.c.armies.includes(s) && s.status !== "fighting" && !s.returnCityId && !s.mergeInto && !this.opOf(s.army.id) && !this.c.diplo.aidOf(s.army.id) && !this.c.history?.reservedArmy(s.army.commanderId) && !this.c.history?.taggedArmy(s.army.id) && this.expeditions[f]?.armyId !== s.army.id);

    // 歴史の会戦の前:主力(大きい2軍団)は、戦場に近い自国の都市に集結する
    const stage = this.c.history?.stagingFor(f);
    const staged = new Set<ArmyState>();
    if (stage) {
      for (const s of all.filter((x) => distanceKm(x.army, stage) < 800).sort((x, y) => totalTroops(y.army) - totalTroops(x.army)).slice(0, 2)) {
        if (s.status === "fighting" || this.opOf(s.army.id)) continue;
        // すでに戦場へ向かっている(事件の印がある)軍団や、集結先より戦場に近い軍団は、後ろへ呼び戻さない
        // (劉裕の北伐の追加:臨朐へ進んだ軍団が、集結のために下邳へ戻されていた)
        if (this.c.history?.taggedArmy(s.army.id) || distanceKm(s.army, stage.place) < distanceKm(stage, stage.place) - 20) {
          staged.add(s);
          continue;
        }
        staged.add(s);
        if (distanceKm(s.army, stage) > 80 && s.status !== "marching") this.goTo(s, stage.lon, stage.lat);
      }
    }
    const idle = (): ArmyState[] => free().filter((s) => !staged.has(s) && s.status !== "marching");

    // 1) 補給:食糧・士気・疲労が悪い軍団は、味方の都市へ戻って休む。そばの都市から兵を補う
    for (const s of idle()) {
      const a = s.army;
      const desertLow = !s.supplied && a.food < 18 && this.c.terrainOf(s) === "desert";
      const home = this.homeOf(s, mine);
      if (a.food < 8 || a.morale < 40 || a.fatigue > 70 || desertLow) {
        if (!s.supplied) this.goTo(s, home.lon, home.lat);
        continue;
      }
      if (s.supplied && distanceKm(home, a) < 60 && totalTroops(a) < rules.costs.maxArmy * rules.costs.armyGrowth && this.c.cityState(home).garrison > garrisonCap(home) * 0.45) {
        this.c.reinforce(a.id, home.id, 1500);
      }
    }

    const V = armyOpsRules;
    // 1b) 再編成(Version 51:軍団結合を使う):同じ都市のそばで手の空いた小さな軍団が2つあれば、1つに結合する
    //     (以前は、小さいほうを解散して兵だけ移していた。いまは兵種・武将・兵糧をそのまま引き継ぐ)
    {
      const small = idle().filter((x) => x.supplied && totalTroops(x.army) < rules.costs.maxArmy * 0.6 && Math.floor(this.c.day) - (this.raised[x.army.id] ?? -999) > 90);
      for (let i = 0; i < small.length && V.reorgMerge; i++) {
        const a1 = small[i];
        // 近く(40km以内。以前の再編成と同じ範囲)の小さな軍団。範囲を広げると大国が強くなりすぎたので、以前と同じにした
        const b1 = small.slice(i + 1).find((x) => distanceKm(x.army, a1.army) < 40);
        if (!b1) continue;
        const [big, little] = totalTroops(a1.army) >= totalTroops(b1.army) ? [a1, b1] : [b1, a1];
        const n = totalTroops(little.army);
        if (this.c.orderMerge(big.army.id, [little.army.id], this.betterCommander(big, little)) !== null) continue;
        this.st(f).reorganized++;
        this.note(f, `${little.army.name}を${big.army.name}に結合し、軍団を再編成(${n}人)`);
        break;
      }
    }

    // 1c) 帰城(Version 51):消耗した小さな軍団(兵が最小の軍団の7割未満)は、近くの自国の都市へ帰城して守備兵に戻る。
    //     戦争の相手がいない国は、出陣から半年たった小さな軍団(1万人の半分未満)を帰城させる(最も大きい軍団は残す)。
    //     首都を守る軍団が無くならないよう、軍団が2つ以上あるときだけ
    {
      const atPeace = !scenario.factions.some((g) => g.id !== f && this.c.atWar(f, g.id) && this.isLive(g.id));
      // 後方:300km以内に戦争の相手の軍団も都市もない所
      const rear = (s: ArmyState): boolean => !this.c.armies.some((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, s.army) < 300)
        && !this.c.cities.some((k) => this.c.atWar(f, scenario.cityOwners[k.id]) && distanceKm(k, s.army) < 300);
      const list = idle();
      const largest = [...all].sort((x, y) => totalTroops(y.army) - totalTroops(x.army))[0];
      for (const s of list) {
        if (all.filter((x) => this.c.armies.includes(x)).length < 2 || s === largest) break;
        const n = totalTroops(s.army);
        const worn = n < rules.costs.minArmy * 0.7;
        const spare = V.idleReturn && (atPeace || (V.rearReturn && rear(s))) && n < rules.costs.maxArmy * 0.5 && Math.floor(this.c.day) - (this.raised[s.army.id] ?? -999) > 180;
        if ((!worn || !V.wornReturn) && !spare) continue;
        const home = this.homeOf(s, mine);
        if (!home || distanceKm(home, s.army) > 400) continue;
        if (this.c.orderReturn(s.army.id, home.id) === null) {
          this.note(f, `${s.army.name}(${n}人)を${home.name}へ帰城させる(${worn ? "消耗したため" : atPeace ? "戦争が無いため" : "後方で手が空いているため"})`);
          break;
        }
      }
    }

    // 1c2) 首都の防衛のための集結(Version 51):首都の300km以内に敵の軍団が迫っているとき、首都から200km以内の手の空いた
    //      2つの軍団を、首都に近いほうへ結合する(合わせて4万人まで)。首都の守備兵には手を付けない
    if (V.capitalMerge && cap && this.c.armies.some((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < 300)) {
      const near = idle().filter((x) => distanceKm(x.army, cap) < 300).sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap));
      if (near.length >= 2 && totalTroops(near[0].army) + totalTroops(near[1].army) <= 40000) {
        if (this.c.orderMerge(near[0].army.id, [near[1].army.id], this.betterCommander(near[0], near[1])) === null) this.note(f, `首都${cap.name}の守りのため、${near[1].army.name}を${near[0].army.name}に集めて結合`);
      }
    }

    // 1d) 大軍団の編成(Version 51):攻めの方針(侵攻・拡大・統一)のとき、いちばん大きい手の空いた軍団(3万人未満)のもとへ、
    //     400km以内の手の空いた軍団(3千人以上)を呼び寄せて結合し、攻め手を厚くする。結合後は5万人まで。
    //     軍団が3つ以上あるときだけ(すべてを1つにはしない)。首都の近く(80km以内)の軍団は呼ばない。国ごとに半年に1度まで
    if (V.assemble && (posture === "invade" || posture === "expand" || posture === "unify") && Math.floor(this.c.day) - (this.mergedDay[f] ?? -9999) > 180) {
      const live = all.filter((x) => this.c.armies.includes(x));
      const ready = idle().filter((x) => this.ready(x) && totalTroops(x.army) >= 3000).sort((x, y) => totalTroops(y.army) - totalTroops(x.army));
      const lead = ready[0];
      if (live.length >= 3 && lead && totalTroops(lead.army) < 30000) {
        const join = ready.slice(1).find((x) => distanceKm(x.army, lead.army) < 400 && totalTroops(x.army) + totalTroops(lead.army) <= 50000 && (!cap || distanceKm(x.army, cap) > 80));
        if (join && this.c.orderMerge(lead.army.id, [join.army.id], this.betterCommander(lead, join)) === null) {
          this.mergedDay[f] = Math.floor(this.c.day);
          this.note(f, `${join.army.name}を${lead.army.name}のもとへ呼び寄せて結合し、大軍団を編成`);
        }
      }
    }

    // 2) 迎撃:自国の都市に近づいた敵の軍団へ(勝てそうなときだけ)
    const threats = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && mine.some((c) => distanceKm(c, o.army) < p.defendKm * (posture === "defend" ? 1.3 : 1)));
    for (const t of threats) {
      if (this.ops.some((o) => o.targetArmyId === t.army.id && o.factionId === f)) continue;
      const cand = idle().filter((s) => this.ready(s) && distanceKm(s.army, t.army) < p.reachKm && this.armyPower(s) >= this.armyPower(t) * p.interceptRatio * (1 + 0.2 * pers.caution))
        .sort((x, y) => distanceKm(x.army, t.army) - distanceKm(y.army, t.army))[0];
      if (cand && this.goTo(cand, t.army.lon, t.army.lat)) {
        this.addOp(f, cand, "intercept", { targetArmyId: t.army.id, reason: `${t.army.name}が国境に接近` });
        this.st(f).intercepts++;
        this.note(f, `${cand.army.name}を、接近する${this.name(t.army.factionId)}の${t.army.name}の迎撃に向ける`);
      }
    }

    // 3) 首都の守り:敵が近いときは、首都にいちばん近い軍団を1つ残す(軍団が2つ以上あるとき)
    let guard: ArmyState | undefined;
    if (cap && all.length >= 2) {
      const danger = this.c.armies.some((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < rules.plan.homeGuardKm);
      if (danger || posture === "defend") {
        guard = idle().sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap))[0];
        if (guard) {
          this.st(f).guards++;
          this.st(f).capitalGuards++;
          if (distanceKm(guard.army, cap) > 60 && this.goTo(guard, cap.lon, cap.lat)) this.note(f, `${guard.army.name}を首都${cap.name}の守りに戻す`);
        }
      }
    }
    // 3a) 首都の防衛(Version 42):首都へ迫る敵を早めに見つけ、首都の増兵・軍団の呼び戻し・君主の退避・停戦の申し入れを考える
    if (cap) this.capitalDefense(f, p, mine, cap, idle, guard);

    // 3b) 首都の救援(Version 41):首都が包囲されている(敵の軍団が首都のすぐそばにいる)なら、
    // 勝算が低めでも、手の空いた近くの軍団を救援に向ける。救えそうになく、ほかに大きな都市があれば遷都する
    if (cap) {
      const besiegers = this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < 60);
      if (besiegers.length) {
        const foe = besiegers.reduce((sum, o) => sum + this.armyPower(o), 0);
        const cs = this.c.cityState(cap);
        const held = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(cap.defense ?? 40);
        let sent = 0;
        for (const r of idle().filter((x) => x !== guard && this.ready(x) && distanceKm(x.army, cap) < p.reachKm * 1.3).sort((x, y) => distanceKm(x.army, cap) - distanceKm(y.army, cap))) {
          if (this.ops.some((o) => o.factionId === f && o.targetArmyId === besiegers[0].army.id)) break;
          if (sent + held >= foe * 1.1) break;
          if (this.goTo(r, besiegers[0].army.lon, besiegers[0].army.lat)) {
            this.addOp(f, r, "intercept", { targetArmyId: besiegers[0].army.id, reason: `首都${cap.name}の救援` });
            this.st(f).capitalRelief++;
            this.st(f).intercepts++;
            sent += this.armyPower(r);
            this.note(f, `${r.army.name}を、包囲された首都${cap.name}の救援に向ける`);
          }
        }
        // 救援を合わせても守れない見込みなら、首都から離れた大きな都市へ遷都する(1年に1度まで)
        const lastMove = this.capitalMoved[f] ?? -9999;
        if (sent + held < foe * 0.6 && this.c.day - lastMove > 360) {
          const alt0 = mine.filter((m) => m.id !== cap.id && m.kind !== "pass" && cityLevelOf(m) >= Math.max(2, cityLevelOf(cap) - 1) && distanceKm(m, cap) > 200 && !this.c.armies.some((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, m) < 150))
            .sort((x, y) => cityLevelOf(y) - cityLevelOf(x) || distanceKm(y, cap) - distanceKm(x, cap))[0];
          const ruler = this.c.rulerOf(f);
          // 君主がすでに退避の途中なら、その行き先を新しい都にする(君主のいない所へ遷都しない)
          const going = ruler ? this.c.placement.travels[ruler.id]?.to : undefined;
          const alt = (going && mine.find((m) => m.id === going)) || alt0;
          if (alt && ruler) {
            this.capitalMoved[f] = this.c.day;
            this.c.moveCapital(f, alt.id, `${cap.name}が包囲され、守りきれない見込みのため`);
            // 君主と宮廷が新しい都へ移る(遷都)。瞬間移動はさせず、道に沿って日数をかけて移る(途中で捕まることもある)
            const loc = this.c.placement.locationOf(ruler.id);
            if (loc.cityId === cap.id && (loc.kind === "court" || loc.kind === "city") && !this.c.placement.travels[ruler.id]) {
              const path = this.c.pathBetween(cap, alt);
              if (path) {
                this.c.placement.startTravel(ruler.id, cap.id, alt.id, path.points, path.km, `${alt.name}への遷都`);
                if (this.c.postOf(ruler.id)?.id === cap.id) this.c.cityStates[cap.id] = { ...this.c.cityState(cap), governorId: null };
              }
            }
            this.st(f).capitalMoves++;
            this.note(f, `首都${cap.name}が包囲され救えない見込みのため、${alt.name}へ遷都`);
          }
        }
      }
    }

    // 4) 主作戦の援護:作戦中の軍団に敵の軍団が迫れば、手の空いた軍団で援護・予備として送る
    for (const op of this.ops.filter((o) => o.factionId === f && o.kind === "attack" && o.status !== "retreating")) {
      const lead = this.c.stateOf(op.armyId);
      if (!lead) continue;
      const foe = this.c.armies.find((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, lead.army) < 180 && o.status !== "fighting");
      const weak = totalTroops(lead.army) < op.troops0 * 0.7;
      if (!foe && !weak) continue;
      if (this.ops.some((o) => o.leadId === op.id && (o.kind === "cover" || o.kind === "reserve"))) continue;
      const helper = idle().filter((s) => s !== guard && this.ready(s) && distanceKm(s.army, lead.army) < 320).sort((x, y) => distanceKm(x.army, lead.army) - distanceKm(y.army, lead.army))[0];
      if (!helper) continue;
      if (foe && this.goTo(helper, foe.army.lon, foe.army.lat)) {
        this.addOp(f, helper, "cover", { targetArmyId: foe.army.id, leadId: op.id, reason: "主力への敵の援軍を阻む" });
        this.st(f).intercepts++;
        this.st(f).coordinated++;
        this.note(f, `${helper.army.name}が、主力(${lead.army.name})に迫る${foe.army.name}を迎え撃つ(援護)`);
      } else if (weak && op.targetCityId) {
        const city = this.c.cities.find((c) => c.id === op.targetCityId)!;
        if (this.goTo(helper, city.lon, city.lat, true)) {
          this.addOp(f, helper, "reserve", { targetCityId: city.id, leadId: op.id, reason: "損耗した主力に予備を投入" });
          this.st(f).coordinated++;
          this.st(f).dispatched++;
          this.note(f, `主力が損耗したため、予備の${helper.army.name}を${city.name}へ投入`);
        }
      }
    }

    // 5) 侵攻:方針が攻めのとき(守勢でも、すぐそばに落とせる都市があれば)
    const offensive = posture === "invade" || posture === "unify" || posture === "expand";
    if (enemyCities.length && (offensive || posture === "defend" || posture === "develop" || posture === "diplomacy")) {
      for (const s of idle()) {
        if (s === guard || !this.ready(s)) continue;
        if (this.opOf(s.army.id)) continue;
        this.planAttack(f, s, p, pers, posture, mine, enemyCities, idle().filter((x) => x !== s && x !== guard));
      }
    }

    // 6) することがなければ、補給の届く所へ戻る
    for (const s of idle()) if (!s.supplied && s !== guard && !this.opOf(s.army.id)) this.goTo(s, this.homeOf(s, mine).lon, this.homeOf(s, mine).lat);
  }

  /** 1つの軍団への命令(補給 → 侵攻の判断)。テストと、古い呼び出し方のために残す */
  orderArmy(s: ArmyState, p: StrategyProfile, mine: City[], enemyCities: City[]): void {
    const a = s.army;
    const desertLow = !s.supplied && a.food < 18 && this.c.terrainOf(s) === "desert";
    if (a.food < 8 || a.morale < 40 || a.fatigue > 70 || desertLow) {
      if (!s.supplied) {
        const home = this.homeOf(s, mine);
        this.goTo(s, home.lon, home.lat);
      }
      return;
    }
    if (!this.ready(s)) return;
    this.planAttack(a.factionId, s, p, this.factionPersonality(a.factionId), "invade", mine, enemyCities, []);
  }

  /**
   * 好機の見極め(劉裕の北伐の追加)。目標の価値にかける倍率と、その理由。
   * ・北伐の雄(劉裕など)のいる国:相手の国の君主が代わったばかり・安定が低い・君主が幼い・史実の後継争い(後秦)があれば、その国を狙う。
   *   北方の統一を目指すと決めていれば(事件の選択)、北の都市をさらに重んじる。
   * ・赫連勃勃の夏:関中の都市の持ち主が、遠い国(首都から700km超)か、守りが手薄(守備兵6,000未満)で、劉裕が近くにいなければ狙う。
   */
  opportunity(f: string, owner: string, city: City, s: ArmyState): { mult: number; why: string } {
    let mult = 1;
    const why: string[] = [];
    if (!owner) return { mult, why: "" };
    const mine = persons.filter((p) => p.factionId === f && this.c.personStatus(p.id) === "active");
    const hero = mine.some((p) => p.traits?.includes("北伐の雄")) || !!persons.find((p) => p.id === s.army.commanderId)?.traits?.includes("北伐の雄");
    if (hero) {
      const st = this.c.court.stability[owner] ?? 60;
      const r = this.c.rulerOf(owner);
      if (st < 40) { mult *= 1.4; why.push(`${this.name(owner)}は国内が揺れている(安定${Math.round(st)})`); }
      if (r && this.c.court.isMinor(r)) { mult *= 1.2; why.push(`${this.name(owner)}の君主が幼い`); }
      if (this.c.history?.flags.houqin_weak && persons.some((p) => p.factionId === owner && /^姚/.test(p.name) && p.role === "ruler")) { mult *= 1.5; why.push("後秦は姚興の死で揺れている"); }
      if (this.c.history?.flags.liuyu_unify && city.lat > 33.5) { mult *= 1.3; why.push("北方の統一を目指す"); }
    }
    // 仮想シナリオ(炎漢再興):劉皓の国は、漢の二つの都(洛陽・長安)を重んじ、ほかの国の都もやや重んじる(漢室再興)
    if (scenario.virtual && this.hanType(f)) {
      if (city.id === "luoyang" || city.id === "changan") { mult *= 2.2; why.push("漢の都を取り戻す"); }
      else if (this.c.isCapital?.(city.id)) { mult *= 1.3; why.push("天下統一のため敵の都を狙う"); }
      // 国家目標(Version 67):失った都市・西域・シルクロード・北方や朝鮮半島
      const goals = this.hanGoals(f);
      if (goals.includes("失地回復") && this.c.court.lostCities[f]?.includes(city.id)) { mult *= 1.8; why.push("国家目標:失地回復"); }
      if ((goals.includes("西域遠征") || goals.includes("シルクロードの支配")) && city.lon < 101 && (this.c.court.coreShare(f) >= 0.6 || this.c.history?.flags.vh_unified === f)) { mult *= goals.includes("シルクロードの支配") && this.c.trade.market(city) > 0 ? 1.6 : 1.4; why.push(goals.includes("西域遠征") ? "国家目標:西域遠征" : "国家目標:シルクロードの支配"); }
      if (goals.includes("中国統一") && city.lon >= 96) { mult *= 1.2; why.push("国家目標:中国統一"); }
      if (goals.includes("中原進出") && CENTRAL_PLAIN.has(city.id)) { mult *= 1.15; why.push("建国の段階:中原進出"); }
    }
    const xia = persons.find((p) => p.id === "helian_bobo" && p.factionId === f && p.role === "ruler" && this.c.personStatus(p.id) === "active");
    if (xia && GUANZHONG.includes(city.id)) {
      const oc = this.capitalOf(owner);
      const far = !oc || distanceKm(oc, city) > 700;
      const weak = this.c.cityState(city).garrison < 6000;
      const liuNear = this.c.armies.some((x) => x.army.commanderId === "liu_yu_song" && x.army.factionId === owner && distanceKm(x.army, city) < 300);
      if ((far || weak) && !liuNear) { mult *= far ? 1.8 : 1.4; why.push(`関中の${city.name}は${far ? "持ち主の都から遠い" : "守りが手薄"}`); }
    }
    return { mult, why: why.join("・") };
  }

  /** 宣戦の相手を選ぶときの好機の重み(0〜0.6。劉裕の北伐の追加。opportunity と同じ考え方) */
  warOpportunity(f: string, g: string): number {
    const cities = this.citiesOf(g);
    if (!cities.length) return 0;
    let best = 0;
    for (const k of cities.slice(0, 12)) {
      const probe = this.c.armies.find((x) => x.army.factionId === f);
      if (!probe) break;
      best = Math.max(best, this.opportunity(f, g, k, probe).mult);
    }
    return Math.min(0.6, (best - 1) * 0.5);
  }

  private ready(s: ArmyState): boolean {
    return s.army.food >= 20 && s.army.morale >= 55 && s.army.fatigue <= 60;
  }

  private addOp(f: string, s: ArmyState, kind: Operation["kind"], o: Partial<Operation>): Operation {
    const owner = o.targetCityId ? scenario.cityOwners[o.targetCityId] : o.targetArmyId ? this.c.stateOf(o.targetArmyId)?.army.factionId : undefined;
    const op: Operation = { id: this.nextOp++, factionId: f, armyId: s.army.id, kind, startDay: Math.floor(this.c.day), status: "marching", troops0: totalTroops(s.army), arrived: false, commander0: s.army.commanderId || undefined, vsPlayer: !!owner && owner === this.c.playerFactionId, reason: "", ...o };
    this.ops.push(op);
    // 迎撃・援護・予備の行軍は、相手の軍団を追うもので、行き先のそばの都市を攻める意思ではない(Version 42:
    // 迎撃のつもりが、敵の首都の攻城になってしまうのを防ぐ。都市を攻めるのは、攻撃目標として評価したときだけ)
    if (kind !== "attack" && !o.targetCityId) s.targetCityId = null;
    return op;
  }

  /**
   * 攻撃目標の評価:勝算・必要な兵力と兵糧・到着までの日数・地形・都市の価値・戦略上の重要さ・
   * 敵の援軍の見込み・自国の守りの手薄さ・戦後に保てるか、から点数を付けて選ぶ。
   */
  private planAttack(f: string, s: ArmyState, p: StrategyProfile, pers: Personality, posture: Posture, mine: City[], enemyCities: City[], partners: ArmyState[]): void {
    const a = s.army;
    const st = this.st(f);
    const cmd = this.personalityOf(persons.find((x) => x.id === a.commanderId));
    const reach = p.reachKm * (1 + 0.25 * Math.max(pers.mobility, cmd.mobility)) * (posture === "unify" ? 1.35 : posture === "invade" ? 1.15 : 1);
    const attackRatio = p.attackRatio * (1 - 0.15 * pers.aggr + 0.12 * pers.caution) * (posture === "defend" || posture === "develop" || posture === "diplomacy" ? 1.6 : posture === "invade" || posture === "unify" ? 0.9 : 1) * (this.histStrain(f)?.attack ?? 1);
    const foodMargin = rules.plan.foodMargin * (1 + 0.3 * pers.logistics);
    const cap = this.capitalOf(f);
    const power = this.armyPower(s);
    const reasons: Record<string, number> = {};
    const reject = (r: string): void => void (reasons[r] = (reasons[r] ?? 0) + 1);
    type Cand = { city: City; score: number; ratio: number; days: number; need: number; why: string; partner?: ArmyState; partner2?: ArmyState; value?: number; foodNeed?: number; nearestMine?: number };
    const cands: Cand[] = [];
    const capLevel = cap ? this.capitalDanger(f, cap).level : 0;
    // 首都の守りのために、この軍団を残したか(1回の計画につき1回、首都の守りに残した回数に数える)
    let keptHome = false;
    // 主な敵(Version 42):戦争中の相手のうち、自国の半分以上の力を持つ最強の国。いれば、その国を攻めることを重んじ、
    // 弱い周辺の国への攻撃は控える(力を分散しない。内乱の最中に、周りの小国に手を出さない)。史実重視のモードほど強く
    const myPow = this.strengthOf(f);
    const rival = scenario.factions.filter((g) => !g.fallen && g.id !== f && this.c.atWar(f, g.id)).map((g) => ({ id: g.id, pw: this.strengthOf(g.id) })).sort((x, y) => y.pw - x.pw)[0];
    // 史実重視のモードでは、自国の2割以上の力を持つ相手でも「主な敵」とみなす(内乱の相手を重く見る)
    const focus = rival && rival.pw >= myPow * (this.c.historyMode === "historic" ? 0.2 : 0.5) ? rival.id : null;
    const hist = this.c.historyMode === "historic" ? 1.5 : this.c.historyMode === "free" ? 0.6 : 1;
    // 周りの敵が強大(Version 42):本拠から400km以内の戦争相手の軍団の力が、自国の力のこの倍を超えるあいだは、
    // 本拠から150km超の所へは攻めに出ない(弱い国が、強い敵に囲まれて軍を失い、首都を落とされるのを防ぐ)
    const odds = this.c.historyMode === "historic" ? 2 : this.c.historyMode === "free" ? 3.5 : 2.5;
    const around = cap ? this.c.armies.filter((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < 400).reduce((s2, o) => s2 + this.armyPower(o), 0) : 0;
    const besetting = !!cap && around > Math.max(1, this.c.armies.filter((x) => x.army.factionId === f).reduce((s2, x) => s2 + this.armyPower(x), 0) + this.c.cityState(cap).garrison) * odds;
    let best: Cand | null = null;
    let shortOf: { city: City; need: number } | null = null;
    const near = [...enemyCities].sort((x, y) => Math.min(distanceKm(x, a), ...mine.map((m) => distanceKm(m, x))) - Math.min(distanceKm(y, a), ...mine.map((m) => distanceKm(m, y)))).slice(0, rules.plan.maxTargets);
    // Version 71:楚・漢の新しい国家戦略(戦略B・C)と、君主が率いる軍団か(親征)
    const hanV71 = scenario.virtual && !!this.hanType(f) && this.hanMode !== "A";
    const royal = hanV71 && !!a.commanderId && a.commanderId === this.c.rulerOf(f)?.id;
    for (const city of near) {
      // 遊牧の国(Version 70):冬(12〜2月)は草原で冬営し、攻めに出ない
      if (isNomad(f) && nomadWinter(this.c)) { reject("冬営(草原の冬)"); continue; }
      const dist = distanceKm(city, a);
      // 遠さは、自国のいちばん近い都市から測る(軍団は前線へ進んでから攻める)。軍団からは、その倍まで
      const nearestMine = Math.min(...mine.map((m) => distanceKm(m, city)));
      // Version 70:西晋の残りの都市(4都市以下)は、遠くても攻める(西晋がある間は漢の皇帝に即位できない。Version 69 の X1 で200年即位が遅れた)
      const longReach = this.hanRemnantCity(f, city.id) ? HAN_PLAN.mission.remnantReach : 1;
      if (nearestMine > reach * longReach || dist > reach * 2.2 * longReach) { reject("目標が遠すぎる"); continue; }
      if (this.hanBlocked(f, city.id)) { reject("繰り返し失敗した目標"); continue; }
      if (this.testOnlyCities && this.hanType(f) && !this.testOnlyCities.has(city.id)) { reject("試験:荊州の周辺だけで動く"); continue; }
      // 最近(1年以内に)攻めて失敗した目標は、しばらく選ばない
      const failedAt = this.failed[`${f}|${city.id}`];
      if (failedAt !== undefined && this.c.day - failedAt < 360) { reject("最近失敗した目標"); continue; }
      // 西域の小国は、遠い中国本土へは攻め込まない(自国の都市から600km以内だけ)
      if (mine.every((m) => m.lon < 96) && city.lon >= 96 && nearestMine > 600) { reject("小国の遠征は無謀"); continue; }
      // 到着までの日数(地形の難しさで延びる)
      const terrain = this.c.terrainKindAt(city.lon, city.lat);
      const difficulty = TERRAIN_DIFFICULTY[terrain] ?? 1;
      const days = (dist * difficulty) / (rules.plan.marchKmPerDay * (1 + 0.15 * cmd.mobility));
      // 兵糧:補給の届かない区間を歩く日数ぶん(往きと、包囲の日数)を持っていること
      const gap = Math.max(0, nearestMine - this.c.supplyRangeKm);
      // 山地・高山・砂漠では歩みが遅いので、その分の日数で見積もる
      const foodNeed = ((gap * difficulty * difficulty) / rules.plan.marchKmPerDay) * foodMargin * 2 + rules.plan.foodReserveDays;
      if (gap > 0 && a.food < foodNeed) { reject("兵糧不足"); continue; }
      // 守りの強さ(自動戦闘と同じ式)+ 敵の援軍の見込み
      const cs = this.c.cityState(city);
      const owner = scenario.cityOwners[city.id];
      const guards = this.c.armies.filter((o) => o.army.factionId === owner && distanceKm(o.army, city) < 60).reduce((sum, o) => sum + this.armyPower(o), 0);
      // 援軍の見込み:手の空いている(戦っていない・ほかへ出ていない)敵の軍団だけを、距離で割り引いて数える
      const relief = this.c.armies.filter((o) => o.army.factionId === owner && o.status !== "fighting" && o.status !== "marching" && distanceKm(o.army, city) >= 60 && distanceKm(o.army, city) < rules.plan.reliefKm)
        .reduce((sum, o) => sum + this.armyPower(o) * (1 - distanceKm(o.army, city) / rules.plan.reliefKm), 0);
      const defense = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(city.defense ?? 40) + guards + relief * 0.4;
      let ratio = power / Math.max(1, defense);
      let partner: ArmyState | undefined;
      let partner2: ArmyState | undefined;
      // 1軍団で足りなければ、近くの手の空いた軍団(2つまで)と共同で攻める
      if (ratio < attackRatio) {
        const near2 = partners.filter((x) => this.ready(x) && distanceKm(x.army, city) < reach && !this.opOf(x.army.id)).sort((x, y) => distanceKm(x.army, city) - distanceKm(y.army, city));
        partner = near2[0];
        if (partner) ratio = (power + this.armyPower(partner)) / Math.max(1, defense);
        if (ratio < attackRatio && near2[1] && posture !== "defend") {
          partner2 = near2[1];
          ratio = (power + this.armyPower(partner) + this.armyPower(partner2)) / Math.max(1, defense);
        }
        if (ratio < attackRatio) {
          if (!best) shortOf = { city, need: defense * attackRatio - power };
          reject(relief > guards + 1 ? "敵の援軍が見込まれる" : "兵力不足");
          continue;
        }
      }
      // 価値:経済・食糧・都市の格。首都と関所は戦略上重い。統一志向なら敵の首都をいっそう重んじる
      let value = 40 + (city.economy ?? 0) + (city.food ?? 0) * 0.5 + (city.kind === "pass" ? 60 : cityLevelOf(city) * 40);
      // 首都(Version 41):国家の首都はいっそう重い(落とせば君主を捕らえ、国を滅ぼせる見込みがある)
      const enemyCapital = this.c.isCapital?.(city.id);
      // 重みは国の大きさに比べる:都市が1つ2つの小国の首都を、大国の首都と同じには重んじない(遠くの小国への無謀な遠征を防ぐ)
      if (enemyCapital) {
        const size = Math.min(1, Math.max(0, (this.citiesOf(owner ?? "").filter((k) => k.kind !== "pass").length - 1) / 4));
        value *= 1 + (posture === "unify" ? 1.2 : 0.6) * size;
        const r = this.c.rulerOf(owner ?? "");
        if (size > 0 && r && this.c.placement.locationOf(r.id).cityId === city.id) value *= 1 + 0.15 * size;
      } else if (city.rank === "capital") value *= posture === "unify" ? 1.4 : 1.15;
      if (focus) {
        const ow = owner ?? "";
        if (ow === focus) value *= 1 + 0.4 * hist;
        // 主な敵と争っているあいだ、弱い周辺の国への攻撃は控える(自国の首都のそば150km以内の目標は除く)。
        // 史実重視のモードでは、いっそう強く控える(八王の乱の最中の晋が、周りの小勢力に手を回せなかったように)
        else if (this.strengthOf(ow) < myPow * 0.3 && !(cap && distanceKm(cap, city) < 150)) value *= this.c.historyMode === "historic" ? 0.15 : this.c.historyMode === "free" ? 0.8 : 0.5;
      }
      // 反乱で生まれた勢力(自国から独立した勢力など)は、早めに討つ
      if (/_n\d+$/.test(owner ?? "")) value *= 1.5;
      // 好機(劉裕の北伐の追加):北伐の雄は、君主の死・内紛で揺れる国を狙う。夏は、手薄な関中を狙う
      const opp = this.opportunity(f, owner ?? "", city, s);
      value *= opp.mult;
      // 戦後に保てるか:自国の都市から近いほどよい
      const sustain = 1 / (1 + nearestMine / 300);
      // 自国の守りの手薄さ:首都を守る軍団がこれだけなら、首都から遠い目標は控える
      const exposure = cap && this.c.armies.filter((x) => x.army.factionId === f).length <= 1 && distanceKm(cap, city) > 300 ? 0.6 : 1;
      // 首都の守りを空にしない(Version 41):この軍団が首都の唯一の守りで、敵が首都に迫っているなら、遠い目標は大きく控える
      const capGuards = cap ? this.c.armies.filter((x) => x.army.factionId === f && x !== s && distanceKm(x.army, cap) < rules.plan.homeGuardKm).length : 1;
      const capDanger = cap ? this.c.armies.some((o) => this.c.atWar(f, o.army.factionId) && distanceKm(o.army, cap) < rules.plan.homeGuardKm * 1.5) : false;
      const reserve = cap && capGuards === 0 && capDanger && distanceKm(cap, a) < rules.plan.homeGuardKm && distanceKm(cap, city) > 250 ? 0.4 : 1;
      // 首都が危うい(敵の力が首都の守りの8割以上)ときは、首都を守れる唯一の軍団を、首都から100km超の目標へは出さない(Version 42)
      if (cap && capGuards === 0 && distanceKm(cap, a) < rules.plan.homeGuardKm && distanceKm(cap, city) > 100 && capLevel >= 0.8) { reject("首都の守りを空けられない"); keptHome = true; continue; }
      if (besetting && cap && distanceKm(cap, city) > 150) { reject("周りの敵が強大で、本拠を離れられない"); keptHome = true; continue; }
      // 戦略的な関心(Version 42):関心の薄い遠い目標は、勝算が大きく(3倍以上)価値も高い(200以上)ときだけ選ぶ
      const intr = this.interest(f, city);
      if (intr < 0.25 && (ratio < 3 || value < 200)) { reject("戦略的な関心の外(遠く、得るものが少ない)"); continue; }
      // 史実の遠征の目標(Version 69):歴史の事件で決まった目標の都市は、重みを2.5倍にする(実際に攻めるのは軍団)
      // Version 70:楚・漢の国家戦略の攻略目標(段階・経路・西晋の都市)も、史実勢力の目標と同じく重んじる
      const histGoal = this.c.history?.goalCity?.(f) === city.id || this.hanGoalCity(f, city.id) || this.c.history?.agents.goalCity(f, city.id) ? 2.5 : 1;
      // Version 71:国家目標の優先度(江南90・荊州95・本土防衛100・二都回復80〜100・ふつうの北方50・遠方20。÷90 を掛ける)と、重要な都市(建康・江陵・武昌・成都)
      const prio = hanV71 ? this.hanPriority(f, city, nearestMine) : null;
      const prioW = prio ? prio.value / 90 : 1;
      // Version 71:江南統一の前(段階1・2)は、遠方への遠征(自国の都市から420km超)はしない
      if (prio && prio.label === "遠方への遠征") { reject("遠方への遠征(江南統一の前は控える)"); continue; }
      if (hanV71 && HAN_PLAN.keyCities.ids.includes(city.id)) value *= 1.5;
      // Version 71:軍団の役割(首都守備軍・荊州防衛軍は、受け持ちの所から遠い目標へは出ない)
      const role = hanV71 ? this.hanState[f]?.roles?.[a.id] : undefined;
      if (role === "首都守備軍" && cap && distanceKm(cap, city) > 220) { reject("首都守備軍の役目(首都から遠い目標へは出ない)"); continue; }
      if (role === "荊州防衛軍") { const wan = this.c.cities.find((k) => k.id === "wan"); if (wan && distanceKm(wan, city) > 260) { reject("荊州防衛軍の役目(北の守りから遠い目標へは出ない)"); continue; } }
      // Version 71:劉皓(君主)の親征の判断。禁止はしない。重要な戦いか勝算が十分で、補給・退路・首都の安全がそろうときだけ自ら率いる
      if (royal) {
        const C = HAN_PLAN.campaign;
        const important = this.hanGoalCity(f, city.id) || this.isJiangnan(city.id) || !!this.c.isCapital?.(city.id) || cityLevelOf(city) >= 3 || (prio?.label === "二都回復");
        const why: string[] = [];
        if (ratio < C.minRatio) why.push(`勝算が足りない(${ratio.toFixed(1)}倍)`);
        if (!important && ratio < C.safeRatio) why.push("重要な戦いではない");
        if (days > C.maxDays) why.push(`遠い(約${Math.round(days)}日)`);
        if (gap > 120) why.push(`補給の届かない所を長く歩く(${Math.round(gap)}km)`);
        if (nearestMine > C.retreatKm) why.push(`退く先の自国の都市が遠い(${Math.round(nearestMine)}km)`);
        if (capLevel >= C.capitalDanger) why.push("首都が危うい");
        if (relief > (guards + 1) * 1.5 && ratio < C.safeRatio) why.push("敵の援軍に囲まれるおそれ");
        if (why.length) { reject(`親征を見送る(${why[0]})`); continue; }
      }
      const score = (value * Math.min(ratio, 3) * sustain * exposure * reserve * (0.3 + 0.7 * intr) * histGoal * prioW) / (days + 5) / difficulty;
      const why = `${city.name}(${this.name(owner)})の守りが${ratio >= 2.5 ? "薄い" : "崩せる"}ため攻撃目標に設定(${opp.why ? `${opp.why}・` : ""}勝算${ratio.toFixed(1)}倍・到着約${Math.round(days)}日${partner ? `・${partner.army.name}と共同` : ""}${relief > 0 ? "・援軍の見込みあり" : ""})`;
      const cand: Cand = { city, score, ratio, days, need: defense * attackRatio, why, partner, partner2, value: Math.round(value), foodNeed: Math.round(foodNeed), nearestMine: Math.round(nearestMine) };
      cands.push(cand);
      if (!best || score > best.score) best = cand;
    }
    // 実際の道のり(Version 42):上位3つの候補を、軍団からの経路で見直す。遠回り(直線の2.2倍超)や、
    // 道のりが行動範囲の2.5倍(統一の方針は3倍)を超える目標は選ばない。日数も経路の長さで見積もり直す
    let chosenRoute: ReturnType<Campaign["planRoute"]> = null;
    if (best) {
      const limit = reach * (posture === "unify" ? 3 : 2.5);
      let pick: Cand | null = null;
      let pickScore = -1;
      for (const cnd of [...cands].sort((x, y) => y.score - x.score).slice(0, 3)) {
        const r = this.c.planRoute(a.id, cnd.city, 3);
        if (!r) { reject("経路が見つからない"); continue; }
        const straight = Math.max(1, distanceKm(a, cnd.city));
        if (r.km > limit || (r.km > straight * 2.2 && r.km > 400)) { reject("実際の道のりが遠すぎる"); continue; }
        const rdays = (cnd.days * r.km) / straight;
        const sc = (cnd.score * (cnd.days + 5)) / (rdays + 5);
        if (sc > pickScore) { pick = { ...cnd, days: rdays, score: sc }; pickScore = sc; chosenRoute = r; }
      }
      best = pick;
    }
    if (keptHome && !best) st.guards++;
    if (!best) {
      // 兵が足りないだけなら、そばの自国の都市で兵を集めてから攻める(守備兵の余りを軍団に加える)
      if (shortOf && s.supplied && (posture === "invade" || posture === "unify" || posture === "expand")) {
        const home = this.homeOf(s, mine);
        const spare = this.c.cityState(home).garrison - Math.max(rules.costs.minGarrison * 2, garrisonCap(home) * 0.3);
        if (distanceKm(home, a) < 60 && spare >= 1000 && totalTroops(a) < rules.costs.maxArmy * rules.costs.armyGrowth) {
          const n = Math.min(spare, shortOf.need * 1.2, 6000);
          if (this.c.reinforce(a.id, home.id, n) === null) {
            this.note(f, `${shortOf.city.name}を攻める兵が足りないため、${home.name}で${a.name}に${Math.round(n)}人を加える`);
            return;
          }
        }
      }
      // 見送りの理由を記録する(いちばん多い理由)
      const top = Object.entries(reasons).sort((x, y) => y[1] - x[1])[0];
      if (top) {
        st.notLaunched[top[0]] = (st.notLaunched[top[0]] ?? 0) + 1;
        // 目標が遠いだけなら、前線の自国の都市まで進んで集結する(攻めの方針のときだけ)
        if (top[0] === "目標が遠すぎる" && (posture === "invade" || posture === "unify" || posture === "expand")) {
          const front = [...mine].filter((m) => m.kind !== "pass")
            .map((m) => ({ m, d: Math.min(...enemyCities.map((e) => distanceKm(m, e))) }))
            .sort((x, y) => x.d - y.d)[0];
          // ただし、遠すぎる前線(900km超)へは送らない。同じ前線に集める軍団は2つまで。
          // 中国本土の軍団を、補給の届かない西域の前線へ大移動させることはしない(大国の無謀な遠征の防止)
          const heading = front ? this.c.armies.filter((x) => x.army.factionId === f && x !== s && distanceKm(x.army, front.m) < 120).length : 0;
          const crossRegion = front ? (a.lon >= 96) !== (front.m.lon >= 96) : false;
          if (front && !crossRegion && heading < 2 && distanceKm(front.m, a) > 120 && distanceKm(front.m, a) < 900 && front.d < distanceKm(a, near[0] ?? front.m) && this.goTo(s, front.m.lon, front.m.lat)) {
            this.note(f, `${a.name}を前線の${front.m.name}へ進めて集結させる(敵の都市まで${Math.round(front.d)}km)`);
            return;
          }
        }
        this.note(f, `${a.name}の出兵を見送る — ${top[0]}`);
      }
      return;
    }
    st.planned++;
    const route = chosenRoute;
    if (!route) {
      st.notLaunched["経路が見つからない"] = (st.notLaunched["経路が見つからない"] ?? 0) + 1;
      this.note(f, `${best.city.name}への道が見つからず、出兵を中止`);
      return;
    }
    this.c.orderMove(a.id, route);
    st.moves++;
    st.dispatched++;
    const op = this.addOp(f, s, "attack", { targetCityId: best.city.id, reason: best.why });
    // 出兵の判断の記録(Version 42):出発・目標・経路・兵糧・価値・自国の守り・ほかの候補
    {
      const home = this.homeOf(s, mine);
      const capN = cap ? this.c.armies.filter((x) => x.army.factionId === f && x !== s && distanceKm(x.army, cap) < rules.plan.homeGuardKm).length : 0;
      this.decisions.push({
        date: this.c.dateText(), faction: f, army: a.name, from: home.name, target: best.city.name, owner: this.name(scenario.cityOwners[best.city.id]),
        routeKm: Math.round(route.km), straightKm: Math.round(distanceKm(a, best.city)), days: Math.round(best.days), foodNeed: best.foodNeed ?? 0, food: Math.round(a.food),
        value: best.value ?? 0, ratio: Math.round(best.ratio * 10) / 10, score: Math.round(best.score * 100) / 100, nearestMine: best.nearestMine ?? 0, posture,
        homeGuards: capN, others: cands.filter((x) => x !== best).sort((x, y) => y.score - x.score).slice(0, 4).map((x) => `${x.city.name}(${Math.round(x.score * 100) / 100})`),
      });
      if (this.decisions.length > 400) this.decisions.splice(0, this.decisions.length - 400);
    }
    if (this.c.isCapital?.(best.city.id)) st.capitalAttacks++;
    if (op.vsPlayer) st.vsPlayer++;
    if (best.city.lon < 96 && !mine.some((m) => m.lon < 96)) this.c.logistics.expeditions[f] = (this.c.logistics.expeditions[f] ?? 0) + 1;
    if (royal) { const hs = this.hanSt(f); hs.royalCampaigns = (hs.royalCampaigns ?? 0) + 1; }
    this.note(f, `${a.name}(${a.commanderId ? persons.find((x) => x.id === a.commanderId)?.name : "指揮官なし"})を${royal ? "、君主みずから率いて(親征)" : ""}出兵 — ${best.why}`);
    for (const pt of [best.partner, best.partner2]) {
      if (pt && this.goTo(pt, best.city.lon, best.city.lat, true)) {
        this.addOp(f, pt, "support", { targetCityId: best.city.id, leadId: op.id, reason: "共同攻撃" });
        st.dispatched++;
        st.coordinated++;
        if (op.vsPlayer) st.vsPlayer++;
      }
    }
  }

  // ===== 西域への自主的な遠征(Version 40.1) =====
  /** 補給に使える拠点:自国・同盟国・属国のオアシスと河西の都市 */
  private westBases(f: string): City[] {
    return this.c.cities.filter((k) => {
      const o = scenario.cityOwners[k.id];
      if (!o || (!k.oasis && k.lon >= 101)) return false;
      return o === f || ["alliance", "vassal"].includes(this.c.relationOf(f, o)) || this.c.diplo.overlord[o] === f;
    });
  }

  /**
   * 河西(敦煌・酒泉・張掖など)を持つ国が、西域の国への遠征を考える(月に1度)。
   * 交易路の価値・敵の兵力・オアシスでの補給の届かない区間・遠征の兵糧と兵を見比べ、
   * まず従属を求め、断られて割に合えば、軍団を集結地(オアシス)に集め、兵糧を満たしてから出発させる。
   */
  private westPlan(f: string, power: number, posture: Posture, pers: Personality, day: number, rich: boolean): void {
    const mine = this.citiesOf(f);
    if (this.c.diplo.overlord[f] || mine.every((k) => k.lon < 96) || !mine.some((k) => k.lon < 101)) return;
    if (this.expeditions[f]) return;
    // 仮想シナリオの漢(Version 68):中国本土の半分を持つまでと、届く敵と戦っているあいだは、西域へ遠征しない(建国期に主力を遠くへ出して首都を失った)
    if (scenario.virtual && this.hanType(f) && (this.c.court.coreShare(f) < 0.5 || scenario.factions.some((g) => g.id !== f && this.isLive(g.id) && this.c.atWar(f, g.id) && this.c.diplo.neighbors(f, g.id) && this.citiesOf(g.id).some((k) => k.lon >= 101)))) return;
    // 仮想シナリオの漢(Version 67):西域遠征の失敗が勝ちより3回以上多くなったら、10年は新しい西域遠征をしない(無謀な遠征を繰り返さない)
    if (scenario.virtual && this.hanType(f)) {
      const st = this.st(f);
      const cd = (this.westPause[f] ??= { until: -1, base: 0 });
      if (day < cd.until) return;
      if (st.westFailed - st.westWon - cd.base >= 3) { cd.until = day + 3600; cd.base = st.westFailed - st.westWon; this.note(f, "西域遠征の失敗が続いたため、10年のあいだ西域遠征を控える"); return; }
    }
    if (!(posture === "expand" || posture === "invade" || posture === "unify" || (posture === "develop" && rich))) return;
    const hg = this.hanGoals(f);
    const westGoal = (hg.includes("西域遠征") || hg.includes("シルクロードの支配")) && (this.c.court.coreShare(f) >= 0.6 || this.c.history?.flags.vh_unified === f);
    if (chance(`${day}|${f}|west`) > 0.35 + 0.3 * pers.unify + 0.2 * pers.aggr + (westGoal ? 0.3 : 0)) return;
    const bases = this.westBases(f);
    if (!bases.length) return;
    type W = { g: string; city: City; gate: City; gap: number; trade: number; pw: number; score: number; foodNeed: number };
    let best: W | null = null;
    for (const fac of scenario.factions) {
      const g = fac.id;
      if (g === f || g === this.c.playerFactionId || !this.isLive(g)) continue;
      const theirs = this.citiesOf(g);
      if (!theirs.every((k) => k.lon < 96)) continue;
      if (["alliance", "vassal"].includes(this.c.relationOf(f, g)) || this.c.diplo.overlord[g] === f) continue;
      // 目標の都市:補給の拠点にいちばん近い都市。集結地:その都市にいちばん近い拠点
      let city = theirs[0];
      let gate = bases[0];
      let dmin = Infinity;
      for (const t of theirs) for (const b of bases) { const d = distanceKm(b, t); if (d < dmin) { dmin = d; city = t; gate = b; } }
      const gap = Math.max(0, dmin - this.c.supplyRangeKm);
      if (dmin > 700) continue;
      const trade = theirs.reduce((sum, t) => sum + this.c.trade.market(t), 0);
      // 敵の兵力:国全体ではなく、目標の都市の守り(城壁込み)と、300km以内の敵の軍団
      const cs = this.c.cityState(city);
      const pw = cs.garrison * (0.55 + cs.morale / 220) * wallBonus(city.defense ?? 40) + this.c.armies.filter((o) => o.army.factionId === g && distanceKm(o.army, city) < 300).reduce((sum, o) => sum + this.armyPower(o), 0);
      // 砂漠は歩みが遅く、食糧(水を含む)を多く使う:補給の届かない区間の日数 × 2.4 + 余裕10日
      const foodNeed = Math.min(88, (gap / (rules.plan.marchKmPerDay * 0.85)) * 2.4 + 10);
      const score = (trade * 8 + theirs.length * 40) / (pw / 800 + gap / 120 + 1);
      if (!best || score > best.score) best = { g, city, gate, gap, trade, pw, score, foodNeed };
    }
    if (!best) return;
    const st = this.st(f);
    st.westPlans++;
    const gn = this.name(best.g);
    this.note(f, `西域経略を検討:${gn}(${best.city.name})— 交易の価値${Math.round(best.trade)}・敵の兵力${Math.round(best.pw)}・補給の届かない区間${Math.round(best.gap)}km・必要な兵糧${Math.round(best.foodNeed)}日分・集結地${best.gate.name}`);
    // 1) まず従属を求める(国力が相手の国全体の4倍以上なら)
    if (power > this.strengthOf(best.g) * 4) {
      st.westVassalTries++;
      const r = this.c.diplo.act(f, best.g, "vassal");
      if (r.ok) {
        st.westVassals++;
        this.note(f, `${gn}が従属を受け入れた(戦わずに西域へ勢力を広げる)`);
        return;
      }
      this.note(f, `${gn}は従属を断った`);
    }
    // 2) 遠征の軍団:敵の兵力の1.8倍以上の、手の空いた軍団(集結地から1,500km以内)
    const army = this.c.armies.filter((s) => s.army.factionId === f && s.status !== "fighting" && !this.opOf(s.army.id) && !this.c.history?.taggedArmy(s.army.id) && !this.c.history?.reservedArmy(s.army.commanderId) && distanceKm(s.army, best!.gate) < 2600 && this.armyPower(s) >= best!.pw * 1.6)
      .sort((x, y) => distanceKm(x.army, best!.gate) - distanceKm(y.army, best!.gate))[0] ?? this.raiseExpedition(f, best.gate, best.pw * 1.6);
    if (!army) {
      st.notLaunched["西域遠征の兵が足りない"] = (st.notLaunched["西域遠征の兵が足りない"] ?? 0) + 1;
      // 国力では十分に勝るなら、遠征のために兵を集める(募兵と軍団の編成を増やす)
      if (power > this.strengthOf(best.g) * 1.5 && !this.buildUp[f]) {
        this.buildUp[f] = true;
        this.shortSeen[f] = (st.notLaunched["兵力不足"] ?? 0) - 3;
        st.buildUps++;
        this.note(f, `${gn}への遠征に出せる軍団がないため、兵を集める(敵の守り${Math.round(best.pw)})`);
      } else this.note(f, `${gn}への遠征は、出せる軍団がないため見送る`);
      return;
    }
    if (!this.c.atWar(f, best.g)) {
      const r = this.c.diplo.act(f, best.g, "war");
      if (!r.ok) return;
      st.wars++;
    }
    this.expeditions[f] = { target: best.g, cityId: best.city.id, gateId: best.gate.id, armyId: army.army.id, since: day, state: "gather", foodNeed: best.foodNeed };
    this.note(f, `${gn}への西域遠征を決定:${army.army.name}を${best.gate.name}に集結させる`);
  }

  /** 遠征の軍団を、河西・西域の自国の都市の守備兵から編成する(足りなければ undefined) */
  private raiseExpedition(f: string, gate: City, need: number): ArmyState | undefined {
    const near = this.citiesOf(f).filter((k) => k.kind !== "pass" && k.lon < 104).sort((a, b) => distanceKm(a, gate) - distanceKm(b, gate));
    for (const k of near) {
      const spare = this.c.cityState(k).garrison - Math.max(rules.costs.minGarrison, garrisonCap(k) * 0.25);
      const troops = Math.min(spare, rules.costs.maxArmy);
      if (troops < Math.max(1500, need * 1.1)) continue;
      const cmd = persons.filter((x) => x.factionId === f && x.role === "general" && this.c.personStatus(x.id) === "active" && !this.c.postOf(x.id)).sort((a, b) => b.leadership + b.war - (a.leadership + a.war))[0];
      const r = this.c.raiseArmy(k.id, troops, cmd?.id, 1500);
      if (typeof r === "string") continue;
      this.note(f, `${k.name}で西域遠征の軍団を編成(${Math.round(troops)}人、軍団長:${cmd?.name ?? "なし"})`);
      return r;
    }
    return undefined;
  }

  /** 遠征の進み具合を見る(集結 → 兵糧を満たして出発 → 到着・攻城 → 占領か失敗) */
  private handleExpedition(f: string): void {
    const e = this.expeditions[f];
    if (!e) return;
    const st = this.st(f);
    const day = Math.floor(this.c.day);
    const city = this.c.cities.find((k) => k.id === e.cityId)!;
    const gate = this.c.cities.find((k) => k.id === e.gateId)!;
    const s = this.c.stateOf(e.armyId);
    const owner = scenario.cityOwners[city.id];
    const end = (why: string): void => {
      delete this.expeditions[f];
      this.note(f, `西域遠征(${city.name}):${why}`);
    };
    if (owner === f) { st.westWon++; return end("占領した"); }
    if (!this.c.atWar(f, e.target) || this.c.diplo.overlord[e.target] === f) { st.westDiplomatic++; return end(`${this.name(e.target)}と和平・従属で決着した`); }
    if (!s) { st.westFailed++; return end("遠征軍を失った"); }
    if (e.state === "gather") {
      if (day - e.since > 360) { st.westFailed++; return end("集結が1年を過ぎたため取りやめた"); }
      if (s.status === "fighting") return;
      if (distanceKm(s.army, gate) > 60) {
        if (s.status !== "marching") this.goTo(s, gate.lon, gate.lat);
        return;
      }
      // 集結地で兵糧を満たしてから出発する(オアシスでの補給)
      if (s.army.food < e.foodNeed || !s.supplied) return;
      const route = this.c.planRoute(s.army.id, city, 3);
      if (!route) { st.westFailed++; return end("道が見つからない"); }
      this.c.orderMove(s.army.id, route);
      st.moves++;
      st.dispatched++;
      st.westDispatched++;
      const op = this.addOp(f, s, "attack", { targetCityId: city.id, reason: "西域遠征", expedition: true });
      if (op.vsPlayer) st.vsPlayer++;
      this.c.logistics.expeditions[f] = (this.c.logistics.expeditions[f] ?? 0) + 1;
      e.state = "march";
      this.note(f, `${s.army.name}が${gate.name}から${city.name}へ出発(兵糧${Math.round(s.army.food)}日分・西域遠征)`);
      return;
    }
    // 進軍中:作戦が終わっていれば(撤退・中止)、遠征は失敗
    if (!this.opOf(s.army.id)) { st.westFailed++; return end("遠征軍が引き返した"); }
  }

  // ===== 戦闘の記録(Campaign から呼ぶ) =====
  onBattleStart(e: BattleEvent): void {
    const ai = (f: string): boolean => f !== this.c.playerFactionId;
    const sides = [e.attackerFactionId, e.defenderFactionId].filter(ai);
    for (const f of new Set(sides)) {
      if (e.battleType === "siege_battle") this.st(f).sieges++;
      else this.st(f).fieldBattles++;
    }
    const op = this.opOf(e.attackerArmyId);
    if (op && e.battleType === "siege_battle") op.sieges = (op.sieges ?? 0) + 1;
    if (op && op.targetCityId && e.battleType === "siege_battle" && !op.arrived) {
      op.arrived = true;
      op.status = "arrived";
      this.st(op.factionId).arrived++;
      if (op.expedition) this.st(op.factionId).westArrived++;
    }
    // プレイヤーの都市への攻城は、どの任務(攻撃・迎撃の追撃など)から起きたものでも数える
    if (e.battleType === "siege_battle" && e.defenderFactionId === this.c.playerFactionId && ai(e.attackerFactionId)) this.st(e.attackerFactionId).vsPlayerSieges++;
  }

  onBattleResult(e: BattleEvent, r: BattleResult): void {
    const f = e.attackerFactionId;
    if (r.siege?.captured) this.lastCapture[this.pairKey(f, e.defenderFactionId)] = Math.floor(this.c.day);
    if (f === this.c.playerFactionId) return;
    if (r.siege?.captured) {
      this.lastCapture[this.pairKey(f, e.defenderFactionId)] = Math.floor(this.c.day);
      this.st(f).captures++;
      if (e.defenderFactionId === this.c.playerFactionId) this.st(f).vsPlayerCaptures++;
      this.note(f, `${e.location.name}を攻め落とした`);
      const op = this.opOf(e.attackerArmyId);
      if (op) this.endOp(op);
      // 落とした城に兵を残す(劉裕の北伐の追加):北伐の雄の軍は、自国の都市から250km以上離れた城を落としたとき、
      // 軍団の兵の15%(最大4,000)を守備兵として残す(落とした城がすぐ奪い返されないように)
      const s = this.c.stateOf(e.attackerArmyId);
      const city = e.defenderCityId ? this.c.cities.find((k) => k.id === e.defenderCityId) : undefined;
      if (s && city && persons.find((p) => p.id === s.army.commanderId)?.traits?.includes("北伐の雄")) {
        const others = this.citiesOf(f).filter((k) => k.id !== city.id && k.kind !== "pass");
        const far = !others.length || Math.min(...others.map((k) => distanceKm(k, city))) > 250;
        const n = Math.min(4000, Math.floor(totalTroops(s.army) * 0.15));
        if (far && n >= 500) {
          const ratio = n / Math.max(1, totalTroops(s.army));
          for (const k of ["infantry", "cavalry", "archer"] as const) s.army.troops[k] -= Math.floor(s.army.troops[k] * ratio);
          const cs = this.c.cityState(city);
          this.c.cityStates[city.id] = { ...cs, garrison: cs.garrison + n };
          this.note(f, `${city.name}に${n}人を残して守らせる(本国から遠いため)`);
        }
      }
    } else if (r.winner === "defender") {
      let op = this.opOf(e.attackerArmyId);
      const s = this.c.stateOf(e.attackerArmyId);
      // 歴史の事件の攻城戦(広固・長安など)は、AIの作戦を持たない。力攻めに失敗しても兵と兵糧が十分なら、
      // AIの攻城と同じく包囲(兵糧攻め)に移れるよう、ここで攻撃の作戦を持たせる(劉裕の北伐の追加。広固は8か月の包囲で落ちた)
      if (!op && s && e.histId && e.battleType === "siege_battle" && e.defenderCityId) op = this.addOp(f, s, "attack", { targetCityId: e.defenderCityId, reason: "歴史の事件の攻城を続ける", arrived: true, status: "arrived", troops0: Math.round(totalTroops(s.army) / 0.9) });
      // 攻城に失敗しても、兵が6割以上残り、兵糧に余裕があれば、攻め方を変えて包囲(兵糧攻め)に移る(1つの作戦で1度だけ)
      const city = e.defenderCityId ? this.c.cities.find((k) => k.id === e.defenderCityId) : undefined;
      if (op && s && city && e.battleType === "siege_battle" && !op.blockaded && op.status !== "retreating" && totalTroops(s.army) >= op.troops0 * 0.6 && (s.supplied || s.army.food >= 60)) {
        op.kind = "blockade";
        op.blockaded = true;
        op.blockadeStart = Math.floor(this.c.day);
        this.st(f).blockades++;
        this.note(f, `${city.name}を力攻めで落とせないため、攻め方を変えて包囲する(兵糧攻め)`);
        this.goTo(s, city.lon + (s.army.lon > city.lon ? 0.35 : -0.35), city.lat);
        return;
      }
      if (op && s && op.status !== "retreating") {
        const mine = this.citiesOf(f);
        if (mine.length) this.retreat(op, s, mine, `${e.location.name}の戦いに敗れた`, "戦いに敗れた");
      }
    }
  }

  // ===== 保存 =====
  serialize(): StrategySave {
    return JSON.parse(JSON.stringify({ ops: this.ops, stats: this.stats, posture: this.posture, log: this.log.slice(-150), nextOp: this.nextOp, failed: this.failed, lastCapture: this.lastCapture, expeditions: this.expeditions, capitalMoved: this.capitalMoved, westPause: this.westPause, lastGrowth: this.lastGrowth, stallLog: this.stallLog, hanState: this.hanState, hanStallLog: this.hanStallLog })) as StrategySave;
  }

  restore(save: StrategySave | undefined): void {
    this.ops = [];
    this.stats = {};
    this.posture = {};
    this.log = [];
    this.nextOp = 1;
    this.failed = {};
    this.capitalMoved = {};
    this.lastCapture = {};
    this.expeditions = {};
    this.westPause = {};
    this.lastGrowth = {};
    this.stallLog = {};
    this.hanState = {};
    this.hanStallLog = {};
    this.hanGoalSet = {};
    if (!save) return;
    this.ops = (save.ops ?? []).filter((o) => this.c.stateOf(o.armyId));
    this.stats = save.stats ?? {};
    for (const s of Object.values(this.stats)) Object.assign(s, { ...emptyStats(), ...s });
    this.posture = save.posture ?? {};
    this.log = save.log ?? [];
    this.nextOp = save.nextOp ?? 1;
    this.failed = { ...(save.failed ?? {}) };
    this.capitalMoved = { ...(save.capitalMoved ?? {}) };
    this.lastCapture = { ...(save.lastCapture ?? {}) };
    this.expeditions = { ...(save.expeditions ?? {}) };
    this.westPause = JSON.parse(JSON.stringify(save.westPause ?? {}));
    this.lastGrowth = JSON.parse(JSON.stringify(save.lastGrowth ?? {}));
    this.stallLog = JSON.parse(JSON.stringify(save.stallLog ?? {}));
    // Version 70:前の版のセーブには無い(段階・停滞の検知は、読み込んだ日から数え始める)
    this.hanState = JSON.parse(JSON.stringify(save.hanState ?? {}));
    this.hanStallLog = JSON.parse(JSON.stringify(save.hanStallLog ?? {}));
  }
}
