// 邸宅マップの描画（v0.1.8）。
// 斜め上から見下ろす 3/4 視点の2Dマップとして、床の質感・壁の正面と屋根・影・家具の奥行きを描く。
// 起動時と季節の変わり目に、マップ全体を1枚の絵に焼き込む（扉だけは開閉するので別の絵）。
import { FACILITIES, TILE, type FacilityDef, type Furniture } from '../data/estate';
import { T, type EstateGrid } from '../systems/estate/grid';
import type { Season } from '../systems/time/clock';

type Ctx = CanvasRenderingContext2D;

/** 座標から決まる疑似乱数 0..1（同じ場所は毎回同じ見た目） */
export function hash(x: number, y: number, k = 0) {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
};

const SEASON: Record<Season, { grass: string; blade: [string, string]; flowers: string[]; leaf: string }> = {
  春: { grass: '#6c9a46', blade: ['#5b8a38', '#86b45a'], flowers: ['#f6b9cf', '#ffffff', '#f3d36b'], leaf: '#4f7f32' },
  夏: { grass: '#4f8a3a', blade: ['#3f7630', '#6aa64c'], flowers: ['#e8506a', '#ffffff', '#8a6ad8'], leaf: '#3a6a2a' },
  秋: { grass: '#8a8a44', blade: ['#76723a', '#a69c52'], flowers: ['#d8742a', '#c8402a', '#f0c040'], leaf: '#8a5a24' },
  冬: { grass: '#c9d2cf', blade: ['#aeb9b6', '#e6ecea'], flowers: ['#e8506a', '#ffffff', '#ffffff'], leaf: '#6a7a70' },
};

// ── 床 ──
function grassTile(g: Ctx, x: number, y: number, tx: number, ty: number, se: Season) {
  const p = SEASON[se];
  g.fillStyle = p.grass; g.fillRect(x, y, TILE, TILE);
  // 広い範囲のむら
  const n = hash(tx >> 2, ty >> 2, 7) * 0.5 + hash(tx >> 1, ty >> 1, 9) * 0.5;
  g.fillStyle = n > 0.5 ? `rgba(255,255,220,${(n - 0.5) * 0.18})` : `rgba(0,30,0,${(0.5 - n) * 0.22})`;
  g.fillRect(x, y, TILE, TILE);
  // 草の葉
  for (let k = 0; k < 16; k++) {
    const bx = x + hash(tx, ty, k) * TILE, by = y + hash(tx, ty, k + 40) * TILE;
    g.strokeStyle = p.blade[k & 1]; g.lineWidth = 1;
    g.beginPath(); g.moveTo(bx, by + 3); g.lineTo(bx + (hash(tx, ty, k + 80) - 0.5) * 3, by); g.stroke();
  }
  const r = hash(tx, ty, 3);
  if (r < 0.05) { // 小花
    for (let k = 0; k < 4; k++) { g.fillStyle = p.flowers[k % p.flowers.length]; g.beginPath(); g.arc(x + 8 + hash(tx, ty, k + 5) * 16, y + 8 + hash(tx, ty, k + 9) * 16, 1.6, 0, 7); g.fill(); }
  } else if (r < 0.08) { // 小石
    g.fillStyle = '#9a958a'; g.beginPath(); g.ellipse(x + 10 + r * 100, y + 20, 3, 2, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 9 + r * 100, y + 19, 2, 1);
  } else if (r < 0.1) { // 低木
    const cx = x + 16, cy = y + 18;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx + 3, cy + 7, 12, 5, 0, 0, 7); g.fill();
    for (const [dx, dy, rr0] of [[-6, 0, 7], [6, 0, 7], [0, -5, 8]] as const) {
      g.fillStyle = p.leaf; g.beginPath(); g.arc(cx + dx, cy + dy, rr0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,200,.18)'; g.beginPath(); g.arc(cx + dx - 2, cy + dy - 2, rr0 * 0.55, 0, 7); g.fill();
    }
    if (se === '春' || se === '夏') for (let k = 0; k < 4; k++) { g.fillStyle = p.flowers[0]; g.beginPath(); g.arc(cx - 7 + hash(tx, ty, k + 30) * 14, cy - 8 + hash(tx, ty, k + 33) * 12, 1.5, 0, 7); g.fill(); }
  } else if (r < 0.14) { // 草むら
    for (let k = 0; k < 10; k++) { g.strokeStyle = p.leaf; g.lineWidth = 1.2; const bx = x + 8 + hash(tx, ty, k + 60) * 16; g.beginPath(); g.moveTo(bx, y + 24); g.lineTo(bx + (k % 3 - 1) * 3, y + 12 + hash(tx, ty, k + 70) * 6); g.stroke(); }
  }
}

