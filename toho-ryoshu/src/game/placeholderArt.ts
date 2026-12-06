// 仮素材の自動描画。本番イラストが無い間、人物データ（髪色・肌・衣装・首輪）から簡易な絵を作る。
// ※完成版のグラフィックではありません。画面上に「仮素材」と表示します。
import type { Character, Dir, Player } from '../core/types';

export interface Palette { dress: string; trim: string; hair: string; skin: string; collar: string | null; style: 'long' | 'braid' | 'bun' | 'short' | 'twin' }

const pickColor = (text: string, table: [RegExp, string][], fallback: string) => table.find(([re]) => re.test(text))?.[1] ?? fallback;

const DRESS: [RegExp, string][] = [
  [/萌黄/, '#a7c957'], [/孔雀/, '#1b7f79'], [/深緑|翡翠|緑/, '#2e6b4f'], [/紅|赤|朱/, '#a3242c'], [/桃/, '#e8a0b4'], [/薄紫|紫|藤/, '#8e6bb3'],
  [/藍|紺|青|灰青/, '#2f4b8a'], [/橘|橙/, '#e08a2e'], [/黄|水仙/, '#e3c45b'], [/白/, '#ece6da'], [/黒/, '#2a2228'], [/銀/, '#9aa3b0'], [/花柄/, '#d86b8a'],
];
const HAIR: [RegExp, string][] = [
  [/白金|淡い金/, '#e8d9a8'], [/蜂蜜|金/, '#d8b15a'], [/赤銅|赤み/, '#9c4a2a'], [/銀/, '#8c8c99'], [/栗|焦茶|濃茶|茶/, '#5a3624'], [/黒/, '#1c1416'],
];
const SKIN: [RegExp, string][] = [
  [/褐色|浅黒/, '#a8724e'], [/小麦|日焼け|日に焼け/, '#d4a276'], [/雪|白磁|透き通る|色白|白/, '#f6e2d3'],
];

export function paletteOf(c: Character): Palette {
  const a = c.appearance;
  const style = /三つ編み|編/.test(a.hairStyle) ? 'braid' : /髷|お団子|双環|結い上げ|まとめ/.test(a.hairStyle) ? 'bun' : /二つ結び|二つに/.test(a.hairStyle) ? 'twin' : /短|肩で切り|肩まで|巻き毛/.test(a.hairStyle) ? 'short' : 'long';
  const collar = c.statusOrnament ? { 革製: '#6b4423', 銀製: '#d0d4dc', 金細工: '#e0b84a' }[c.statusOrnament.material] : null;
  const dress = pickColor(a.outfit, DRESS, '#8b1a1a');
  return { dress, trim: '#c9a227', hair: pickColor(a.hairColor, HAIR, '#1c1416'), skin: pickColor(a.skin, SKIN, '#f0d5c0'), collar, style };
}

export const PLAYER_HAIR = ['#1c1416', '#3b2a20', '#5a3624', '#7a7a80'];
export const PLAYER_SKIN = ['#f0d5c0', '#e2b896', '#c99a72', '#a8724e'];
export const PLAYER_ROBE = ['#1a1a2e', '#5c1a1a', '#1d4a3c', '#3b2a5c'];

export function paletteOfPlayer(p: Player): Palette {
  return { dress: PLAYER_ROBE[p.outfit % 4], trim: p.crest.color, hair: PLAYER_HAIR[p.hair % 4], skin: PLAYER_SKIN[p.face % 4], collar: null, style: 'bun' };
}

export const FRAME_W = 32, FRAME_H = 48;
export const DIRS: Dir[] = ['down', 'left', 'right', 'up'];

/** マップ用キャラ1コマ（32×48）。frame: 0=待機,1,2=歩行 */
/** 地図上の人物の頭：読み込んだ画像の顔（丸く切り抜き）か、名前の一文字。描いた顔は使わない */
export type MapHead = { img: CanvasImageSource; sx: number; sy: number; sd: number } | { initial: string; color?: string };

