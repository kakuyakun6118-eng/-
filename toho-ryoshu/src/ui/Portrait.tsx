import { useEffect, useRef, useState } from 'react';
import type { Character, Player } from '../core/types';
import { drawPortrait, paletteOf, paletteOfPlayer } from '../game/placeholderArt';
import { expressionFor, placeholderExpr, type ExprId } from '../systems/assets/expressions';
import { resolveArt, resolveFace } from '../systems/assets/resolve';
import { DEFAULT_COLLAR, useUserImages, type CollarFit } from '../systems/assets/userImages';

const COLLAR_COLOR: Record<string, [string, string]> = { 革製: ['#5a3220', '#c9a227'], 銀製: ['#c8ccd4', '#6b7a8c'], 金細工: ['#d4af37', '#8a5a10'] };

/** 首輪の重ね描き。奴隷身分の女性の立ち絵には、画像そのものに首輪が無くても首元に描き足す */
export function CollarOverlay({ material, fit }: { material: string; fit: CollarFit }) {
  if (fit.w <= 0) return null; // 画像に首輪が描かれている場合は重ねない
  const [band, gem] = COLLAR_COLOR[material] ?? COLLAR_COLOR['革製'];
  return (
    <svg className="collar-ov" viewBox="0 0 100 24" preserveAspectRatio="none" aria-label={`${material}の首輪`}
      style={{ left: `${(fit.x - fit.w / 2) * 100}%`, top: `${fit.y * 100}%`, width: `${fit.w * 100}%`, transform: `translateY(-50%) rotate(${fit.rot}deg)` }}>
      <path d="M2 6 Q50 20 98 6 L98 13 Q50 27 2 13 Z" fill={band} stroke="rgba(0,0,0,.45)" strokeWidth="1" />
      <path d="M2 8 Q50 22 98 8" fill="none" stroke={gem} strokeWidth="0.8" opacity=".8" />
      <circle cx="50" cy="19" r="4" fill={gem} stroke="rgba(0,0,0,.5)" strokeWidth=".6" />
    </svg>
  );
}

/**
 * 立ち絵。expr を省くと、その人物の感情から自動で表情を選ぶ。
 * 端末で読み込んだ画像 → 同梱画像 → 人物データから描いた仮素材 の順で表示する。
 */
export function Portrait({ c, player, expr, className }: { c?: Character; player?: Player; expr?: ExprId; className?: string }) {
  useUserImages();
  const ref = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(0.75);
  const want: ExprId = expr ?? (c ? expressionFor(c) : 'smile');
  const art = c ? resolveArt(c.id, c.wardrobe.current, want) : null;
  useEffect(() => {
    if (art || !ref.current) return;
    const cv = ref.current;
    const ratio = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 300, h = cv.clientHeight || 420;
    cv.width = w * ratio; cv.height = h * ratio;
    const ctx = cv.getContext('2d')!;
    ctx.scale(ratio, ratio);
    drawPortrait(ctx, w, h, c ? paletteOf(c) : paletteOfPlayer(player!), placeholderExpr(want), !c);
  });
  // 一覧の小さな枠では、読み込んだ画像から顔と肩のあたりを切り出して見せる
  const face = c && art?.user && className?.split(' ').includes('thumb') ? resolveFace(c.id, art.expr) : null;
  if (face) {
    const W = 64, k = W / (face.face.s * 1.7 * face.w);
    return (
      <div className={`portrait real face-thumb ${className ?? ''}`} data-expr={art!.expr} role="img" aria-label={c!.name}
        style={{ backgroundImage: `url("${face.src}")`, backgroundSize: `${face.w * k}px auto`,
          backgroundPosition: `${W / 2 - face.face.x * face.w * k}px ${34 - face.face.y * face.h * k}px` }} />
    );
  }
  if (art) {
    const collar = c!.statusOrnament?.kind === 'collar' ? c!.statusOrnament.material : null;
    return (
      <div className={`portrait real ${className ?? ''}`} data-expr={art.expr}>
        <div className="art-box" style={{ ['--r' as string]: ratio }}>
          <img src={art.src} alt={c!.name} draggable={false} onLoad={(e) => { const i = e.currentTarget; if (i.naturalHeight) setRatio(i.naturalWidth / i.naturalHeight); }} />
          {collar && art.user && <CollarOverlay material={collar} fit={art.collar ?? DEFAULT_COLLAR} />}
        </div>
      </div>
    );
  }
  return (
    <div className={`portrait placeholder ${className ?? ''}`} data-expr={placeholderExpr(want)}>
      <canvas ref={ref} />
      <span className="ph-badge">画像未設定</span>
    </div>
  );
}
