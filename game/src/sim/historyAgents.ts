// Version 70:史実の重要人物の歴史的目標(仮想シナリオ「炎漢再興」だけ)。
// 人物が生きていて、目標の年代にあり、楚・漢に仕えていない・捕らわれていないとき、その人物のいる国のAIが、
// 史実の目標(活動地域の都市・宣戦の相手・建国)に向かって能動的に動く。歴史の進め方で補助の強さが変わる(史実重視・歴史改変・完全仮想)。
// してはならないこと:死んだ人物を生き返らせる・都市を事件で奪う・滅んだ国を理由なく生き返らせる・無敵化や強制の勝利。
import { cityLevelOf, persons, personById, scenario } from "../data";
import goalsData from "../data/rules/historicalPersonGoals.json";
import type { Campaign } from "./Campaign";
import { chance } from "./spoils";

export interface AgentDef {
  person: string; goal: string; from: number; to: number; region: string[]; targets: string; peace?: string;
  /**
   * 建国。after:史実の建国の年。Version 72:史実重視のモードでは、この年に必ず建国させる(forceFound)。
   * coup:その名の国(正規表現)に仕えていれば、君主の位を継ぐ(苻堅の即位など)。rename:君主なら国号と称号を史実のものに改める
   */
  found?: { after: number; state: string; title: string; coup?: string; rename?: boolean };
}
interface Assist { priority: number; buildUp: boolean; recruit: number; diplomacy: boolean; found: boolean; advance: boolean }
const DATA = goalsData as unknown as { assist: Record<string, Assist | null>; agents: AgentDef[] };
export const AGENTS = DATA.agents;
export const AGENT_ASSIST = DATA.assist;

/** 人物ごとの目標の状態(画面・報告・セーブ用) */
export type AgentState = "waiting" | "active" | "founded" | "blocked" | "done";
export const AGENT_STATE_LABEL: Record<AgentState, string> = { waiting: "時期を待つ", active: "目標に向けて行動中", founded: "建国した", blocked: "行動できない", done: "時期を過ぎた・亡くなった" };
export interface AgentStatus { state: AgentState; why: string; faction?: string; since?: number; founded?: string }

export class HistoryAgents {
  status: Record<string, AgentStatus> = {};
  /** 国ごとの、その月の目標(攻略目標の都市・宣戦の相手・停戦の相手・補助) */
  private goals: Record<string, { cities: Set<string>; targets: RegExp[]; peace: RegExp[]; assist: Assist; people: string[] }> = {};
  /** 建国・独立を試みた日(人物ごと。1年に1度まで) */
  private tried: Record<string, number> = {};

  constructor(private readonly c: Campaign) {}

  /** いまの歴史の進め方の補助(完全仮想・史実のシナリオは無し) */
  assist(): Assist | null {
    if (!scenario.virtual) return null;
    return AGENT_ASSIST[this.c.historyMode] ?? null;
  }

  /** 楚・漢(劉皓の皇統の国) */
  private han(f: string | undefined): boolean {
    return !!this.c.history?.hanFaction(f);
  }