function drawMedallion(ctx: CanvasRenderingContext2D, cx: number, cy: number, head: MapHead, ring: string) {
  const R = 11;
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.arc(cx, cy, R + 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  if ('img' in head) ctx.drawImage(head.img, head.sx, head.sy, head.sd, head.sd, cx - R, cy - R, R * 2, R * 2);
  else {
    ctx.fillStyle = '#1a0a0c'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.fillStyle = head.color ?? '#ecd27a';
    ctx.font = 'bold 13px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(head.initial, cx, cy + 1);
  }
  ctx.restore();
}

export function drawMapFrame(ctx: CanvasRenderingContext2D, ox: number, oy: number, pal: Palette, dir: Dir, frame: number, male = false, head?: MapHead) {
  const cx = ox + 16;
  const bob = frame === 0 ? 0 : 1;
  const leg = frame === 1 ? 2 : frame === 2 ? -2 : 0;
  ctx.save();
  // 影
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(cx, oy + 45, 10, 3, 0, 0, Math.PI * 2); ctx.fill();
  // 足
  ctx.fillStyle = '#3a2a22';
  ctx.fillRect(cx - 5 + (dir === 'left' || dir === 'right' ? leg : 0), oy + 40 - (leg > 0 ? 1 : 0), 4, 5);
  ctx.fillRect(cx + 1 - (dir === 'left' || dir === 'right' ? leg : 0), oy + 40 - (leg < 0 ? 1 : 0), 4, 5);
  // 長い髪（背面）
  if (!male && (pal.style === 'long' || pal.style === 'braid') && dir !== 'up') {
    ctx.fillStyle = pal.hair;
    ctx.fillRect(cx - 9, oy + 12 + bob, 18, pal.style === 'long' ? 20 : 14);
  }
  // 衣（裾広がり）
  ctx.fillStyle = pal.dress;
  ctx.beginPath();
  ctx.moveTo(cx - 7, oy + 22 + bob); ctx.lineTo(cx + 7, oy + 22 + bob); ctx.lineTo(cx + (male ? 9 : 12), oy + 42); ctx.lineTo(cx - (male ? 9 : 12), oy + 42); ctx.closePath(); ctx.fill();
  ctx.fillStyle = pal.trim;
  ctx.fillRect(cx - 7, oy + 29 + bob, 14, 2); // 帯
  ctx.fillRect(cx - (male ? 9 : 12), oy + 40, (male ? 18 : 24), 2); // 裾の金縁
  // 腕
  ctx.fillStyle = pal.dress;
  const arm = frame === 0 ? 0 : frame === 1 ? 2 : -2;
  if (dir !== 'right') ctx.fillRect(cx - 10, oy + 23 + bob + arm, 4, 10);
  if (dir !== 'left') ctx.fillRect(cx + 6, oy + 23 + bob - arm, 4, 10);
  // 首と首輪
  ctx.fillStyle = pal.skin;
  ctx.fillRect(cx - 2, oy + 19 + bob, 4, 4);
  if (pal.collar) { ctx.fillStyle = pal.collar; ctx.fillRect(cx - 4, oy + 20 + bob, 8, 2); }
  if (head) {
    drawMedallion(ctx, cx, oy + 11 + bob, head, pal.trim);
    if (pal.collar) { ctx.fillStyle = pal.collar; ctx.fillRect(cx - 5, oy + 23 + bob, 10, 2); }
  } else {
    // 頭
    ctx.fillStyle = pal.skin;
    ctx.beginPath(); ctx.arc(cx, oy + 12 + bob, 9, 0, Math.PI * 2); ctx.fill();
    // 髪
    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    if (dir === 'up') ctx.arc(cx, oy + 12 + bob, 9.5, 0, Math.PI * 2);
    else ctx.arc(cx, oy + 10 + bob, 9.5, Math.PI, Math.PI * 2);
    ctx.fill();
    if (dir === 'left' || dir === 'right') ctx.fillRect(dir === 'left' ? cx + 2 : cx - 9, oy + 6 + bob, 7, 10);
    if (pal.style === 'bun' || male) { ctx.beginPath(); ctx.arc(cx, oy + 1 + bob, 4.5, 0, Math.PI * 2); ctx.fill(); }
    if (pal.style === 'twin') { ctx.beginPath(); ctx.arc(cx - 10, oy + 8 + bob, 4, 0, Math.PI * 2); ctx.arc(cx + 10, oy + 8 + bob, 4, 0, Math.PI * 2); ctx.fill(); }
    if (pal.style === 'braid' && dir === 'up') ctx.fillRect(cx - 2, oy + 18 + bob, 4, 16);
    // 目
    if (dir !== 'up') {
      ctx.fillStyle = '#1a1010';
      if (dir === 'down') { ctx.fillRect(cx - 4, oy + 12 + bob, 2, 3); ctx.fillRect(cx + 2, oy + 12 + bob, 2, 3); }
      else ctx.fillRect(dir === 'left' ? cx - 5 : cx + 3, oy + 12 + bob, 2, 3);
    }
  }
  if (male) { ctx.fillStyle = pal.trim; ctx.fillRect(cx - 1, oy + 24 + bob, 2, 4); }
  ctx.restore();
}

/** 4方向×3コマのスプライトシート（行=方向 down,left,right,up） */
export function makeSheet(pal: Palette, male = false, head?: MapHead): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = FRAME_W * 3; cv.height = FRAME_H * 4;
  const ctx = cv.getContext('2d')!;
  DIRS.forEach((d, r) => { for (let f = 0; f < 3; f++) drawMapFrame(ctx, f * FRAME_W, r * FRAME_H, pal, d, f, male, head); });
  return cv;
}

