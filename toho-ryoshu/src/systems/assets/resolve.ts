// 画像の解決: 人物ID・衣装ID・表情ID・ポーズIDからファイルを探し、無ければ順に代替へ（第27章）。
// 優先順: 端末で読み込んだ画像 → 同梱画像（public/assets）→ 仮素材。
// 実在する画像の一覧は scripts/check-assets.mjs が public/assets/manifest.json に書き出す。
import { EXPR_FALLBACK, EXPRESSIONS, type ExprId } from './expressions';
import { bgKey, charKey, defaultFace, userImageMeta, userImageUrl, type BgBand, type CollarFit, type FaceFit } from './userImages';

let available = new Set<string>();

export async function loadAssetManifest(base = import.meta.env.BASE_URL) {
  try {
    const res = await fetch(`${base}assets/manifest.json`, { cache: 'no-cache' });
    if (res.ok) available = new Set((await res.json()).files as string[]);
  } catch {
    /* オフラインでマニフェストが無い場合は仮素材のみ */
  }
}
export const setAvailableAssets = (files: string[]) => { available = new Set(files); };

export function portraitCandidates(charId: string, outfit = 'default', expr = 'normal', pose = 'front') {
  const c = [
    `chars/${charId}/portrait_${charId}_${outfit}_${expr}_${pose}.webp`,
    `chars/${charId}/portrait_${charId}_${outfit}_normal_${pose}.webp`,
    `chars/${charId}/portrait_${charId}_${outfit}_${expr}_front.webp`,
    `chars/${charId}/portrait_${charId}_default_${expr}_front.webp`,
    `chars/${charId}/portrait_${charId}_default_normal_front.webp`,
  ];
  return [...new Set(c)];
}

/** 実在する最初の候補。無ければ null（＝仮素材で描画） */
function bundledPortrait(charId: string, outfit?: string, expr?: string, pose?: string): string | null {
  // ChatGPT 等の出力（PNG/JPEG）をそのまま置いても使えるようにする
  for (const f of portraitCandidates(charId, outfit, expr, pose))
    for (const ext of ['.webp', '.png', '.jpg', '.jpeg']) {
      const name = f.replace(/\.webp$/, ext);
      if (available.has(name)) return `${import.meta.env.BASE_URL}assets/${name}`;
    }
  return null;
}
export const hasAnyRealArt = () => available.size > 0;

export interface ResolvedArt { src: string; expr: ExprId; user: boolean; collar?: CollarFit }

/** 表情に合う立ち絵を探す。その表情が無ければ近い表情へ、それも無ければ手持ちのいずれかの画像へ */
export function resolveArt(charId: string, outfit = 'default', expr: ExprId = 'normal'): ResolvedArt | null {
  const order = [expr, ...EXPR_FALLBACK[expr], ...EXPRESSIONS.map((e) => e.id)];
  const list = [...new Set(order)];
  for (const e of list) {
    const u = userImageUrl(charKey(charId, e));
    if (u) return { src: u, expr: e, user: true, collar: userImageMeta(charKey(charId, e))?.collar };
  }
  for (const e of list) {
    const b = bundledPortrait(charId, outfit, e);
    if (b) return { src: b, expr: e, user: false };
  }
  return null;
}
/** 顔写真に使う画像：その人物の読み込み画像のうち「通常」を優先。無ければ null（地図では顔を描かない） */
export function resolveFace(charId: string, expr: ExprId = 'normal'): { src: string; w: number; h: number; face: FaceFit; key: string } | null {
  for (const e of [...new Set([expr, 'normal' as ExprId, ...EXPR_FALLBACK[expr], ...EXPRESSIONS.map((x) => x.id)])]) {
    const key = charKey(charId, e);
    const u = userImageUrl(key), m = userImageMeta(key);
    if (u && m) return { src: u, w: m.w, h: m.h, face: m.face ?? defaultFace(m.w, m.h), key };
  }
  return null;
}
export const resolvePortrait = (charId: string, outfit?: string, expr?: string) => resolveArt(charId, outfit, (expr as ExprId) ?? 'normal')?.src ?? null;

/** 施設の背景。夜の画像が無ければ昼の画像を暗くして使う（暗さは画面側で付ける） */
export function resolveBackground(facility: string, band: BgBand): { src: string; dim: boolean } | null {
  for (const b of band === 'night' ? (['night', 'day'] as const) : (['day'] as const)) {
    const u = userImageUrl(bgKey(facility, b));
    const f = `bg/${facility}_${b}`;
    const bundled = ['.webp', '.png', '.jpg'].map((x) => f + x).find((n) => available.has(n));
    const src = u ?? (bundled ? `${import.meta.env.BASE_URL}assets/${bundled}` : null);
    if (src) return { src, dim: band === 'night' && b === 'day' };
  }
  return null;
}