  /** 毎月:目標の年代にある人物を見て、その国の目標を作り、建国・停戦を考える */
  monthly(): void {
    this.goals = {};
    const a = this.assist();
    if (!a) return;
    const { year } = this.c.calendar();
    const day = Math.floor(this.c.day);
    for (const d of AGENTS) {
      const st = (this.status[d.person] ??= { state: "waiting", why: `${d.from}年から` });
      if (st.state === "founded" && year <= d.to) { /* 建国のあとも、目標の年代のあいだは行動する */ } else if (st.state === "founded") continue;
      const p = personById(d.person);
      if (year < d.from) { st.state = "waiting"; st.why = `${d.from}年から(${p ? "ゲームにいる" : "まだ世に出ていない"})`; continue; }
      if (year > d.to) { if (st.state !== "founded") { st.state = "done"; st.why = `目標の年代(〜${d.to}年)を過ぎた`; } continue; }
      // Version 72:史実重視のモードでは、史実の建国者は、建国の年に必ず国を建てる(ゲームにいなければ、史実の地に登場させる)
      if (!p && this.c.historyMode === "historic" && d.found && year >= d.found.after) { this.forceFound(d, day); continue; }
      if (!p) { st.state = "blocked"; st.why = "この時点でゲームにいない(史実の登場の条件が整わなかった)"; continue; }
      const ps = this.c.personStatus(p.id);
      if (ps === "dead") { st.state = "done"; st.why = "亡くなった(生き返らせない)"; continue; }
      const holder = this.c.spoils.custodyOf(p.id)?.holder;
      if (holder && this.han(holder)) { st.state = "blocked"; st.why = "楚・漢に捕らわれている"; continue; }
      if (holder) { st.state = "blocked"; st.why = "捕らわれている"; continue; }
      const f = p.factionId;
      if (this.han(f)) { st.state = "blocked"; st.why = "楚・漢に仕えている(史実のように動かさない)"; continue; }
      // Version 72:史実重視のモードでは、史実の建国の年になれば必ず建国する(国を持たない人物でも、史実の地で建てる)
      if (this.c.historyMode === "historic" && a.found && d.found && year >= d.found.after && st.state !== "founded" && this.forceFound(d, day)) continue;
      const fac = scenario.factions.find((x) => x.id === f);
      if (!fac || fac.fallen || fac.passive || !this.c.cities.some((k) => scenario.cityOwners[k.id] === f)) { st.state = "blocked"; st.why = "国を持っていない"; continue; }
      if (st.state !== "active" && st.state !== "founded") { st.state = "active"; st.since = day; }
      st.faction = f;
      st.why = `${fac.name}で「${d.goal}」をめざす`;
      const g = (this.goals[f] ??= { cities: new Set(), targets: [], peace: [], assist: a, people: [] });
      for (const id of d.region) if (scenario.cityOwners[id] && scenario.cityOwners[id] !== f) g.cities.add(id);
      g.targets.push(new RegExp(d.targets));
      if (d.peace) g.peace.push(new RegExp(d.peace));
      g.people.push(p.name);
      // 建国・独立の意思決定:君主でなく、活動地域に拠点(太守・居所の都市)と兵4,000以上があれば、自立して国を建てる(1年に1度まで)
      if (a.found && d.found && year >= d.found.after && p.role !== "ruler" && day - (this.tried[d.person] ?? -9999) >= 360) this.tryFound(d, p.id, day);
    }
    if (a.diplomacy && scenario.virtual) this.survivalDiplomacy(day);
    // 史実に沿った外交:目標の相手でない国との2年以上の戦争は、停戦して目標に集中する(年に1度)
    if (a.diplomacy) for (const [f, g] of Object.entries(this.goals)) {
      if (f === this.c.playerFactionId) continue;
      for (const h of scenario.factions) {
        if (h.id === f || h.fallen || !this.c.atWar(f, h.id) || this.han(h.id)) continue;
        if (g.targets.some((re) => re.test(h.name)) && !g.peace.some((re) => re.test(h.name))) continue;
        if (Math.min(this.c.relationAge(f, h.id), day) < 720 || chance(`${day}|${f}|${h.id}|agentpeace`) > 1 / 12) continue;
        if (h.id === this.c.playerFactionId) { this.c.propose(f, "peace"); continue; }
        const r = this.c.diplo.act(f, h.id, "ceasefire");
        this.c.strategy.note(f, `歴史の目標(${g.people.join("・")})に集中するため、${h.name}との戦争をやめる(停戦:${r.ok ? "成った" : "断られた"})`);
      }
    }
  }

