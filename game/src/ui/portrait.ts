// 肖像の表示。人物の詳細・一覧・任命の画面・君主の一覧で、同じ処理を使う。
// 画像(public/portraits/<人物ID>.webp)があればそれを、無ければ勢力の色を背景にした仮のシルエットを出す。
import { factionById, personById, portraitOf, portraitVariantOf, scenario, type PortraitAge, type PortraitDress, type PortraitScene } from "../data";

/**
 * 肖像の差分を選ぶための情報(Version 68):年齢と、即位の前後・軍団の指揮。ゲームが登録する。
 * 登録が無い・差分の無い人物は、これまでどおりの絵
 */
let variantContext: (p: Person) => { age: PortraitAge; dress: PortraitDress; court?: "king" | "emperor" } | null = () => null;
export function setPortraitContext(fn: typeof variantContext): void { variantContext = fn; }
import type { Person } from "../data/types";

/** 仮のシルエット(冠をかぶった胸像の影) */
function silhouette(color: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#1a1411"/><rect width="96" height="96" fill="${color}" opacity="0.28"/>` +
    `<path d="M48 16c-9 0-15 7-15 17 0 7 3 13 8 16l-2 6c-12 3-21 9-25 20v21h68V75c-4-11-13-17-25-20l-2-6c5-3 8-9 8-16 0-10-6-17-15-17z" fill="#0b0807" opacity="0.88"/>` +
    `<path d="M40 14h16l3 6H37z" fill="#0b0807" opacity="0.88"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** 肖像の絵の場所と、本物の画像かどうか */
export function portraitFor(person: Person | undefined, scene?: PortraitScene): { src: string; real: boolean } {
  const ctx = person ? variantContext(person) : null;
  // 画面の使い方(Version 69):宮廷の画面・皇帝生活は宮廷の姿(即位の前は楚王)、軍団・会戦の画面は戦場の姿
  const dress: PortraitDress | undefined = ctx ? (scene === "court" ? ctx.court ?? (ctx.dress === "battle" ? "king" : ctx.dress) : scene === "emperor" && ctx.court === "king" ? "king" : scene ?? ctx.dress) : undefined;
  const url = person ? (ctx ? portraitVariantOf(person.id, ctx.age, dress!) : portraitOf(person.id)) : undefined;
  if (url) return { src: url, real: true };
  // Version 72:架空の武将は、決めた史実の人物の絵を使い回す
  const alias = person?.portraitAlias ? portraitOf(person.portraitAlias) : undefined;
  if (alias) return { src: alias, real: true };
  return { src: silhouette((person && factionById(person.factionId)?.color) || "#777777"), real: false };
}

/** 画像の要素に肖像を入れる。読み込みに失敗したら、仮のシルエットに戻す */
export function fillPortrait(img: HTMLImageElement, person: Person | undefined, scene?: PortraitScene): boolean {
  const p = portraitFor(person, scene);
  img.onerror = () => {
    img.onerror = null;
    img.src = portraitFor(undefined).src;
  };
  img.src = p.src;
  img.dataset.real = String(p.real);
  return p.real;
}

/** 勢力の君主(いまのシナリオの名簿で、君主の役の人物) */
export function rulerOf(factionId: string): Person | undefined {
  const f = scenario.factions.find((x) => x.id === factionId);
  if (!f) return undefined;
  return personById(scenario.governors ? Object.values(scenario.governors).find((id) => personById(id)?.factionId === factionId && personById(id)?.role === "ruler") : undefined);
}