function stoneTile(g: Ctx, x: number, y: number, tx: number, ty: number) {
  g.fillStyle = '#5f5a50'; g.fillRect(x, y, TILE, TILE); // 目地
  // 2行の敷石を互い違いに
  for (let row = 0; row < 2; row++) {
    const off = ((ty * 2 + row) % 2) * 10;
    for (let k = -1; k < 3; k++) {
      const sx = x + k * 20 + off - 4, sy = y + row * 16;
      const w = 19 - hash(tx * 3 + k, ty * 2 + row, 1) * 3;
      const l = 0.86 + hash(tx * 3 + k, ty * 2 + row, 2) * 0.22;
      const cx0 = Math.max(sx + 1, x), cx1 = Math.min(sx + w, x + TILE);
      if (cx1 <= cx0) continue;
      g.fillStyle = shade('#a39b8a', l); g.fillRect(cx0, sy + 1, cx1 - cx0, 14);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(cx0, sy + 1, cx1 - cx0, 1.5);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(cx0, sy + 13.5, cx1 - cx0, 1.5);
      if (hash(tx * 3 + k, ty * 2 + row, 5) < 0.25) { g.fillStyle = 'rgba(70,90,50,.25)'; g.fillRect(cx0 + 2, sy + 5, 3, 2); } // 苔
    }
  }
}

function woodTile(g: Ctx, x: number, y: number, tx: number, ty: number) {
  for (let row = 0; row < 4; row++) {
    const gy = ty * 4 + row; // 全体での板の行
    const len = 3; // 板の長さ（タイル数）
    const off = Math.floor(hash(0, gy, 3) * len);
    const seg = Math.floor((tx + off) / len);
    const base = shade('#8a5a32', 0.82 + hash(seg, gy, 4) * 0.3);
    const py = y + row * 8;
    g.fillStyle = base; g.fillRect(x, py, TILE, 8);
    // 木目
    g.strokeStyle = 'rgba(60,30,10,.25)'; g.lineWidth = 0.7;
    for (let k = 0; k < 2; k++) {
      const yy = py + 2.5 + k * 3 + hash(seg, gy, 10 + k) * 1.5;
      g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + 10, yy - 0.8, x + 22, yy + 0.8, x + TILE, yy); g.stroke();
    }
    g.fillStyle = 'rgba(255,230,190,.12)'; g.fillRect(x, py, TILE, 1);
    g.fillStyle = 'rgba(30,12,4,.55)'; g.fillRect(x, py + 7, TILE, 1);
    if ((tx + off) % len === 0) { g.fillStyle = 'rgba(30,12,4,.6)'; g.fillRect(x, py, 1, 8); }
  }
}

function marbleTile(g: Ctx, x: number, y: number, tx: number, ty: number) {
  const sx = tx >> 1, sy = ty >> 1; // 2×2タイルで1枚の石板
  const l = 0.95 + hash(sx, sy, 1) * 0.07;
  g.fillStyle = shade('#ece5d6', l); g.fillRect(x, y, TILE, TILE);
  // 石目（石板ごとに連続する曲線）
  g.save(); g.beginPath(); g.rect(x, y, TILE, TILE); g.clip();
  const ox = sx * 64, oy = sy * 64, dx = x - tx * TILE, dy = y - ty * TILE;
  for (let k = 0; k < 2; k++) {
    g.strokeStyle = k ? 'rgba(150,140,125,.35)' : 'rgba(170,160,145,.45)'; g.lineWidth = k ? 0.8 : 1.3;
    const a = hash(sx, sy, 10 + k) * 64, b = hash(sx, sy, 20 + k) * 64;
    g.beginPath(); g.moveTo(ox + dx, oy + a + dy); g.bezierCurveTo(ox + 20 + dx, oy + b + dy, ox + 40 + dx, oy + a * 0.5 + dy, ox + 64 + dx, oy + b + dy); g.stroke();
  }
  g.restore();
  // 目地と金の象嵌
  g.fillStyle = 'rgba(120,105,80,.35)';
  if (tx % 2 === 0) g.fillRect(x, y, 1, TILE);
  if (ty % 2 === 0) g.fillRect(x, y, TILE, 1);
  if (tx % 2 === 0 && ty % 2 === 0) { g.fillStyle = '#c9a227'; g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x + 3, y); g.lineTo(x, y + 3); g.lineTo(x - 3, y); g.fill(); }
  // 艶
  const gr = g.createLinearGradient(x, y, x + TILE, y + TILE);
  gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(x, y, TILE, TILE);
}