  /**
   * Version 71:建国期の史実の国の存続の外交(史実重視・歴史改変)。史実の建国者が君主の小さな国(都市4つまで)が、2倍以上強い国と
   * 半年以上戦っていれば、3か月に1度、停戦を申し入れる(相手が受けるかは外交の仕組みのまま。強制しない)。
   * Version 70 の試験Eで、劉淵の漢が306年に西晋に滅ぼされ、後の前趙・後趙の事件の前提が失われたため
   */
  private survivalDiplomacy(day: number): void {
    for (const d of AGENTS) {
      const st = this.status[d.person];
      if (!st || (st.state !== "active" && st.state !== "founded")) continue;
      const p = personById(d.person);
      if (!p || p.role !== "ruler" || this.c.personStatus(p.id) !== "active") continue;
      const f = p.factionId;
      if (f === this.c.playerFactionId || this.han(f)) continue;
      const mine = this.c.cities.filter((k) => k.kind !== "pass" && scenario.cityOwners[k.id] === f).length;
      if (!mine || mine > 4) continue;
      const myPow = this.c.strategy.strengthOf(f);
      for (const h of scenario.factions) {
        if (h.id === f || h.fallen || !this.c.atWar(f, h.id) || this.han(h.id) || h.id === this.c.playerFactionId) continue;
        if (this.c.strategy.strengthOf(h.id) < myPow * 2 || Math.min(this.c.relationAge(f, h.id), day) < 180) continue;
        if ((day + f.length) % 90 !== 0) continue;
        const r = this.c.diplo.act(f, h.id, "ceasefire");
        this.c.strategy.note(f, `建国期の国を保つため、強大な${h.name}に停戦を申し入れる(${r.ok ? "成った" : "断られた"})`);
      }
    }
  }

