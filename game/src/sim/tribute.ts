// 朝貢・称藩(Version 68。仮想シナリオ):攻められる前に、弱い国が自ら朝貢(自治を保ち、毎年貢ぎ物を納める)か、
// 称藩(臣下の国になる)を申し出て、攻める側がそれを受ければ属国にできる。
// 東アジア・中央アジアの国だけ(朝貢の地域)。将来ユーラシア全域に地図を広げても、インド・ペルシア・ヨーロッパなどには使わない。
import { scenario } from "../data";
import type { Campaign } from "./Campaign";
import { chance } from "./spoils";
import { factionTraitEffects } from "./virtualTraits";

/** 朝貢の地域:東アジア(中国・朝鮮半島・北方の草原・遼東・日本列島の範囲)と中央アジア(タリム盆地・天山・河西・オアシスの国々) */
export const TRIBUTE_ZONE = {
  label: "東アジア・中央アジア",
  /** 経度・緯度の範囲。南アジア(緯度28度より南で経度92度より西)は含めない */
  lonMin: 58, lonMax: 150, latMin: 15, latMax: 60,
};
export function inTributeZone(c: { lon: number; lat: number }): boolean {
  const z = TRIBUTE_ZONE;
  if (c.lon < z.lonMin || c.lon > z.lonMax || c.lat < z.latMin || c.lat > z.latMax) return false;
  if (c.lat < 28 && c.lon < 92) return false; // 南アジア
  if (c.lon < 62 && c.lat < 38) return false; // ペルシア方面
  return true;
}

export type TributeKind = "tribute" | "vassal";
export const TRIBUTE_LABEL: Record<TributeKind, string> = { tribute: "朝貢", vassal: "称藩" };

/**
 * 攻める前の申し出:attacker が target に宣戦しようとしたとき、target が自ら朝貢・称藩を申し出るか。
 * 申し出る条件:仮想シナリオ・target の都市がすべて朝貢の地域・国力が攻める側の45%未満・プレイヤーの国でない。
 * 国力の差が大きいほど申し出やすい。攻める側の外交の特性(四夷帰服など)でも申し出やすくなる
 */
export function submissionOffer(c: Campaign, attacker: string, target: string, power: (f: string) => number): TributeKind | null {
  if (!scenario.virtual || target === c.playerFactionId) return null;
  const tc = c.cities.filter((k) => scenario.cityOwners[k.id] === target);
  if (!tc.length || !tc.every(inTributeZone)) return null;
  if (c.diplo.overlord[target]) return null;
  // 劉氏の皇統(宣帝の血統)の君主の国は、朝貢・称藩を申し出ない(漢室再興を掲げる国のため)
  if (c.rulerOf(target)?.bloodline === "xuandi") return null;
  const ratio = power(target) / Math.max(1, power(attacker));
  if (ratio >= 0.45) return null;
  const vm = factionTraitEffects(attacker, Math.floor(c.day)).reduce((m, e) => m * ((e as { vassal?: number }).vassal ?? 1), 1);
  const p = Math.min(0.9, (0.3 + 0.6 * (1 - ratio / 0.45)) * Math.min(1.5, vm));
  if (chance(`${Math.floor(c.day)}|${target}|${attacker}|submit`) >= p) return null;
  return ratio > 0.18 ? "tribute" : "vassal";
}

/** 申し出を受けて属国にする(朝貢は自治を保ち、併合されない。称藩は、長く従えれば併合されることがある) */
export function acceptSubmission(c: Campaign, target: string, overlord: string, kind: TributeKind): void {
  c.setRelation(target, overlord, "vassal");
  c.diplo.overlord[target] = overlord;
  c.diplo.tributary[target] = { kind, since: Math.floor(c.day), overlord };
  c.diplo.counts.vassals++;
  const tn = scenario.factions.find((g) => g.id === target)?.name ?? target;
  const on = scenario.factions.find((g) => g.id === overlord)?.name ?? overlord;
  c.diplo.log(target, overlord, `${tn}が攻められる前に${TRIBUTE_LABEL[kind]}を申し出て、${on}の属国となる`);
  c.addNews(`${tn}が${on}に${TRIBUTE_LABEL[kind]}を申し出て、属国になりました`);
  c.court.chronicle?.(overlord, "外交", `${tn}が${TRIBUTE_LABEL[kind]}し、属国となる`, 2);
}

/** 年に1度:朝貢国の貢ぎ物(朝貢国の金の1割か、都市ごとに800の少ないほう) */
export function collectTribute(c: Campaign): void {
  for (const [v, t] of Object.entries(c.diplo.tributary)) {
    if (t.kind !== "tribute" || c.diplo.overlord[v] !== t.overlord) { if (c.diplo.overlord[v] !== t.overlord) delete c.diplo.tributary[v]; continue; }
    const vs = c.factionStates[v], os = c.factionStates[t.overlord];
    if (!vs || !os) continue;
    const n = c.cities.filter((k) => scenario.cityOwners[k.id] === v).length;
    const g = Math.max(0, Math.min(vs.gold * 0.1, n * 800));
    vs.gold -= g;
    os.gold += g;
  }
}