function tatamiTile(g: Ctx, x: number, y: number, tx: number) {
  g.fillStyle = '#b9b27a'; g.fillRect(x, y, TILE, TILE);
  g.strokeStyle = 'rgba(110,100,50,.35)'; g.lineWidth = 1;
  for (let k = 2; k < TILE; k += 3) { g.beginPath(); g.moveTo(x, y + k); g.lineTo(x + TILE, y + k); g.stroke(); }
  if (tx % 2 === 0) { g.fillStyle = '#2f4a2a'; g.fillRect(x, y, 3, TILE); }
}

function waterTile(g: Ctx, x: number, y: number, tx: number, ty: number, grid: EstateGrid) {
  const gr = g.createLinearGradient(x, y, x, y + TILE);
  gr.addColorStop(0, '#2c6a80'); gr.addColorStop(1, '#245a6e');
  g.fillStyle = gr; g.fillRect(x, y, TILE, TILE);
  g.strokeStyle = 'rgba(200,235,245,.35)'; g.lineWidth = 1;
  for (let k = 0; k < 2; k++) { const rx = x + hash(tx, ty, k) * 24 + 4, ry = y + hash(tx, ty, k + 4) * 24 + 4; g.beginPath(); g.arc(rx, ry, 4, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  if (hash(tx, ty, 9) < 0.12) { // 蓮の葉
    g.fillStyle = '#3f7a3a'; g.beginPath(); g.arc(x + 16, y + 16, 6, 0.3, Math.PI * 2 - 0.3); g.lineTo(x + 16, y + 16); g.fill();
    if (hash(tx, ty, 10) < 0.5) { g.fillStyle = '#f6b9cf'; g.beginPath(); g.arc(x + 19, y + 13, 2.5, 0, 7); g.fill(); }
  }
  // 岸：隣が水でない辺に石の縁と水面の影
  const isW = (a: number, b: number) => grid.tiles[b * grid.w + a] === T.Water;
  const edge = (side: 'n' | 's' | 'w' | 'e') => {
    g.fillStyle = 'rgba(0,20,30,.35)';
    if (side === 'n') g.fillRect(x, y, TILE, 6); if (side === 's') g.fillRect(x, y + TILE - 3, TILE, 3);
    if (side === 'w') g.fillRect(x, y, 5, TILE); if (side === 'e') g.fillRect(x + TILE - 3, y, 3, TILE);
    for (let k = 0; k < 4; k++) {
      const t = k * 8 + 4;
      const [cx, cy] = side === 'n' ? [x + t, y] : side === 's' ? [x + t, y + TILE] : side === 'w' ? [x, y + t] : [x + TILE, y + t];
      g.fillStyle = shade('#a39b8a', 0.85 + hash(cx, cy, 1) * 0.25); g.beginPath(); g.ellipse(cx, cy, 5, 4, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(cx - 3, cy - 3, 4, 1);
    }
  };
  if (!isW(tx, ty - 1)) edge('n'); if (!isW(tx, ty + 1)) edge('s'); if (!isW(tx - 1, ty)) edge('w'); if (!isW(tx + 1, ty)) edge('e');
}

// ── 壁（正面の板壁と、上から見た瓦屋根）──
function wallFront(g: Ctx, x: number, y: number, tx: number, leftEnd: boolean, rightEnd: boolean) {
  // 屋根の軒（上 8px）
  g.fillStyle = '#2d2a33'; g.fillRect(x, y, TILE, 8);
  g.fillStyle = '#45414e'; for (let k = 0; k < TILE; k += 6) { g.beginPath(); g.arc(x + k + 3, y + 7, 3, Math.PI, 0); g.fill(); }
  g.fillStyle = '#c9a227'; g.fillRect(x, y + 8, TILE, 1.5);
  // 朱塗りの板壁
  const gr = g.createLinearGradient(x, y + 9, x, y + TILE);
  gr.addColorStop(0, '#8e2228'); gr.addColorStop(1, '#5a1216');
  g.fillStyle = gr; g.fillRect(x, y + 9.5, TILE, TILE - 9.5);
  // 格子窓（ところどころ）
  if (tx % 5 === 2 && !leftEnd && !rightEnd) {
    g.fillStyle = '#efe2bf'; g.fillRect(x + 7, y + 12, 18, 11);
    g.strokeStyle = '#5a1a14'; g.lineWidth = 1;
    for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(x + 7 + k * 6, y + 12); g.lineTo(x + 7 + k * 6, y + 23); g.stroke(); }
    g.beginPath(); g.moveTo(x + 7, y + 17.5); g.lineTo(x + 25, y + 17.5); g.stroke();
    g.strokeStyle = '#c9a227'; g.strokeRect(x + 6.5, y + 11.5, 19, 12);
  }
  // 柱
  const pillar = (px: number) => {
    g.fillStyle = '#3e0c10'; g.fillRect(px, y + 9, 5, TILE - 9);
    g.fillStyle = 'rgba(255,200,170,.18)'; g.fillRect(px + 1, y + 9, 1, TILE - 9);
    g.fillStyle = '#c9a227'; g.fillRect(px - 1, y + 9, 7, 2);
  };
  if (leftEnd || tx % 4 === 0) pillar(x);
  if (rightEnd) pillar(x + TILE - 5);
  // 腰板
  g.fillStyle = '#2e0a0c'; g.fillRect(x, y + TILE - 5, TILE, 5);
  g.fillStyle = 'rgba(201,162,39,.6)'; g.fillRect(x, y + TILE - 5, TILE, 1);
}

function wallTop(g: Ctx, x: number, y: number, tx: number, ty: number) {
  g.fillStyle = '#2d2a33'; g.fillRect(x, y, TILE, TILE);
  // 瓦の列
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
    g.fillStyle = (r + k + tx + ty) % 2 ? '#423e4a' : '#3a3641';
    g.beginPath(); g.arc(x + k * 6 + 3 + (r % 2) * 3, y + r * 8 + 7, 3.2, Math.PI, 0); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x, y, TILE, 1);
}

// ── 影 ──
function wallShadows(g: Ctx, grid: EstateGrid) {
  const { w, h, tiles } = grid;
  const isWall = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && (tiles[y * w + x] === T.Wall || tiles[y * w + x] === T.Gate);
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    if (isWall(tx, ty)) continue;
    const x = tx * TILE, y = ty * TILE;
    if (isWall(tx, ty - 1)) { // 北の壁が落とす影
      const gr = g.createLinearGradient(x, y, x, y + 14);
      gr.addColorStop(0, 'rgba(0,0,0,.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x, y, TILE, 14);
    }
    if (isWall(tx - 1, ty)) { // 西の壁が落とす影
      const gr = g.createLinearGradient(x, y, x + 10, y);
      gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x, y, 10, TILE);
    }
    if (isWall(tx + 1, ty)) {
      const gr = g.createLinearGradient(x + TILE, y, x + TILE - 6, y);
      gr.addColorStop(0, 'rgba(0,0,0,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + TILE - 6, y, 6, TILE);
    }
  }
}

// ── 家具（奥行きのある3/4視点）──
function lacquer(g: Ctx, x: number, y: number, w: number, h: number, top: string, front: string, depth: number, r = 4) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 6; g.shadowOffsetX = 3; g.shadowOffsetY = 4;
  g.fillStyle = front; rr(g, x, y + depth, w, h - depth, r); g.fill();
  g.restore();
  const gr = g.createLinearGradient(x, y, x, y + h - depth);
  gr.addColorStop(0, shade(top, 1.18)); gr.addColorStop(1, top);
  g.fillStyle = gr; rr(g, x, y, w, h - depth, r); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.stroke();
}
function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function drawFurniture(g: Ctx, f: FacilityDef, fu: Furniture, se: Season) {
  const x = fu.x * TILE, y = fu.y * TILE, w = fu.w * TILE, h = fu.h * TILE;
  const gold = '#c9a227';
  switch (fu.kind) {
    case 'bed': {
      lacquer(g, x + 2, y + 2, w - 4, h - 4, '#6a1a1c', '#3a0c0e', 7);
      g.fillStyle = '#f4ead2'; rr(g, x + 5, y + 5, w - 10, h - 16, 3); g.fill(); // 敷布
      for (let k = 0; k < Math.max(1, Math.round(fu.w / 2)); k++) { // 枕
        const pw = (w - 14) / Math.max(1, Math.round(fu.w / 2));
        g.fillStyle = '#fff8e8'; rr(g, x + 7 + k * pw, y + 7, pw - 4, 9, 4); g.fill();
        g.strokeStyle = 'rgba(150,120,80,.4)'; g.stroke();
      }
      const qy = y + 18, qh = h - 29;
      const q = g.createLinearGradient(x, qy, x, qy + qh); q.addColorStop(0, '#b8323a'); q.addColorStop(1, '#8a1c24');
      g.fillStyle = q; rr(g, x + 5, qy, w - 10, qh, 3); g.fill(); // 掛け布団
      g.strokeStyle = gold; g.lineWidth = 1; rr(g, x + 8, qy + 3, w - 16, qh - 6, 2); g.stroke();
      g.fillStyle = 'rgba(255,220,150,.5)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + w / 2 + (k - 1) * 10, qy + qh / 2, 2, 0, 7); g.fill(); }
      for (const [px, py] of [[x + 4, y + 4], [x + w - 4, y + 4]]) { g.fillStyle = '#2a0608'; g.beginPath(); g.arc(px, py, 3, 0, 7); g.fill(); g.fillStyle = gold; g.beginPath(); g.arc(px, py, 1.5, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(250,220,230,.22)'; g.fillRect(x + 2, y + 2, w - 4, 4); // 天蓋の薄布
      break;
    }
    case 'table': {
      lacquer(g, x + 3, y + 3, w - 6, h - 4, '#5a2a18', '#2e1208', 6);
      g.strokeStyle = gold; g.lineWidth = 1; rr(g, x + 6, y + 6, w - 12, h - 17, 2); g.stroke();
      // 食器と茶器
      const n = Math.max(2, fu.w * 2);
      for (let k = 0; k < n; k++) {
        const cx = x + 10 + (k * (w - 20)) / Math.max(1, n - 1), cy = y + 8 + ((k % 2) * (h - 26)) + 4;
        g.fillStyle = '#f4f0e6'; g.beginPath(); g.ellipse(cx, cy, 4, 3, 0, 0, 7); g.fill();
        g.fillStyle = hash(fu.x, k, 2) < 0.5 ? '#c8642a' : '#6a9a4a'; g.beginPath(); g.arc(cx, cy, 1.6, 0, 7); g.fill();
      }
      g.fillStyle = '#3a6a8a'; g.beginPath(); g.ellipse(x + w / 2, y + (h - 6) / 2, 4, 5, 0, 0, 7); g.fill(); // 花瓶
      g.fillStyle = SEASON[se].flowers[0]; g.beginPath(); g.arc(x + w / 2, y + (h - 6) / 2 - 5, 3, 0, 7); g.fill();
      break;
    }
    case 'desk': {
      lacquer(g, x + 3, y + 3, w - 6, h - 4, '#4a2412', '#26100a', 6);
      g.fillStyle = '#f6efdc'; g.fillRect(x + 8, y + 7, Math.min(22, w - 20), 14); // 紙
      g.strokeStyle = 'rgba(40,30,20,.5)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + 11, y + 10 + k * 4); g.lineTo(x + 8 + Math.min(22, w - 20) - 3, y + 10 + k * 4); g.stroke(); }
      g.fillStyle = '#1a1a1a'; rr(g, x + w - 16, y + 8, 8, 6, 1); g.fill(); // 硯
      g.strokeStyle = '#6a4a2a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + w - 20, y + 18); g.lineTo(x + w - 10, y + 22); g.stroke(); // 筆
      break;
    }
    case 'shelf': case 'wardrobe': {
      const tall = fu.kind === 'wardrobe';
      lacquer(g, x + 1, y + 1, w - 2, h - 2, tall ? '#4a1a10' : '#3e2414', tall ? '#2a0c08' : '#22120a', fu.h === 1 ? 12 : 4, 2);
      if (fu.h === 1) {
        // 正面：本の背表紙／扉
        if (tall) {
          for (let k = 0; k < fu.w; k++) { const dx = x + k * TILE; g.strokeStyle = gold; g.lineWidth = 1; g.strokeRect(dx + 4, y + 4, TILE - 8, h - 9); g.fillStyle = gold; g.fillRect(dx + 15, y + 12, 2, 6); }
        } else {
          const cols = ['#7a2a2a', '#2a4a6a', '#6a5a2a', '#3a5a3a', '#5a3a6a', '#8a6a3a'];
          for (let r = 0; r < 2; r++) for (let k = 0; k < fu.w * 7; k++) {
            g.fillStyle = cols[Math.floor(hash(fu.x + k, fu.y + r, 3) * cols.length)];
            g.fillRect(x + 3 + k * 4.3, y + 4 + r * 11, 3.4, 8 + hash(k, r, 1) * 2);
          }
        }
      } else {
        // 縦長（壁際に縦に置いたもの）：上から見た天板と仕切り
        for (let k = 1; k < fu.h; k++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 3, y + k * TILE, w - 6, 2); }
        if (!tall) for (let k = 0; k < fu.h * 3; k++) { g.fillStyle = hash(k, fu.x, 5) < 0.5 ? '#c8a26a' : '#8a5a3a'; g.fillRect(x + 6, y + 5 + k * 10, w - 12, 5); }
      }
      break;
    }
    case 'chest': {
      for (let k = 0; k < fu.h; k++) {
        const cy = y + k * TILE;
        lacquer(g, x + 3, cy + 4, w - 6, TILE - 6, '#7a2416', '#3e1008', 7, 3);
        g.fillStyle = gold; g.fillRect(x + 3, cy + 12, w - 6, 2); g.fillRect(x + w / 2 - 2, cy + 10, 4, 7);
      }
      break;
    }
    case 'bath': {
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
      g.fillStyle = '#d8d2c4'; rr(g, x + 2, y + 2, w - 4, h - 4, 14); g.fill(); g.restore();
      g.strokeStyle = gold; g.lineWidth = 1.5; rr(g, x + 4, y + 4, w - 8, h - 8, 12); g.stroke();
      const wg = g.createRadialGradient(x + w / 2, y + h / 2, 4, x + w / 2, y + h / 2, Math.max(w, h) / 2);
      wg.addColorStop(0, '#7ec4d6'); wg.addColorStop(1, '#3d8aa2');
      g.fillStyle = wg; rr(g, x + 10, y + 10, w - 20, h - 20, 10); g.fill();
      g.fillStyle = 'rgba(0,0,0,.18)'; rr(g, x + 10, y + 10, w - 20, 5, 4); g.fill();
      for (let k = 0; k < 10; k++) { g.fillStyle = '#f6b9cf'; g.beginPath(); g.ellipse(x + 16 + hash(k, fu.x, 1) * (w - 32), y + 16 + hash(k, fu.y, 2) * (h - 32), 2.4, 1.6, k, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
      for (let k = 0; k < 3; k++) { const sx = x + w * (0.3 + k * 0.2); g.beginPath(); g.moveTo(sx, y + h * 0.6); g.bezierCurveTo(sx - 6, y + h * 0.45, sx + 6, y + h * 0.35, sx, y + h * 0.2); g.stroke(); } // 湯気
      break;
    }
    case 'stage': {
      lacquer(g, x + 1, y + 1, w - 2, h - 2, '#8a1a1e', '#4a2a14', 9, 2);
      g.strokeStyle = gold; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, w - 10, h - 20);
      g.strokeStyle = 'rgba(201,162,39,.5)'; g.lineWidth = 1; g.beginPath(); g.arc(x + w / 2, y + (h - 10) / 2, Math.min(w, h) / 4, 0, 7); g.stroke();
      for (let k = 0; k < w; k += 8) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + k + 1, y + h - 9, 1, 8); } // 舞台の板
      break;
    }
    case 'carpet': {
      g.fillStyle = '#7a1c2c'; g.fillRect(x + 2, y + 2, w - 4, h - 4);
      g.strokeStyle = gold; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
      g.strokeStyle = '#2a3a6a'; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, w - 18, h - 18);
      g.fillStyle = 'rgba(201,162,39,.75)';
      g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 5, h / 5, 0, 0, 7); g.fill();
      g.fillStyle = '#7a1c2c'; g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 8, h / 8, 0, 0, 7); g.fill();
      for (let k = x + 4; k < x + w - 4; k += 3) { g.fillStyle = '#e8d8a8'; g.fillRect(k, y, 1, 3); g.fillRect(k, y + h - 3, 1, 3); } // 房
      break;
    }
    case 'stove': {
      lacquer(g, x + 1, y + 1, w - 2, h - 2, '#6a5a50', '#4a3a32', 10, 2);
      for (let k = 0; k < fu.w; k += 2) {
        const cx = x + k * TILE + TILE;
        g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(cx, y + 9, 10, 6, 0, 0, 7); g.fill(); // 鍋
        g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(cx - 6, y + 6, 5, 1);
        const fg = g.createRadialGradient(cx, y + h - 4, 1, cx, y + h - 4, 8); fg.addColorStop(0, '#ffd24a'); fg.addColorStop(1, 'rgba(220,80,20,0)');
        g.fillStyle = fg; g.fillRect(cx - 9, y + h - 12, 18, 10); // 火
      }
      break;
    }
    case 'flowerbed': {
      g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
      g.fillStyle = '#7a6a58'; rr(g, x + 2, y + 2, w - 4, h - 4, 5); g.fill(); g.restore();
      g.fillStyle = '#4a3220'; rr(g, x + 5, y + 5, w - 10, h - 10, 3); g.fill();
      const p = SEASON[se];
      for (let k = 0; k < fu.w * fu.h * 7; k++) {
        const fx = x + 8 + hash(fu.x, k, 1) * (w - 16), fy = y + 8 + hash(fu.y, k, 2) * (h - 16);
        g.fillStyle = p.leaf; g.beginPath(); g.ellipse(fx, fy + 2, 3, 2, k, 0, 7); g.fill();
        if (se !== '冬' || k % 3 === 0) { g.fillStyle = p.flowers[k % p.flowers.length]; g.beginPath(); g.arc(fx, fy, 2.2, 0, 7); g.fill(); g.fillStyle = '#f3d36b'; g.fillRect(fx - 0.5, fy - 0.5, 1, 1); }
      }
      break;
    }
    case 'fountain': {
      const cx = x + w / 2, cy = y + h / 2;
      g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
      g.fillStyle = '#cfc8b8'; g.beginPath(); g.ellipse(cx, cy, w / 2 - 2, h / 2 - 2, 0, 0, 7); g.fill(); g.restore();
      const wg = g.createRadialGradient(cx, cy, 2, cx, cy, w / 2); wg.addColorStop(0, '#9ad4e2'); wg.addColorStop(1, '#3d8aa2');
      g.fillStyle = wg; g.beginPath(); g.ellipse(cx, cy, w / 2 - 8, h / 2 - 8, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; for (const r of [10, 18]) { g.beginPath(); g.ellipse(cx, cy, r, r * 0.8, 0, 0, 7); g.stroke(); }
      g.fillStyle = '#e8e2d6'; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill(); g.fillStyle = '#c9a227'; g.beginPath(); g.arc(cx, cy - 2, 3, 0, 7); g.fill();
      break;
    }
    case 'stall': {
      g.fillStyle = '#c8a24a'; g.fillRect(x, y, w, h);
      for (let k = 0; k < w * 2; k++) { g.strokeStyle = k % 2 ? '#a8823a' : '#e0c06a'; g.beginPath(); const hx = x + hash(k, fu.y, 1) * w; g.moveTo(hx, y + 4 + hash(k, 2, 3) * 20); g.lineTo(hx + 4, y + 8 + hash(k, 3, 3) * 20); g.stroke(); } // 藁
      for (let k = 0; k <= fu.w; k += 3) { g.fillStyle = '#5a3a1e'; g.fillRect(x + k * TILE - 2, y, 4, h); } // 仕切り
      g.fillStyle = '#4a2e18'; g.fillRect(x, y + h - 6, w, 6);
      break;
    }
    case 'instrument': {
      const zither = (fu.x + fu.y) % 2 === 0;
      if (zither) {
        lacquer(g, x + 3, y + 10, w - 6, h - 18, '#8a5a2a', '#5a3a1a', 4, 6);
        g.strokeStyle = '#f0e0b0'; g.lineWidth = 0.6; for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(x + 8, y + 13 + k * 2.6); g.lineTo(x + w - 8, y + 13 + k * 2.6); g.stroke(); }
      } else {
        g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 5; g.shadowOffsetY = 3;
        g.fillStyle = '#8a1a1e'; g.beginPath(); g.ellipse(x + w / 2, y + h / 2 + 4, w / 2 - 6, h / 2 - 8, 0, 0, 7); g.fill(); g.restore();
        g.fillStyle = '#e8d8b0'; g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2 - 8, h / 2 - 12, 0, 0, 7); g.fill();
        g.fillStyle = gold; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.beginPath(); g.arc(x + w / 2 + Math.cos(a) * (w / 2 - 7), y + h / 2 + 4 + Math.sin(a) * (h / 2 - 9), 1.2, 0, 7); g.fill(); }
      }
      break;
    }
  }
  void f;
}

