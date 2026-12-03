// データの入口。地域やシナリオを増やすときは、ここに登録する。
import type {
  Army, City, CityLayout, Crossing, TerrainKind, TerrainRule, CityLevelRule, Faction, LonLatPair, Officer, Pass, Person, RegionData, RegionInfo, River, Scenario, ScenarioEntry, ScenarioFile, UnitType,
} from "./types";

import ncRegion from "./regions/north-china/region.json";
import ncTerrainUrl from "./regions/north-china/terrain.png";
import ncRivers from "./regions/north-china/rivers.json";
import ncCities from "./regions/north-china/cities.json";
import ncCrossings from "./regions/north-china/crossings.json";
import ncRoads from "./regions/north-china/roads.json";
import ncPasses from "./regions/north-china/passes.json";
import terrainCostRules from "./rules/terrainCosts.json";
import portraitManifest from "./portraits.manifest.json";
import inlinePortraits from "./portraitsInline";
import catalog from "./scenarios/catalog.json";
import extraPersons from "./scenarios/persons.extra.json";
import virtualPersons from "./scenarios/persons.virtual.json";
import s300 from "./scenarios/s300.json";
import s304 from "./scenarios/s304.json";
import s311 from "./scenarios/s311.json";
import s317 from "./scenarios/s317.json";
import s319 from "./scenarios/s319.json";
import s329 from "./scenarios/s329.json";
import s357 from "./scenarios/s357.json";
import s383 from "./scenarios/s383.json";
import s409 from "./scenarios/s409.json";
import s416 from "./scenarios/s416.json";
import s304v from "./scenarios/s304v.json";
import s311v from "./scenarios/s311v.json";
import s317Armies from "./scenarios/s317.armies.json";
import s317Persons from "./scenarios/s317.persons.json";
import unitTypeList from "./rules/unitTypes.json";
import creditList from "./credits.json";
import cityLevelRules from "./rules/cityLevels.json";

const northChina: RegionData = {
  info: ncRegion as RegionInfo,
  terrainUrl: ncTerrainUrl,
  rivers: ncRivers as unknown as River[],
  cities: ncCities as unknown as City[],
  crossings: ncCrossings as Crossing[],
  roads: ncRoads.links,
};

/** 関所・要衝の一覧(都市とは別のデータ) */
export const passes = ncPasses.passes as unknown as Pass[];
/** 関所に属さない塞ぐ線(川岸など) */
export const extraBarriers = ncPasses.extraBarriers as unknown as LonLatPair[][];

/**
 * 関所を、都市と同じ形の「拠点」に直す。
 * 地図の表示・攻城戦・占領・セーブを、都市と同じ仕組みで扱えるようにするため。
 */
function passAsStronghold(p: Pass): City {
  return {
    id: p.id, name: p.name, reading: p.reading, lon: p.lon, lat: p.lat, rank: "town",
    description: `${p.connects}を押さえる関所。${p.note}`,
    kind: "pass", pass: p, level: 1, defense: p.defense, garrison: p.garrison, governorId: p.governorId,
    // 小さな関城:南北に門、四隅に角楼、中に兵舎と望楼
    layout: {
      size: [0.72, 0.5], wallHeight: 0.13, wallThickness: 0.1, gates: { n: 1, s: 1, e: 0, w: 0 }, gateStoreys: 2,
      cornerTowers: true, wallTowers: 1, density: 0.3, wardSize: 0.3, landmarks: 0, markets: 0, offices: 0, centerpiece: "tower", barracks: 4,
    },
  };
}
northChina.cities.push(...passes.map(passAsStronghold));

/** 読み込む地域の一覧。将来は central-asia, europe などをここに足す */
export const regions: RegionData[] = [northChina];

/** 現在のシナリオ */
/** シナリオの目録(選択画面に出す8本) */
export const scenarioCatalog = catalog.scenarios as ScenarioEntry[];

/** 収録済みのシナリオ。新しいシナリオを足すときは、ここに登録して、目録の status を ready にする */
const scenarioFiles: Record<string, ScenarioFile> = {
  s300: s300 as unknown as ScenarioFile,
  s304: s304 as unknown as ScenarioFile,
  s311: s311 as unknown as ScenarioFile,
  s317: { ...(s317 as unknown as ScenarioFile), armies: s317Armies as Army[] },
  s319: s319 as unknown as ScenarioFile,
  s329: s329 as unknown as ScenarioFile,
  s357: s357 as unknown as ScenarioFile,
  s383: s383 as unknown as ScenarioFile,
  s409: s409 as unknown as ScenarioFile,
  s416: s416 as unknown as ScenarioFile,
  s304v: s304v as unknown as ScenarioFile,
  s311v: s311v as unknown as ScenarioFile,
};
/** 人物の台帳:317年の人物と、ほかの年代だけに出る人物 */
const personLedger = new Map<string, Person>();
// 仮想シナリオの架空の人物(persons.virtual.json)も台帳に入れる。名簿に書いたシナリオにだけ出る
for (const p of [...(s317Persons.persons as Person[]), ...(extraPersons.persons as unknown as Person[]), ...(virtualPersons.persons as unknown as Person[])]) personLedger.set(p.id, p);

