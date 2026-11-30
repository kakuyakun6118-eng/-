// Version 70:柔然と西域諸国(仮想シナリオ「炎漢再興」だけ)。
// 柔然:402年に社崙が丘豆伐可汗を称するまでは、動かない部族(漠南の牙帳と東西の牧地)。可汗のもとで、
//   騎兵の多い軍団(民の名で騎兵5割)・草原の兵站(北緯38度より北では兵糧の消費6割)・季節(冬は攻めに出ない・秋は南へ出やすい)、
//   北の中国王朝(北魏など)との争い・その敵との同盟・西域の小国への臣従の要求を行う。
// 西域諸国:中国の王朝と違い、領土を広げず、交易と親善を重んじ、強い国には臣従・朝貢で身を守る。
import { scenario } from "../data";
import type { Campaign } from "./Campaign";
import { distanceKm } from "./pathfinding";
import { chance } from "./spoils";

export const ROURAN = "rouran";
/** 柔然の歴代の可汗(即位の年。『魏書』蠕蠕伝・『北史』蠕蠕伝) */
export const ROURAN_KHANS: { id: string; from: number; title: string }[] = [
  { id: "rouran_shelun", from: 402, title: "丘豆伐可汗" }, { id: "rouran_hulu", from: 410, title: "藹苦蓋可汗" }, { id: "rouran_datan", from: 414, title: "牟汗紇升蓋可汗" },
  { id: "rouran_wuti", from: 429, title: "敕連可汗" }, { id: "rouran_tuhezhen", from: 444, title: "処羅可汗" }, { id: "rouran_yucheng", from: 464, title: "受羅部真可汗" },
  { id: "rouran_doulun", from: 485, title: "伏古敦可汗" }, { id: "rouran_nagai", from: 492, title: "候其伏代庫者可汗" }, { id: "rouran_futu", from: 506, title: "他汗可汗" },
  { id: "rouran_chounu", from: 508, title: "豆羅伏跋豆伐可汗" }, { id: "rouran_anagui", from: 520, title: "勅連頭兵豆伐可汗" },
];

/** 遊牧の国(柔然):草原の兵站・季節の補正を受ける */
export function isNomad(f: string | undefined): boolean {
  if (!f || !scenario.virtual) return false;
  return /柔然/.test(scenario.factions.find((x) => x.id === f)?.people ?? "");
}
/** 西域の小国(すべての都市が東経96度より西で、楚・漢ではない) */
export function isWesternKingdom(c: Campaign, f: string): boolean {
  if (!scenario.virtual || isNomad(f)) return false;
  const mine = c.cities.filter((k) => scenario.cityOwners[k.id] === f);
  return mine.length > 0 && mine.length <= 6 && mine.every((k) => k.lon < 96) && !c.history?.hanFaction(f);
}
/** 冬(12〜2月):遊牧の国は攻めに出ない(草原の冬営) */
export function nomadWinter(c: Campaign): boolean {
  const m = c.calendar().month;
  return m === 12 || m <= 2;
}
/** 秋(8〜10月):遊牧の国が南へ出やすい(馬が肥える季節) */
export function nomadAutumn(c: Campaign): boolean {
  const m = c.calendar().month;
  return m >= 8 && m <= 10;
}

export class Nomads {
  /** 柔然が国になった日 */
  risenDay: number | null = null;
  constructor(private readonly c: Campaign) {}

  monthly(): void {
    if (!scenario.virtual) return;
    const f = scenario.factions.find((x) => x.id === ROURAN);
    if (!f || f.fallen) return;
    const { year, month } = this.c.calendar();
    const camps = this.c.cities.filter((k) => scenario.cityOwners[k.id] === ROURAN);
    // 402年:社崙が丘豆伐可汗を称し、柔然が国になる(牧地が残っているときだけ。滅んだ・奪われた柔然を生き返らせない)
    if (f.passive && year >= 402 && camps.length > 0) {
      f.passive = false;
      f.title = "可汗";
      this.c.court.ranks[ROURAN] = "king";
      this.risenDay = Math.floor(this.c.day);
      const khan = ROURAN_KHANS.filter((k) => k.from <= year).map((k) => this.c.court.addHistoricPerson(k.id, ROURAN, k.title)).filter(Boolean).pop();
      if (khan) { this.c.historicSuccession(ROURAN, khan.id); f.ruler = khan.name; }
      this.c.addNews(`漠南で、柔然の${khan?.name ?? "首長"}が可汗を称しました(柔然の興り)`);
      this.c.history?.log("state", `柔然の${khan?.name ?? "首長"}が可汗を称した(${year}年)`);
    }
    if (f.passive || month !== 3) return;
    // 年に1度(3月):北の中国王朝(柔然の牧地にいちばん近い大国)の敵と結び、西域の小国に臣従を求める
    const day = Math.floor(this.c.day);
    const rival = scenario.factions.filter((g) => g.id !== ROURAN && !g.fallen && !g.passive && this.c.cities.some((k) => scenario.cityOwners[k.id] === g.id && k.lat >= 36 && k.lon >= 100))
      .map((g) => ({ g, d: Math.min(...this.c.cities.filter((k) => scenario.cityOwners[k.id] === g.id).map((k) => Math.min(...camps.map((m) => distanceKm(m, k))))) }))
      .sort((a, b) => a.d - b.d)[0]?.g;
    if (rival && rival.id !== this.c.playerFactionId) {
      for (const g of scenario.factions) {
        if (g.id === ROURAN || g.id === rival.id || g.fallen || g.passive || !this.c.atWar(rival.id, g.id) || this.c.relationOf(ROURAN, g.id) === "alliance" || g.id === this.c.playerFactionId) continue;
        if (chance(`${day}|rouran|${g.id}|ally`) < 0.4) { const r = this.c.diplo.act(ROURAN, g.id, "alliance"); this.c.strategy.note(ROURAN, `${rival.name}と戦う${g.name}に同盟を申し入れる(${r.ok ? "結んだ" : "断られた"})`); }
      }
    }
    const pw = this.c.strategy.strengthOf(ROURAN);
    for (const g of scenario.factions) {
      if (g.fallen || g.passive || g.id === this.c.playerFactionId || !isWesternKingdom(this.c, g.id) || this.c.diplo.overlord[g.id]) continue;
      const near = this.c.cities.some((k) => scenario.cityOwners[k.id] === g.id && camps.some((m) => distanceKm(m, k) < 900));
      if (!near || pw < this.c.strategy.strengthOf(g.id) * 3 || chance(`${day}|rouran|${g.id}|vassal`) > 0.3) continue;
      const r = this.c.diplo.act(ROURAN, g.id, "vassal");
      this.c.strategy.note(ROURAN, `西域の${g.name}に臣従を求める(${r.ok ? "臣従した" : "断られた"})`);
    }
  }

  serialize(): { risenDay: number | null; passive?: boolean } {
    return { risenDay: this.risenDay, passive: scenario.factions.find((x) => x.id === ROURAN)?.passive };
  }
  restore(save: { risenDay?: number | null; passive?: boolean } | undefined): void {
    this.risenDay = save?.risenDay ?? null;
    const f = scenario.factions.find((x) => x.id === ROURAN);
    // 前の版のセーブ(柔然のない版)では、柔然は「動かない部族」のまま始まり、402年を過ぎていれば次の月に国になる
    if (f && save && save.passive !== undefined) f.passive = save.passive;
  }
}