  /**
   * Version 72:史実重視のモードの、史実どおりの建国(利用者の指示「石勒・苻堅や英雄は必ず史実通りに動かして、国を建国させる」)。
   * - 史実の建国の年(found.after)に、人物が生きていて、捕らわれておらず、楚・漢に仕えていなければ、必ず国を建てる。
   * - coup:その国(苻健の前秦など)に仕えていれば、君主の位を継ぐ。rename:すでに君主なら、国号・称号を史実のものに改める。
   * - 拠点:活動地域の都市から選ぶ(自国の都市 → 楚・漢でもプレイヤーでもない国の都市)。活動地域がすべて楚・漢・プレイヤーの国のものなら、
   *   楚・漢による歴史改変として建てない(楚・漢・プレイヤーの都市は事件で奪わない)。
   * - ゲームにいない(登場の条件が整わなかった)人物は、拠点の都市の国に登場させてから建てる。死んだ人物は生き返らせない。
   * - 建国の地の守備兵を史実の挙兵の規模(1万2千)まで整える。戦いの強さは変えない(無敵化・強制の勝利はしない)。
   * 成れば true(その月の、ほかの判断はしない)
   */
  private forceFound(d: AgentDef, day: number): boolean {
    const st = this.status[d.person];
    const fd = d.found!;
    const year = this.c.calendar().year;
    if (year > d.to) return false;
    let p = personById(d.person);
    if (p && this.c.personStatus(p.id) === "dead") return false;
    if (p && this.c.spoils.custodyOf(p.id)) return false;
    if (p && this.han(p.factionId)) return false;
    const live = (f: string | undefined) => !!f && scenario.factions.some((x) => x.id === f && !x.fallen && !x.passive);
    // すでに君主:国号と称号を史実のものに改める
    if (p && p.role === "ruler") {
      const fac = scenario.factions.find((x) => x.id === p!.factionId);
      if (!fac) return false;
      if (fac.name !== fd.state) { const old0 = fac.name; fac.name = fd.state; fac.title = fd.title; this.c.court.ranks[fac.id] = /皇帝|天王/.test(fd.title) ? "emperor" : /王/.test(fd.title) ? "king" : "lord"; this.c.addNews(`${p.name}が国号を「${fd.state}」と改め、${fd.title}を称しました(史実の建国)`);
        this.c.listener.onUprising?.({ kind: "rename", personId: p.id, oldName: old0, newName: fd.state, title: fd.title, factionId: fac.id, cityId: this.c.capitalCityOf(fac.id)?.id, year }); }
      st.state = "founded"; st.founded = fac.id; st.faction = fac.id; st.why = `「${fac.name}」の君主(史実の建国の年 ${fd.after}年)`;
      return true;
    }
    // Version 72:ゲームにいない人物で、謀叛して位を奪う相手の国(その時代の王朝)があれば、その国に登場させてから謀叛させる
    if (!p && fd.coup) {
      const host = scenario.factions.find((g) => live(g.id) && !this.han(g.id) && g.id !== this.c.playerFactionId && new RegExp(fd.coup!).test(g.name) && this.c.cities.some((k) => k.kind !== "pass" && scenario.cityOwners[k.id] === g.id));
      if (host) p = this.c.court.addHistoricPerson(d.person, host.id) ?? undefined;
    }
    // 君主の位を継ぐ(苻堅が苻生を廃して即位する・劉裕が晋の禅譲を受けるなど。Version 72:その時代の王朝への謀叛として扱う)
    if (p && fd.coup && live(p.factionId) && new RegExp(fd.coup).test(scenario.factions.find((x) => x.id === p!.factionId)?.name ?? "") && this.c.historicSuccession(p.factionId, p.id)) {
      const fac = scenario.factions.find((x) => x.id === p!.factionId)!;
      const old0 = fac.name;
      fac.name = fd.state; fac.title = fd.title;
      this.c.court.ranks[fac.id] = /皇帝|天王/.test(fd.title) ? "emperor" : /王/.test(fd.title) ? "king" : "lord";
      st.state = "founded"; st.founded = fac.id; st.faction = fac.id; st.why = `「${fac.name}」の君主の位を継いだ(史実の即位 ${fd.after}年)`;
      this.c.addNews(`${p.name}が謀叛して${old0}の位を奪い、国号を「${fac.name}」と改めて${fd.title}を称しました(史実の即位)`);
      this.c.listener.onUprising?.({ kind: "coup", personId: p.id, oldName: old0, newName: fac.name, title: fd.title, factionId: fac.id, cityId: this.c.capitalCityOf(fac.id)?.id, year: this.c.calendar().year });
      this.c.history?.log("state", `${p.name}が${fac.name}の君主の位を継いだ(歴史の目標:${d.goal})`);
      return true;
    }
    // 拠点の都市:活動地域の、楚・漢でもプレイヤーでもない国の都市(自国の都市を先に)。都でない都市を先に
    const player = this.c.playerFactionId;
    const cands = d.region.map((id) => this.c.cities.find((k) => k.id === id)).filter((k): k is NonNullable<typeof k> => !!k && k.kind !== "pass")
      .filter((k) => { const o = scenario.cityOwners[k.id]; return live(o) && !this.han(o) && o !== player; });
    const mine = (k: { id: string }) => !!p && scenario.cityOwners[k.id] === p.factionId;
    const capital = (k: { id: string }) => scenario.factions.some((g) => !g.fallen && this.c.capitalCityOf(g.id)?.id === k.id);
    cands.sort((x, y) => Number(mine(y)) - Number(mine(x)) || Number(capital(x)) - Number(capital(y)));
    const base = cands[0];
    if (!base) {
      st.state = "blocked";
      st.why = `活動地域(${d.region.join("・")})に、建国の地がない(楚・漢かプレイヤーの国が持つ。楚・漢・プレイヤーの都市は事件で奪わない)`;
      return false;
    }
    // ゲームにいない人物:拠点の都市の国に登場させる(史実の人物の登場と同じ手順。亡くなっている年なら登場しない)
    if (!p) {
      const host = scenario.cityOwners[base.id];
      p = this.c.court.addHistoricPerson(d.person, host) ?? undefined;
      if (!p) { st.state = "blocked"; st.why = "史実の没年を過ぎている・記録がないため、登場させられない"; return false; }
    }
    if (p.role === "ruler") return false;
    this.tried[d.person] = day;
    const nid = this.c.foundState(p.id, base.id, fd.state, fd.title);
    if (!nid) { st.state = "blocked"; st.why = `${base.name}で建国できなかった`; return false; }
    // 史実の挙兵の規模まで、建国の地の守備兵を整える
    const cs = this.c.cityState(base);
    this.c.cityStates[base.id] = { ...cs, garrison: Math.max(cs.garrison, 12000) };
    st.state = "founded"; st.founded = nid; st.faction = nid; st.why = `「${fd.state}」を${base.name}で建てた(史実の建国の年 ${fd.after}年)`;
    this.c.listener.onUprising?.({ kind: "found", personId: p.id, oldName: scenario.factions.find((g) => g.id === scenario.factions.find((x) => x.id === nid)?.founded?.from)?.name ?? "", newName: fd.state, title: fd.title, factionId: nid, cityId: base.id, year });
    this.c.history?.log("state", `${p.name}が史実どおり${base.name}で「${fd.state}」を建てた(歴史の目標:${d.goal})`);
    return true;
  }