/** いま選ばれているシナリオのID。ページのアドレスの「#s=s311」から読む(無ければ317年) */
function chosenScenarioId(): string {
  const m = typeof location === "undefined" ? null : /[#&]s=(s\d+v?)/.exec(location.hash);
  const id = m ? m[1] : "s317";
  const entry = scenarioCatalog.find((e) => e.id === id);
  return entry && entry.status === "ready" && scenarioFiles[id] ? id : "s317";
}

/** シナリオのファイルから、ゲームが使う形(シナリオ・人物・軍団)を作る */
function buildScenario(file: ScenarioFile): { scenario: Scenario; persons: Person[]; armies: Army[] } {
  // このシナリオだけの都市(仮想シナリオの新野など)を、地図の都市に加える
  for (const c of file.extraCities ?? []) if (!northChina.cities.some((x) => x.id === c.id)) northChina.cities.push({ ...c });
  const cityOwners: Record<string, string> = {};
  if (file.defaultOwner) for (const c of northChina.cities) cityOwners[c.id] = file.defaultOwner;
  Object.assign(cityOwners, file.cityOwners);
  // 関所の所属:書かれていなければ、その関所が結ぶ1つ目の都市と同じ勢力
  const passOwners: Record<string, string> = {};
  for (const p of passes) passOwners[p.id] = file.passOwners?.[p.id] ?? cityOwners[p.between[0]];
  const list: Person[] = file.roster
    ? Object.entries(file.roster).flatMap(([id, r]) => {
        const base = personLedger.get(id);
        return base ? [{ ...base, factionId: r.factionId, role: r.role ?? base.role, title: r.title ?? base.title, note: r.note ?? base.note, residence: r.cityId }] : [];
      })
    : [
        ...(s317Persons.persons as Person[]).map((p) => ({ ...p })),
        ...Object.entries(file.womenRoster ?? {}).flatMap(([id, r]) => {
          const base = personLedger.get(id);
          return base ? [{ ...base, factionId: r.factionId, title: r.title ?? base.title, note: r.note ?? base.note, residence: r.cityId }] : [];
        }),
      ];
  const { roster: _roster, womenRoster: _women, armies: fileArmies, defaultOwner: _default, ...rest } = file;
  return { scenario: { ...rest, cityOwners, passOwners }, persons: list, armies: fileArmies ?? [] };
}

const built = buildScenario(scenarioFiles[chosenScenarioId()]);
export const scenario: Scenario = built.scenario;
// 年代によって違う都市名に直す
for (const c of northChina.cities) {
  const alt = scenario.cityNames?.[c.id];
  if (alt) Object.assign(c, alt);
  // 年代によって違う格・守り・守備兵(書いた項目だけ)
  const ov = scenario.cityOverrides?.[c.id];
  if (ov) {
    if (ov.level !== undefined) c.level = ov.level;
    if (ov.defense !== undefined) c.defense = ov.defense;
    if (ov.garrison !== undefined) c.garrison = ov.garrison;
  }
}

/** 能力値の上限(仮想シナリオだけ120。史実のシナリオは100) */
export function statCap(): number {
  return scenario.statCap ?? 100;
}

/** 別のシナリオに切り替える(ページを読み込み直して、その年代で始める) */
export function switchScenario(id: string): void {
  location.hash = `s=${id}`;
  location.reload();
}
// 開始時の太守・守将を、都市と関所に書き込む
// (都市データに書かれた太守は317年のもの。ほかの年代では使わない)
for (const c of northChina.cities) c.governorId = scenario.governors?.[c.id] ?? (scenario.id === "s317" ? c.governorId : undefined);

// 肖像画像:public/portraits/<人物ID>.webp(png・jpg も可)。年齢で絵を変えるときは <人物ID>@<年>.webp を足す。
// 置いてある画像の一覧(portraits.manifest.json)は、tools/portraits.cjs が作る。無い人物は、画面側で仮のシルエットを出す
const portraitFiles = new Map<string, { year: number; file: string }[]>();
// 画像は、ページの中に埋め込む(公開するページは1つのファイルなので、別のファイルとしては読めない)
// (公開用の版では、ページを軽くするため埋め込まず、ページと同じ場所の portraits/ から読む。vite.config.ts を参照)
const portraitData = inlinePortraits;
const portraitUrl = new Map<string, string>();
for (const [path, url] of Object.entries(portraitData)) portraitUrl.set(path.slice(path.lastIndexOf("/") + 1), url);
/**
 * 公開用の版(Version 73):埋め込んでいない肖像を、1つのまとめファイル portraits/pack.json(ファイル名 → data URL)から読む。
 * 公開ページに置けるファイルの数に上限(1版あたり511)があり、肖像を1枚ずつ置くと、新しい絵を置く場所が無くなるため。
 * 全部の肖像がもう埋め込まれている版(ふだんの版)では、何もしない。読めなかったときは、これまでどおり portraits/<ファイル名> を使う。
 */
export async function loadPortraitPack(): Promise<void> {
  const missing = (portraitManifest.files as string[]).some((f) => !portraitUrl.has(f));
  if (!missing) return;
  try {
    const r = await fetch("portraits/pack.json");
    if (!r.ok) return;
    const pack = (await r.json()) as Record<string, string>;
    for (const [f, url] of Object.entries(pack)) if (!portraitUrl.has(f)) portraitUrl.set(f, url);
  } catch {
    /* まとめファイルが無い・読めない:1枚ずつのファイルを使う */
  }
}
/** 肖像の差分(Version 68):<人物ID>--<年代>-<姿>.webp。年代は youth(18〜34歳)・prime(35〜59歳)・old(60歳〜)、姿は king(即位の前)・emperor(即位のあと・宮廷)・battle(軍団の指揮) */
const portraitVariants = new Map<string, Map<string, string>>();
for (const file of portraitManifest.files as string[]) {
  // Version 69:年代だけの差分 <人物ID>--<年代>.webp(child 0〜17歳・youth・prime・old。皇族の成長の絵)
  const v = /^([a-z0-9_]+)--([a-z]+-[a-z]+|child|youth|prime|old)\.[a-z]+$/i.exec(file);
  if (v) { const mm = portraitVariants.get(v[1]) ?? new Map<string, string>(); mm.set(v[2], file); portraitVariants.set(v[1], mm); continue; }
  const m = /^([a-z0-9_]+)(?:@(\d+))?\.[a-z]+$/i.exec(file);
  if (!m) continue;
  const list = portraitFiles.get(m[1]) ?? [];
  list.push({ year: m[2] ? Number(m[2]) : -Infinity, file });
  portraitFiles.set(m[1], list);
}
/**
 * Version 71:肖像の年代の差分(<人物ID>@<年>)を選ぶ年。ゲームの進んだ年(シナリオの開始年より前にはしない)。
 * 皇帝に即位した人物は、即位のあとの年代の絵(いちばん新しい年の絵。例:拓跋珪@409 は道武帝の姿)を使う。main.ts が設定する
 */
let portraitYear: ((personId: string) => number) | null = null;
export function setPortraitYear(fn: ((personId: string) => number) | null): void { portraitYear = fn; }
/** その人物の肖像の場所。選ぶ年(既定はシナリオの開始年)以前で、いちばん新しい年の絵を選ぶ(無ければ undefined) */
export function portraitOf(personId: string): string | undefined {
  const list = portraitFiles.get(personId);
  if (!list) return ageOnlyVariant(personId, "prime");
  const y = portraitYear ? portraitYear(personId) : scenario.year;
  const best = list.filter((x) => x.year <= y).sort((a, b) => b.year - a.year)[0];
  return best ? portraitUrl.get(best.file) ?? `portraits/${best.file}` : undefined;
}

export type PortraitAge = "child" | "youth" | "prime" | "old";
/** 年代だけの差分(Version 69):望む年代 → 近い年代の順。同じ人物の絵だけを使う */
const AGE_NEAR: Record<PortraitAge, PortraitAge[]> = { child: ["child", "youth", "prime", "old"], youth: ["youth", "prime", "child", "old"], prime: ["prime", "youth", "old", "child"], old: ["old", "prime", "youth", "child"] };
function ageOnlyVariant(personId: string, age: PortraitAge): string | undefined {
  const mm = portraitVariants.get(personId);
  if (!mm) return undefined;
  for (const a of AGE_NEAR[age]) { const f = mm.get(a); if (f) return portraitUrl.get(f) ?? `portraits/${f}`; }
  return undefined;
}
export type PortraitDress = "king" | "emperor" | "battle";
/** 画面の使い方(Version 69):court=宮廷の姿(即位の前は楚王、即位のあとは皇帝)・battle=戦場の姿 */
export type PortraitScene = PortraitDress | "court";
/** 差分の一覧(肖像の台帳と画面の点検用) */
export function portraitVariantList(personId: string): string[] {
  return [...(portraitVariants.get(personId)?.keys() ?? [])];
}
/**
 * 差分のある人物の肖像:望む年代と姿の絵。無ければ、同じ人物のいちばん近い差分(同じ姿で近い年代 → 同じ年代の別の姿 → ほかの差分)、
 * それも無ければ基本の絵。別の人物の絵は使わない
 */
export function portraitVariantOf(personId: string, age: PortraitAge, dress: PortraitDress): string | undefined {
  const mm = portraitVariants.get(personId);
  if (!mm || !mm.size) return portraitOf(personId);
  const url = (k: string): string | undefined => { const f = mm.get(k); return f ? portraitUrl.get(f) ?? `portraits/${f}` : undefined; };
  // 年代だけの差分の人物(皇族の成長の絵):その年代の絵 → 基本の絵 → 近い年代の絵
  if ([...mm.keys()].every((k) => !k.includes("-"))) return url(age) ?? (portraitFiles.has(personId) ? portraitOf(personId) : ageOnlyVariant(personId, age));
  // 姿の差分は青年から(幼年は青年の絵で)
  if (age === "child") age = "youth";
  const ages: PortraitAge[] = age === "youth" ? ["youth", "prime", "old"] : age === "prime" ? ["prime", "youth", "old"] : ["old", "prime", "youth"];
  // Version 69:即位の前(楚王の姿)は、皇帝の冕冠の絵を決して使わない(楚王 → 戦場の姿 → 基本の絵)。
  // 皇帝の姿は、皇帝 → 同じ年代の戦場 → 同じ年代の楚王 → 基本の絵。戦場の姿は、戦場 → 同じ年代の宮廷の姿 → 基本の絵
  const order: PortraitDress[] = dress === "battle" ? ["battle", "emperor", "king"] : dress === "emperor" ? ["emperor", "battle", "king"] : ["king", "battle"];
  for (const a of ages) { const u = url(`${a}-${order[0]}`); if (u) return u; }
  for (const d of order.slice(1)) { const u = url(`${age}-${d}`); if (u) return u; }
  const base = portraitOf(personId);
  if (base) return base;
  for (const d of order) for (const a of ages) { const u = url(`${a}-${d}`); if (u) return u; }
  return undefined;
}

// 関所の所属も、都市と同じ表で引けるようにする
Object.assign(scenario.cityOwners, scenario.passOwners ?? {});

/** 都市IDから所属勢力を調べる */
export function factionOfCity(cityId: string): Faction | undefined {
  const factionId = scenario.cityOwners[cityId];
  return scenario.factions.find((f) => f.id === factionId);
}

/** データや素材の出典。ゲーム内の「出典」画面に表示する */
export const credits: { title: string; source: string; text: string }[] = creditList;

/** 都市の規模(1〜4)ごとの決まり */
export const cityLevels = cityLevelRules as unknown as Record<string, CityLevelRule>;

/** 都市の規模(1〜4)。データに書かれていなければ、都市の格から決める */
export function cityLevelOf(city: City): 1 | 2 | 3 | 4 {
  if (city.level) return city.level;
  return city.rank === "capital" ? 3 : city.rank === "major" ? 2 : 1;
}

/** 規模ごとの標準の形に、その都市だけの個性を重ねて、設計図を作る */
export function resolveCityLayout(city: City): CityLayout {
  return { ...cityLevels[String(cityLevelOf(city))].layout, ...city.layout };
}

/** 兵種の一覧 */
export const unitTypes = unitTypeList as UnitType[];

/** 現在のシナリオの武将と軍団 */
/** 人物(君主・武将・軍師)の一覧 */
export const persons: Person[] = built.persons;
export const officers = persons;

/** 台帳(全年代)の人物。史実の子女が生まれるときに使う */
export function ledgerPerson(id: string): Person | undefined {
  const p = personLedger.get(id);
  return p ? { ...p } : undefined;
}

export function personById(id: string | undefined): Person | undefined {
  return id ? persons.find((o) => o.id === id) : undefined;
}

/** シナリオ開始時の、都市の所属(読み込んだセーブに無い都市を補うのに使う) */
export const initialCityOwners: Record<string, string> = { ...scenario.cityOwners };
export const armies: Army[] = built.armies;

export function factionById(id: string): Faction | undefined {
  return scenario.factions.find((f) => f.id === id);
}

export function officerById(id: string): Officer | undefined {
  return personById(id);
}

/** 軍団の総兵力 */
export function totalTroops(army: Army): number {
  return army.troops.infantry + army.troops.cavalry + army.troops.archer;
}

/** 地形ごとの名前と通りにくさ */
export const terrainRules = terrainCostRules as Record<TerrainKind, TerrainRule>;
