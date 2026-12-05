import { useEffect, useRef } from 'react';
import type { Character, Player } from '../core/types';
import { drawPortrait, paletteOf, paletteOfPlayer, type Expression } from '../game/placeholderArt';
import { resolvePortrait } from '../systems/assets/resolve';

/** 立ち絵。本番画像があればそれを、無ければ人物データから描いた仮素材を表示 */
export function Portrait({ c, player, expr = 'smile', className }: { c?: Character; player?: Player; expr?: Expression; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const real = c ? resolvePortrait(c.id, c.wardrobe.current, expr) : null;
  useEffect(() => {
    if (real || !ref.current) return;
    const cv = ref.current;
    const ratio = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 300, h = cv.clientHeight || 420;
    cv.width = w * ratio; cv.height = h * ratio;
    const ctx = cv.getContext('2d')!;
    ctx.scale(ratio, ratio);
    drawPortrait(ctx, w, h, c ? paletteOf(c) : paletteOfPlayer(player!), expr, !c);
  });
  if (real) return <img className={`portrait ${className ?? ''}`} src={real} alt={c!.name} loading="lazy" />;
  return (
    <div className={`portrait placeholder ${className ?? ''}`}>
      <canvas ref={ref} />
      <span className="ph-badge">仮素材</span>
    </div>
  );
}