  /** 建国・独立:活動地域の拠点で自立する(Campaign.secede。拠点と兵4,000以上が要る)。成れば国号と称号を史実のものにする */
  private tryFound(d: AgentDef, pid: string, day: number): void {
    const p = personById(pid);
    if (!p || !d.found) return;
    const st = this.status[d.person];
    // 拠点:活動地域の、規模2以上の自国の都市の太守であること(Campaign.secede の拠点の条件)
    const post = this.c.postOf(p.id);
    const isBase = (id: string | undefined) => !!id && d.region.includes(id) && cityLevelOf(this.c.cities.find((k) => k.id === id)!) >= 2;
    if (!(post?.kind === "city" && isBase(post.id))) {
      // 史実上の活動地域への進出:地域の自国の都市(規模2以上・首都でない・君主の居所でない)の太守に移る
      const ruler = this.c.rulerOf(p.factionId);
      const city = d.region.map((id) => this.c.cities.find((k) => k.id === id)).find((k) => k && isBase(k.id) && scenario.cityOwners[k.id] === p.factionId && !this.c.isCapital?.(k.id) && ruler?.residence !== k.id);
      if (city && this.c.appoint(p.id, { kind: "city", id: city.id }) === null) { this.c.strategy.note(p.factionId, `${p.name}が、史実の活動地域の${city.name}に太守として赴く(${d.goal})`); st.why = `${city.name}の太守として、自立の機をうかがう`; }
      else st.why = `活動地域に、自国の拠点(規模2以上の都市)がない(${d.region.join("・")})`;
      return;
    }
    // 自立の機:主君の国がほかの国と戦っている・宮廷が揺れている(安定50未満)・本拠が主君の都から遠い(600km超)ときだけ(史実の自立は、主君の国の弱りに乗じた)
    const from = p.factionId;
    const capC = this.c.capitalCityOf(from);
    const baseC = this.c.cities.find((k) => k.id === post.id)!;
    const busy = scenario.factions.some((g) => g.id !== from && !g.fallen && this.c.atWar(from, g.id) && this.c.cities.some((k) => scenario.cityOwners[k.id] === g.id));
    const unstable = (this.c.court.stability[from] ?? 60) < 50;
    const far = !!capC && Math.hypot((capC.lon - baseC.lon) * 92, (capC.lat - baseC.lat) * 111) > 600;
    if (!busy && !unstable && !far) { st.why = `${baseC.name}の太守として、主君の国の弱りを待つ(自立の機をうかがう)`; return; }
    this.tried[d.person] = day;
    const before = scenario.factions.length;
    if (!this.c.secede(pid, "史実の目標に従って自立し")) { st.why = "自立の条件(拠点の兵4,000以上・君主のいない都市)がまだそろわない"; return; }
    const nf = scenario.factions.length > before ? scenario.factions[scenario.factions.length - 1] : undefined;
    if (!nf) return;
    nf.name = d.found.state;
    nf.title = d.found.title;
    this.c.court.ranks[nf.id] = /皇帝|天王/.test(d.found.title) ? "emperor" : /王/.test(d.found.title) ? "king" : "lord";
    st.state = "founded"; st.founded = nf.id; st.why = `「${nf.name}」を建てた`;
    // 呼応:活動地域の、同じ民の太守(忠誠70未満)が、都市とともに加わる(3人まで。寝返りの仕組み。事件で都市を奪うのではない)
    let joined = 0;
    for (const id of d.region) {
      if (joined >= 3) break;
      const k = this.c.cities.find((x) => x.id === id);
      if (!k || scenario.cityOwners[k.id] !== from) continue;
      const gid = this.c.cityStates[k.id]?.governorId ?? k.governorId;
      const gov = gid ? personById(gid) : undefined;
      if (!gov || gov.id === pid || gov.role === "ruler" || !p.people || gov.people !== p.people || (this.c.loyalty.loyalty[gov.id] ?? 100) >= 70) continue;
      if (this.c.defect(gov.id, nf.id, `${p.name}の自立に呼応して`)) joined++;
    }
    // 同盟:主君の国と戦っているほかの国と結ぶ(楚・漢は除く)
    for (const g of scenario.factions) {
      if (g.id === nf.id || g.id === from || g.fallen || this.han(g.id) || !this.c.atWar(from, g.id)) continue;
      this.c.diplo.act(nf.id, g.id, "alliance");
    }
    this.c.addNews(`${p.name}が史実の目標に従い、「${nf.name}」を建てました(${d.found.title})`);
    this.c.history?.log("state", `${p.name}が「${nf.name}」を建てた(歴史の目標:${d.goal})`);
  }