// ── 施設名の扁額 ──
function plaque(g: Ctx, f: FacilityDef) {
  if (f.id === 'pond') return;
  const cx = (f.rect.x + f.rect.w / 2) * TILE, cy = (f.rect.y + (f.outdoor ? 0.4 : 1.15)) * TILE;
  g.font = 'bold 12px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
  const tw = g.measureText(f.name).width + 16;
  g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 4; g.shadowOffsetY = 2;
  g.fillStyle = 'rgba(30,10,10,.82)'; rr(g, cx - tw / 2, cy, tw, 17, 3); g.fill(); g.restore();
  g.strokeStyle = 'rgba(201,162,39,.85)'; g.lineWidth = 1; rr(g, cx - tw / 2 + 1.5, cy + 1.5, tw - 3, 14, 2); g.stroke();
  g.fillStyle = '#f3e1a8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.name, cx, cy + 9);
}

/** 邸宅全体を1枚の絵に描く */
export function bakeEstate(grid: EstateGrid, se: Season): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = grid.w * TILE; cv.height = grid.h * TILE;
  const g = cv.getContext('2d')!;
  const { w, h, tiles } = grid;
  const isWall = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && tiles[y * w + x] === T.Wall;
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    const x = tx * TILE, y = ty * TILE;
    const t = tiles[ty * w + tx];
    const floor = t === T.Furniture || t === T.Door ? grid.facilityAt(tx, ty)?.floor ?? 'grass' : null;
    if (t === T.Grass || floor === 'grass') grassTile(g, x, y, tx, ty, se);
    else if (t === T.Stone || floor === 'stone') stoneTile(g, x, y, tx, ty);
    else if (t === T.Wood || floor === 'wood') woodTile(g, x, y, tx, ty);
    else if (t === T.Marble || floor === 'marble') marbleTile(g, x, y, tx, ty);
    else if (t === T.Tatami || floor === 'tatami') tatamiTile(g, x, y, tx);
    else if (t === T.Water) waterTile(g, x, y, tx, ty, grid);
    else if (t === T.Gate) stoneTile(g, x, y, tx, ty);
  }
  // 屋内の床に、壁際の陰り（部屋らしさ）
  wallShadows(g, grid);
  // 家具
  for (const f of FACILITIES) for (const fu of f.furniture ?? []) drawFurniture(g, f, fu, se);
  // 壁は家具の後に描く（3/4視点で手前に来るため）
  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    if (!isWall(tx, ty)) continue;
    const x = tx * TILE, y = ty * TILE;
    if (!isWall(tx, ty + 1)) wallFront(g, x, y, tx, !isWall(tx - 1, ty) || isWall(tx - 1, ty + 1), !isWall(tx + 1, ty) || isWall(tx + 1, ty + 1));
    else wallTop(g, x, y, tx, ty);
  }
  // 正門
  const gx = 46 * TILE, gy = (h - 1) * TILE;
  g.fillStyle = '#8b1a1a'; g.fillRect(gx, gy, 4 * TILE, TILE);
  g.fillStyle = '#c9a227'; for (let k = 0; k < 4; k++) for (let r = 0; r < 3; r++) { g.beginPath(); g.arc(gx + 8 + k * 32 + (r % 2) * 8, gy + 8 + r * 8, 1.8, 0, 7); g.fill(); }
  g.fillStyle = '#2d2a33'; g.fillRect(gx - 6, gy - 6, 4 * TILE + 12, 8);
  for (const f of FACILITIES) plaque(g, f);
  return cv;
}

