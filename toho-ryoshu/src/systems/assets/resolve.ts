// 画像の解決: 人物ID・衣装ID・表情ID・ポーズIDからファイルを探し、無ければ順に代替へ（第27章）。
// 実在する画像の一覧は scripts/check-assets.mjs が public/assets/manifest.json に書き出す。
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
export function resolvePortrait(charId: string, outfit?: string, expr?: string, pose?: string): string | null {
  // ChatGPT 等の出力（PNG/JPEG）をそのまま置いても使えるようにする
  for (const f of portraitCandidates(charId, outfit, expr, pose))
    for (const ext of ['.webp', '.png', '.jpg', '.jpeg']) {
      const name = f.replace(/\.webp$/, ext);
      if (available.has(name)) return `${import.meta.env.BASE_URL}assets/${name}`;
    }
  return null;
}
export const hasAnyRealArt = () => available.size > 0;