  // ===== 戦略AIへの手がかり =====
  /** その国の、歴史の目標の攻略目標の都市か */
  goalCity(f: string, cityId: string): boolean {
    return !!this.goals[f]?.cities.has(cityId);
  }
  /** 宣戦の相手の重み(史実の目標の相手。0〜0.3×補助の強さ) */
  targetBonus(f: string, g: string): number {
    const x = this.goals[f];
    if (!x) return 0;
    const name = scenario.factions.find((y) => y.id === g)?.name ?? "";
    return x.targets.some((re) => re.test(name)) ? 0.3 * x.assist.priority : 0;
  }
  /** 活動地域の都市への関心(遠くても攻める候補にする) */
  regionInterest(f: string, cityId: string): boolean {
    const x = this.goals[f];
    return !!x && x.assist.advance && x.cities.has(cityId);
  }
  /** 軍備の計画的な増強 */
  buildUp(f: string): boolean {
    return !!this.goals[f]?.assist.buildUp;
  }
  /** 捕虜の登用を持ちかける回数(1か月に) */
  recruitTries(f: string): number {
    return this.goals[f]?.assist.recruit ?? 1;
  }
  /** 歴史の目標を持つ人物のいる国(画面用) */
  activeOf(f: string): string[] {
    return this.goals[f]?.people ?? [];
  }

  serialize(): { status: Record<string, AgentStatus>; tried: Record<string, number> } {
    return JSON.parse(JSON.stringify({ status: this.status, tried: this.tried }));
  }
  restore(save: { status?: Record<string, AgentStatus>; tried?: Record<string, number> } | undefined): void {
    this.status = JSON.parse(JSON.stringify(save?.status ?? {}));
    this.tried = { ...(save?.tried ?? {}) };
    this.goals = {};
  }
}

/** 人物の名前(画面用) */
export function agentName(id: string): string {
  return persons.find((p) => p.id === id)?.name ?? id;
}
