// Version 87:文字の会話で、相手の人物になりきるための「人物の説明」を作る
import type { PalaceNpc, PalaceSystem } from "../sim/palace";
import { heroDef } from "../sim/harem";
import { ART_LABEL, GIFT_LABEL, HOPE_LABEL, TEMPER_LABEL } from "../sim/palaceText";
import { styleOf, type Persona } from "./chat";

function level(v: number): string {
  return v >= 80 ? "とても強い" : v >= 55 ? "強い" : v >= 30 ? "ふつう" : v >= 10 ? "弱い" : "ほとんど無い";
}

export function personaOf(P: PalaceSystem, n: PalaceNpc, word: (s: string) => string = (s) => s): Persona {
  const h = n.hero ? heroDef(n.hero) : undefined;
  const r = P.ruler();
  const bond = n.bond === "spouse" ? "妃(夫婦)" : n.bond === "lover" ? "恋人" : "主君と宮仕えの者";
  const about = [
    h ? h.bio : n.bio ?? "",
    `性格は${TEMPER_LABEL[n.temper]}。出身は${n.origin}。`,
    `好きなものは${n.artText ?? ART_LABEL[n.art]}、${n.likes.map((g) => GIFT_LABEL[g]).join("・")}。苦手なものは${n.dislikes.map((g) => GIFT_LABEL[g]).join("・") || "特に無い"}。`,
    `望みは「${HOPE_LABEL[n.hope]}」。`,
    n.concern ? `いま打ち明けたい悩み:${n.concern.text}` : "",
  ].filter(Boolean).join("");
  return {
    name: n.name,
    age: P.ageOf(n),
    title: word(n.title),
    about: word(about),
    bond: `${bond}。親しさ${level(n.intimacy)}、信頼${level(n.trust)}、恋心${level(n.romance)}、きょうの機嫌は${n.mood >= 60 ? "良い" : n.mood >= 35 ? "ふつう" : "悪い"}。`,
    sire: word("陛下"),
    ruler: r?.name ?? "皇帝",
    style: styleOf(n.temper, n.bond !== "none" ? 4 : n.intimacy >= 30 ? 2 : 0, word("陛下")),
  };
}
