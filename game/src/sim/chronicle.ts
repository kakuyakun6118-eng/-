// Version 70:歴史年表と世界情勢(すべてのシナリオ)。
// 1. 歴史年表:国の建国・滅亡・皇帝の即位と崩御・改元・主な戦争・歴史の事件・都城の陥落・遷都・盛世・災害・政治改革・反乱・皇族の誕生・名将名臣の登場。
//    史実の事件(史実どおりに起きたもの)と、ゲームの中の出来事(仮想)を分けて記す。
// 2. 世界情勢:年ごとに、国(名・君主・都市の数・都)と都市の持ち主の「変わったところだけ」を記す(差分の記録でセーブを小さく保つ)。
//    任意の年の世界情勢は、開始の状態から差分を積み重ねて作り直す。
import { initialCityOwners, scenario } from "../data";
import type { Campaign } from "./Campaign";

export type ChronKind = "建国" | "滅亡" | "即位" | "崩御" | "改元" | "戦争" | "歴史の事件" | "都城の陥落" | "遷都" | "盛世" | "災害" | "政治改革" | "反乱" | "皇族の誕生" | "名将・名臣" | "宮廷政治" | "その他";
export const CHRON_KINDS: ChronKind[] = ["建国", "滅亡", "即位", "崩御", "改元", "戦争", "歴史の事件", "都城の陥落", "遷都", "盛世", "災害", "政治改革", "反乱", "皇族の誕生", "名将・名臣", "宮廷政治", "その他"];
export interface ChronEntry { y: number; date: string; kind: ChronKind; text: string; /** 史実どおりの事件か(false はゲームの中の出来事) */ historic: boolean; f?: string; eventId?: string }
/** 年ごとの世界情勢の差分:国 [id, 名, 君主, 都市の数, 都] と、持ち主が変わった都市 [都市, 持ち主] */
export interface WorldDiff { y: number; facs: [string, string, string, number, string][]; owners: [string, string][]; gone: string[] }

/** 王朝年表・歴史の記録の種類を、年表の種類にあてはめる */
export function chronKindOf(kind: string, text = ""): ChronKind {
  if (/滅亡|滅び|fall/.test(kind)) return "滅亡";
  if (/^state$|建国|独立|自立/.test(kind) || /を建て|建国|自立/.test(text)) return /反乱|軍閥/.test(text) ? "反乱" : "建国";
  if (/crown|皇位|即位/.test(kind)) return /崩|終わる/.test(text) ? "崩御" : "即位";
  if (/改元/.test(kind)) return "改元";
  if (/battle|戦争|会戦|遠征/.test(kind)) return "戦争";
  if (/主要都市|陥落/.test(kind)) return "都城の陥落";
  if (/遷都/.test(kind) || /遷都|都を移/.test(text)) return "遷都";
  if (/盛世/.test(kind)) return "盛世";
  if (/災害/.test(kind)) return "災害";
  if (/改革/.test(kind)) return "政治改革";
  if (/反乱|内乱|軍閥/.test(kind)) return "反乱";
  if (/皇族の誕生|誕生/.test(kind)) return "皇族の誕生";
  if (/人材|名臣|名将/.test(kind)) return "名将・名臣";
  if (/立太子|廃太子|外戚|摂政|派閥|汚職|功臣|退位|皇子/.test(kind)) return "宮廷政治";
  if (/history|choice|past/.test(kind)) return "歴史の事件";
  return "その他";
}

export class WorldChronicle {
  entries: ChronEntry[] = [];
  diffs: WorldDiff[] = [];
  /** 最後に記した世界情勢(差分を作るため。セーブには残さず、読み込みのときに差分から作り直す) */
  private lastFacs: Record<string, string> = {};
  private lastOwners: Record<string, string> = {};
  constructor(private readonly c: Campaign) {}

  add(kind: ChronKind, text: string, historic: boolean, f?: string, eventId?: string): void {
    const { year } = this.c.calendar();
    const last = this.entries[this.entries.length - 1];
    if (last && last.text === text && last.y === year) return;
    this.entries.push({ y: year, date: this.c.dateText(), kind, text, historic, f, eventId });
    // 長いプレイでも大きくしすぎない:5000件を超えたら、古い「その他」から減らす
    if (this.entries.length > 5000) {
      const i = this.entries.findIndex((e) => e.kind === "その他");
      this.entries.splice(i >= 0 ? i : 0, 1);
    }
  }

  /** 年に1度(1月):世界情勢の差分を記す */
  yearly(): void {
    const { year } = this.c.calendar();
    const facs: WorldDiff["facs"] = [];
    const live = scenario.factions.filter((g) => !g.fallen && !g.passive && this.c.cities.some((k) => scenario.cityOwners[k.id] === g.id));
    const now: Record<string, string> = {};
    for (const g of live) {
      const n = this.c.cities.filter((k) => k.kind !== "pass" && scenario.cityOwners[k.id] === g.id).length;
      const row: [string, string, string, number, string] = [g.id, g.name, this.c.rulerOf(g.id)?.name ?? "—", n, this.c.capitalCityOf(g.id)?.name ?? "—"];
      const key = row.join("|");
      now[g.id] = key;
      if (this.lastFacs[g.id] !== key) facs.push(row);
    }
    const gone = Object.keys(this.lastFacs).filter((id) => !now[id]);
    const owners: [string, string][] = [];
    for (const k of this.c.cities) {
      const o = scenario.cityOwners[k.id] ?? "";
      if ((this.lastOwners[k.id] ?? initialCityOwners[k.id] ?? "") !== o) owners.push([k.id, o]);
      this.lastOwners[k.id] = o;
    }
    this.lastFacs = now;
    if (facs.length || owners.length || gone.length) this.diffs.push({ y: year, facs, owners, gone });
  }

  /** 任意の年の世界情勢を、差分を積み重ねて作り直す:国の一覧と、都市の持ち主 */
  worldAt(year: number): { facs: { id: string; name: string; ruler: string; cities: number; capital: string }[]; owners: Record<string, string> } {
    const facs: Record<string, { id: string; name: string; ruler: string; cities: number; capital: string }> = {};
    const owners: Record<string, string> = { ...initialCityOwners };
    for (const d of this.diffs) {
      if (d.y > year) break;
      for (const [id, name, ruler, cities, capital] of d.facs) facs[id] = { id, name, ruler, cities, capital };
      for (const id of d.gone) delete facs[id];
      for (const [k, o] of d.owners) owners[k] = o;
    }
    return { facs: Object.values(facs).sort((a, b) => b.cities - a.cities), owners };
  }

  serialize(): { entries: ChronEntry[]; diffs: WorldDiff[] } {
    return JSON.parse(JSON.stringify({ entries: this.entries, diffs: this.diffs }));
  }
  restore(save: { entries?: ChronEntry[]; diffs?: WorldDiff[] } | undefined): void {
    this.entries = [...(save?.entries ?? [])];
    this.diffs = [...(save?.diffs ?? [])];
    // 最後の情勢を差分から作り直す(読み込みの次の年の差分が正しくなるように)
    this.lastFacs = {};
    this.lastOwners = { ...initialCityOwners };
    for (const d of this.diffs) {
      for (const row of d.facs) this.lastFacs[row[0]] = row.join("|");
      for (const id of d.gone) delete this.lastFacs[id];
      for (const [k, o] of d.owners) this.lastOwners[k] = o;
    }
  }
}