export type Expression = 'normal' | 'smile' | 'shy' | 'sad' | 'surprise' | 'sleepy';

/** 会話・人物詳細用の仮立ち絵（腰上） */
export function drawPortrait(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Palette, expr: Expression = 'smile', male = false) {
  ctx.clearRect(0, 0, w, h);
  const s = Math.min(w / 300, h / 420);
  ctx.save();
  ctx.translate(w / 2, h);
  ctx.scale(s, s);
  // 後ろ髪
  if (!male && pal.style !== 'short') {
    ctx.fillStyle = pal.hair;
    ctx.beginPath(); ctx.ellipse(0, -270, 95, pal.style === 'long' ? 150 : 110, 0, 0, Math.PI * 2); ctx.fill();
  }
  // 胴（衣）
  ctx.fillStyle = pal.dress;
  ctx.beginPath(); ctx.moveTo(-70, -170); ctx.quadraticCurveTo(0, -190, 70, -170); ctx.lineTo(130, 0); ctx.lineTo(-130, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = pal.trim; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-40, -178); ctx.lineTo(0, -110); ctx.lineTo(40, -178); ctx.stroke(); // 襟
  ctx.fillStyle = pal.trim; ctx.fillRect(-85, -95, 170, 16); // 帯
  // 首・首輪
  ctx.fillStyle = pal.skin; ctx.fillRect(-18, -215, 36, 45);
  if (pal.collar) { ctx.fillStyle = pal.collar; ctx.fillRect(-24, -196, 48, 12); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-24, -186, 48, 2); }
  // 顔
  ctx.fillStyle = pal.skin;
  ctx.beginPath(); ctx.ellipse(0, -275, 62, 74, 0, 0, Math.PI * 2); ctx.fill();
  // 前髪・髪型
  ctx.fillStyle = pal.hair;
  ctx.beginPath(); ctx.ellipse(0, -318, 70, 45, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-70, -318); ctx.quadraticCurveTo(-30, -280, 0, -300); ctx.quadraticCurveTo(30, -280, 70, -318); ctx.closePath(); ctx.fill();
  if (pal.style === 'bun' || male) { ctx.beginPath(); ctx.arc(0, -372, 30, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = pal.trim; ctx.fillRect(18, -385, 40, 5); ctx.fillStyle = pal.hair; }
  if (pal.style === 'twin') { ctx.beginPath(); ctx.arc(-78, -330, 26, 0, Math.PI * 2); ctx.arc(78, -330, 26, 0, Math.PI * 2); ctx.fill(); }
  if (pal.style === 'braid') { ctx.fillRect(48, -280, 22, 120); }
  // 表情
  ctx.fillStyle = '#2a1616'; ctx.strokeStyle = '#2a1616'; ctx.lineWidth = 4;
  const eye = (x: number) => {
    if (expr === 'smile' || expr === 'shy') { ctx.beginPath(); ctx.arc(x, -268, 10, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    else if (expr === 'sleepy') { ctx.beginPath(); ctx.moveTo(x - 10, -266); ctx.lineTo(x + 10, -266); ctx.stroke(); }
    else { ctx.beginPath(); ctx.ellipse(x, -270, 8, expr === 'surprise' ? 12 : 10, 0, 0, Math.PI * 2); ctx.fill(); }
  };
  eye(-24); eye(24);
  ctx.beginPath();
  if (expr === 'sad') ctx.arc(0, -225, 12, Math.PI * 1.15, Math.PI * 1.85);
  else if (expr === 'surprise') ctx.ellipse(0, -232, 6, 8, 0, 0, Math.PI * 2);
  else ctx.arc(0, -242, 12, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  if (expr === 'shy') { ctx.fillStyle = 'rgba(230,90,110,0.45)'; ctx.beginPath(); ctx.ellipse(-36, -250, 14, 7, 0, 0, Math.PI * 2); ctx.ellipse(36, -250, 14, 7, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