/** 扉の絵（横の壁＝正面向きの両開き、縦の壁＝横向き） */
export function doorTexture(kind: 'h' | 'v', open: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = TILE; cv.height = TILE;
  const g = cv.getContext('2d')!;
  if (kind === 'h') {
    g.fillStyle = '#2d2a33'; g.fillRect(0, 0, TILE, 7);
    g.fillStyle = '#c9a227'; g.fillRect(0, 7, TILE, 1.5);
    if (open) {
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(4, 8, 24, 24);
      g.fillStyle = '#7a1c1c'; g.fillRect(0, 8, 5, 24); g.fillRect(27, 8, 5, 24);
      g.fillStyle = '#c9a227'; g.fillRect(3, 18, 1.5, 3); g.fillRect(27.5, 18, 1.5, 3);
    } else {
      const gr = g.createLinearGradient(0, 8, 0, 32); gr.addColorStop(0, '#9a2228'); gr.addColorStop(1, '#6a141a');
      g.fillStyle = gr; g.fillRect(1, 8.5, 30, 23.5);
      g.fillStyle = '#3a0a0c'; g.fillRect(15.5, 9, 1, 23);
      g.fillStyle = '#c9a227';
      for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) { g.beginPath(); g.arc(6 + k * 4, 13 + r * 6, 1, 0, 7); g.arc(22 + k * 4, 13 + r * 6, 1, 0, 7); g.fill(); }
      g.beginPath(); g.arc(13, 21, 2, 0, 7); g.arc(19, 21, 2, 0, 7); g.fill();
    }
    g.fillStyle = '#3e0c10'; g.fillRect(0, 8, 2, 24); g.fillRect(30, 8, 2, 24);
  } else {
    g.fillStyle = '#2d2a33'; g.fillRect(12, 0, 8, TILE);
    if (open) { g.fillStyle = '#7a1c1c'; g.fillRect(12, 0, 8, 4); g.fillRect(12, 28, 8, 4); }
    else { g.fillStyle = '#8e2228'; g.fillRect(11, 2, 10, 28); g.fillStyle = '#c9a227'; g.fillRect(11, 15, 10, 2); }
  }
  return cv;
}

/** 夜に扉の前で灯る提灯の明かり */
export function glowTexture(): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,200,120,.9)'); gr.addColorStop(0.4, 'rgba(255,150,60,.35)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return cv;
}
