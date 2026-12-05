// 背景イラストが読み込まれていない施設のための、描画による背景（仮素材）。
// 施設の種類ごとに、宮殿の室内・庭園・浴殿・厨房・宝物庫・寝所・舞台などを描き分け、時間帯で光を変える。
export type Light = 'day' | 'evening' | 'night' | 'dawn';
type Theme = 'hall' | 'stage' | 'garden' | 'corridor' | 'bath' | 'kitchen' | 'treasury' | 'study' | 'bedroom' | 'stable';

const THEME: Record<string, Theme> = {
  study: 'study', office: 'study', admin_office: 'study', master_bedroom: 'bedroom', wife_chamber: 'bedroom', consort_hall: 'bedroom',
  lover_hall: 'bedroom', head_maid_room: 'bedroom', maid_room_east: 'bedroom', maid_room_west: 'bedroom', maid_room_south: 'bedroom',
  maid_quarters: 'bedroom', dancer_quarters: 'bedroom', servant_quarters: 'bedroom', guest_hall: 'hall', private_salon: 'hall', dressing_room: 'hall',
  private_bath: 'bath', great_bath: 'bath', kitchen: 'kitchen', pantry: 'kitchen', wardrobe_store: 'treasury', treasury: 'treasury',
  banquet_hall: 'stage', great_hall: 'hall', dance_hall: 'stage', music_room: 'stage', dining_hall: 'hall',
  master_garden: 'garden', central_garden: 'garden', south_yard: 'garden', pavilion: 'garden', pond: 'garden', main_gate: 'garden',
  north_corridor: 'corridor', middle_corridor: 'corridor', south_corridor: 'corridor', stable: 'stable',
};
export const themeOf = (facility: string | null) => THEME[facility ?? ''] ?? 'garden';

const cache = new Map<string, string>();
/** 背景を描いた画像（data URL）。同じ施設・時間帯は使い回す */
export function drawnBackground(facility: string | null, light: Light): string {
  const key = `${themeOf(facility)}:${facility}:${light}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 1280, H = 720;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const rnd = seeded(facility ?? 'x');
  const theme = themeOf(facility);
  if (theme === 'garden' || theme === 'corridor') outdoor(g, W, H, light, rnd, theme === 'corridor', facility);
  else indoor(g, W, H, light, rnd, theme);
  // 全体の色味（夕・夜・早朝）
  const tint = { day: null, evening: 'rgba(255,120,40,.16)', night: 'rgba(10,20,70,.42)', dawn: 'rgba(120,140,220,.18)' }[light];
  if (tint) { g.fillStyle = tint; g.fillRect(0, 0, W, H); }
  vignette(g, W, H);
  const url = cv.toDataURL('image/jpeg', 0.82);
  cache.set(key, url);
  return url;
}

function seeded(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
}
const lin = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
function vignette(g: CanvasRenderingContext2D, W: number, H: number) {
  const r = g.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, W * 0.75);
  r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = r; g.fillRect(0, 0, W, H);
}
function sky(g: CanvasRenderingContext2D, W: number, h: number, light: Light) {
  const s = {
    day: [[0, '#6fa6d8'], [0.6, '#b9d7ee'], [1, '#f3e9d2']], evening: [[0, '#3b3d78'], [0.5, '#d4685a'], [1, '#f6b46b']],
    night: [[0, '#070a22'], [0.7, '#18224a'], [1, '#2c2f58']], dawn: [[0, '#5a6aa8'], [0.6, '#c8a8c0'], [1, '#f4d8c0']],
  }[light] as [number, string][];
  g.fillStyle = lin(g, 0, 0, 0, h, s); g.fillRect(0, 0, W, h);
  if (light === 'night') {
    g.fillStyle = '#fff';
    for (let i = 0; i < 90; i++) { g.globalAlpha = 0.3 + ((i * 37) % 70) / 100; g.fillRect((i * 137) % W, (i * 71) % (h * 0.8), 2, 2); }
    g.globalAlpha = 1;
    const m = g.createRadialGradient(W * 0.8, h * 0.22, 10, W * 0.8, h * 0.22, 120);
    m.addColorStop(0, 'rgba(255,250,220,1)'); m.addColorStop(0.25, 'rgba(255,250,220,.9)'); m.addColorStop(0.3, 'rgba(255,240,200,.25)'); m.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = m; g.fillRect(W * 0.8 - 120, h * 0.22 - 120, 240, 240);
  } else {
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 5; i++) { const x = (i * 293) % W, y = 40 + (i * 53) % (h * 0.4); cloud(g, x, y, 90 + (i * 31) % 80); }
  }
}
function cloud(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath(); g.ellipse(x, y, r, r * 0.28, 0, 0, Math.PI * 2); g.ellipse(x + r * 0.5, y - r * 0.12, r * 0.6, r * 0.25, 0, 0, Math.PI * 2); g.fill();
}
/** 反り屋根の建物のシルエット */
function palaceRoof(g: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number, light: Light) {
  const wall = light === 'night' ? '#2a1418' : '#8a2a24';
  g.fillStyle = wall; g.fillRect(cx - w * 0.42, base - h * 0.55, w * 0.84, h * 0.55);
  // 柱
  g.fillStyle = light === 'night' ? '#3a1a1c' : '#a8322a';
  for (let i = 0; i <= 6; i++) g.fillRect(cx - w * 0.42 + (w * 0.84 * i) / 6 - 4, base - h * 0.55, 8, h * 0.55);
  // 窓の灯り
  if (light !== 'day') { g.fillStyle = 'rgba(255,190,90,.75)'; for (let i = 0; i < 6; i++) g.fillRect(cx - w * 0.42 + (w * 0.84 * i) / 6 + 14, base - h * 0.42, w * 0.84 / 6 - 28, h * 0.22); }
  // 屋根
  g.fillStyle = light === 'night' ? '#121418' : '#2c3a3a';
  g.beginPath();
  g.moveTo(cx - w * 0.6, base - h * 0.5);
  g.quadraticCurveTo(cx - w * 0.45, base - h * 0.62, cx - w * 0.3, base - h * 0.85);
  g.lineTo(cx + w * 0.3, base - h * 0.85);
  g.quadraticCurveTo(cx + w * 0.45, base - h * 0.62, cx + w * 0.6, base - h * 0.5);
  g.lineTo(cx + w * 0.42, base - h * 0.56); g.lineTo(cx - w * 0.42, base - h * 0.56); g.closePath(); g.fill();
  g.fillStyle = '#c9a227'; g.fillRect(cx - w * 0.3, base - h * 0.87, w * 0.6, 5);
}
function tree(g: CanvasRenderingContext2D, x: number, y: number, s: number, light: Light, blossom: string, rnd: () => number) {
  g.strokeStyle = '#3a2418'; g.lineWidth = s * 0.08; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - s * 0.1, y - s * 0.5, x + s * 0.05, y - s); g.stroke();
  g.lineWidth = s * 0.035;
  for (let i = 0; i < 5; i++) { const by = y - s * (0.45 + i * 0.12); g.beginPath(); g.moveTo(x, by); g.lineTo(x + (i % 2 ? 1 : -1) * s * (0.3 + rnd() * 0.2), by - s * 0.2); g.stroke(); }
  for (let i = 0; i < 70; i++) {
    g.fillStyle = blossom; g.globalAlpha = light === 'night' ? 0.45 : 0.85;
    g.beginPath(); g.arc(x + (rnd() - 0.5) * s * 0.9, y - s * (0.55 + rnd() * 0.55), s * (0.03 + rnd() * 0.04), 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}
function lantern(g: CanvasRenderingContext2D, x: number, y: number, s: number, light: Light) {
  g.strokeStyle = '#2a1a10'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y - s * 0.6); g.stroke();
  if (light !== 'day') {
    const glow = g.createRadialGradient(x, y, 0, x, y, s * 3);
    glow.addColorStop(0, 'rgba(255,170,70,.45)'); glow.addColorStop(1, 'rgba(255,170,70,0)');
    g.fillStyle = glow; g.fillRect(x - s * 3, y - s * 3, s * 6, s * 6);
  }
  g.fillStyle = lin(g, x - s * 0.5, 0, x + s * 0.5, 0, [[0, '#8a1010'], [0.5, light === 'day' ? '#d33a2a' : '#ff8a3a'], [1, '#8a1010']]);
  g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.62, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#c9a227'; g.fillRect(x - s * 0.3, y - s * 0.68, s * 0.6, s * 0.1); g.fillRect(x - s * 0.3, y + s * 0.58, s * 0.6, s * 0.1);
  g.fillStyle = '#c9a227'; g.fillRect(x - 2, y + s * 0.68, 4, s * 0.5);
}

function outdoor(g: CanvasRenderingContext2D, W: number, H: number, light: Light, rnd: () => number, corridor: boolean, facility: string | null) {
  const horizon = H * 0.55;
  sky(g, W, horizon + 40, light);
  // 遠山
  g.fillStyle = { day: '#8fa6b8', evening: '#7a5070', night: '#1a2238', dawn: '#8a8cb0' }[light];
  g.beginPath(); g.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 40) g.lineTo(x, horizon - 60 - Math.sin(x / 140) * 40 - Math.sin(x / 57) * 15);
  g.lineTo(W, horizon); g.closePath(); g.fill();
  palaceRoof(g, W * 0.3, horizon + 10, 420, 200, light);
  palaceRoof(g, W * 0.78, horizon + 20, 360, 170, light);
  // 塀
  g.fillStyle = light === 'night' ? '#3a3034' : '#d8cfc0'; g.fillRect(0, horizon + 10, W, 28);
  g.fillStyle = light === 'night' ? '#141418' : '#3a4646'; g.fillRect(0, horizon + 4, W, 10);
  // 地面（芝と石畳）
  g.fillStyle = lin(g, 0, horizon + 38, 0, H, light === 'night' ? [[0, '#14241c'], [1, '#0a120e']] : [[0, '#6f8f4e'], [1, '#3e5a2c']]);
  g.fillRect(0, horizon + 38, W, H);
  g.fillStyle = light === 'night' ? '#3a3a40' : '#c8bca8';
  g.beginPath(); g.moveTo(W * 0.42, horizon + 38); g.lineTo(W * 0.58, horizon + 38); g.lineTo(W * 0.8, H); g.lineTo(W * 0.2, H); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2;
  for (let i = 1; i < 9; i++) { const y = horizon + 38 + (H - horizon - 38) * (i / 9) ** 1.5; g.beginPath(); g.moveTo(W * 0.42 - (y - horizon) * 0.62, y); g.lineTo(W * 0.58 + (y - horizon) * 0.62, y); g.stroke(); }
  if (facility === 'pond' || facility === 'central_garden' || facility === 'pavilion') {
    g.fillStyle = light === 'night' ? '#16284a' : '#5d8fb0';
    g.beginPath(); g.ellipse(W * 0.16, H * 0.83, 230, 60, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(W * 0.08, H * 0.82, 160, 3);
  }
  tree(g, W * 0.08, horizon + 120, 300, light, '#f4b8c8', rnd);
  tree(g, W * 0.93, horizon + 140, 330, light, light === 'night' ? '#e0e8ff' : '#fff0f4', rnd);
  // 落ちる花びら
  g.fillStyle = 'rgba(255,190,210,.8)';
  for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 4, 2, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  if (corridor) {
    // 手前の回廊: 朱塗りの柱と梁、吊り灯籠
    g.fillStyle = lin(g, 0, 0, 0, 90, [[0, '#2a1410'], [1, '#6a1a16']]); g.fillRect(0, 0, W, 90);
    g.fillStyle = '#c9a227'; g.fillRect(0, 86, W, 6);
    for (const x of [60, W - 120]) {
      g.fillStyle = lin(g, x, 0, x + 60, 0, [[0, '#5a0e0e'], [0.4, '#b02a22'], [1, '#4a0a0a']]); g.fillRect(x, 0, 60, H);
      g.fillStyle = '#c9a227'; g.fillRect(x - 6, H - 60, 72, 14);
    }
    lantern(g, W * 0.33, 170, 40, light); lantern(g, W * 0.67, 170, 40, light);
    g.fillStyle = light === 'night' ? '#2a1a14' : '#7a4a2a'; g.fillRect(0, H - 46, W, 46);
    g.fillStyle = '#a8322a'; for (let x = 120; x < W - 120; x += 46) g.fillRect(x, H - 86, 8, 40);
    g.fillRect(120, H - 90, W - 240, 8);
  }
}

function indoor(g: CanvasRenderingContext2D, W: number, H: number, light: Light, rnd: () => number, theme: Theme) {
  const floorY = H * 0.68;
  // 奥の壁
  const wallTop = { hall: '#5a1e1a', stage: '#3a1018', bath: '#d8d0c0', kitchen: '#5a4a3a', treasury: '#2a1a10', study: '#4a2e1c', bedroom: '#4a1a24', stable: '#5a4630', garden: '', corridor: '' }[theme];
  g.fillStyle = lin(g, 0, 0, 0, floorY, theme === 'bath' ? [[0, '#c8c0b0'], [1, '#e8e0d0']] : [[0, '#1a0a0a'], [0.3, wallTop], [1, wallTop]]);
  g.fillRect(0, 0, W, floorY);
  // 格子窓（外の光）
  const win = { day: '#f4e8c4', evening: '#f2a060', night: '#1c2a5a', dawn: '#c8c0e0' }[light];
  if (theme !== 'treasury') {
    for (const x of theme === 'stage' ? [W * 0.12, W * 0.78] : [W * 0.2, W * 0.5 - 90, W * 0.7]) {
      g.fillStyle = win; g.fillRect(x, H * 0.16, 180, H * 0.32);
      g.strokeStyle = theme === 'bath' ? '#8a7a60' : '#3a1a10'; g.lineWidth = 5;
      for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(x + i * 30, H * 0.16); g.lineTo(x + i * 30, H * 0.48); g.stroke(); }
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(x, H * 0.16 + i * H * 0.04); g.lineTo(x + 180, H * 0.16 + i * H * 0.04); g.stroke(); }
      g.strokeStyle = '#c9a227'; g.lineWidth = 6; g.strokeRect(x - 4, H * 0.16 - 4, 188, H * 0.32 + 8);
      if (light === 'night') { g.fillStyle = 'rgba(255,250,220,.9)'; g.beginPath(); g.arc(x + 130, H * 0.24, 16, 0, Math.PI * 2); g.fill(); }
    }
  }
  // 柱と梁
  if (theme !== 'bath') {
    for (const x of [0, W - 70]) { g.fillStyle = lin(g, x, 0, x + 70, 0, [[0, '#4a0a0a'], [0.45, '#a8282a'], [1, '#3a0808']]); g.fillRect(x, 0, 70, floorY + 20); }
    g.fillStyle = lin(g, 0, 0, 0, 70, [[0, '#1a0806'], [1, '#5a1410']]); g.fillRect(0, 0, W, 70);
    g.fillStyle = '#c9a227'; g.fillRect(0, 66, W, 6);
    g.fillStyle = 'rgba(201,162,39,.5)'; for (let x = 40; x < W; x += 120) g.fillRect(x, 20, 70, 28);
  }
  // 床
  g.fillStyle = lin(g, 0, floorY, 0, H, theme === 'bath' ? [[0, '#b8b0a0'], [1, '#8a8274']] : theme === 'kitchen' || theme === 'stable' ? [[0, '#6a5a48'], [1, '#3a3024']] : [[0, '#5a3420'], [1, '#2a160c']]);
  g.fillRect(0, floorY, W, H - floorY);
  g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2;
  for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(W / 2 + i * 60, floorY); g.lineTo(W / 2 + i * 200, H); g.stroke(); }
  if (theme === 'hall' || theme === 'stage' || theme === 'bedroom') {
    // 絨毯
    g.fillStyle = '#7a1420';
    g.beginPath(); g.moveTo(W * 0.36, floorY); g.lineTo(W * 0.64, floorY); g.lineTo(W * 0.82, H); g.lineTo(W * 0.18, H); g.closePath(); g.fill();
    g.strokeStyle = '#c9a227'; g.lineWidth = 4; g.stroke();
  }
  // 種類ごとの調度
  switch (theme) {
    case 'stage': {
      g.fillStyle = '#4a1a10'; g.fillRect(W * 0.25, floorY - 30, W * 0.5, 36);
      g.fillStyle = '#c9a227'; g.fillRect(W * 0.25, floorY - 34, W * 0.5, 6);
      drapes(g, W, floorY, '#8a1020');
      break;
    }
    case 'bedroom': {
      const x = W * 0.5 - 220, y = floorY - 160;
      g.fillStyle = '#3a1408'; g.fillRect(x, y - 150, 440, 20); g.fillRect(x, y - 150, 16, 330); g.fillRect(x + 424, y - 150, 16, 330);
      g.fillStyle = '#e8d8c8'; g.fillRect(x + 16, y + 60, 408, 60);
      g.fillStyle = '#a8203a'; g.fillRect(x + 16, y + 90, 408, 70);
      g.fillStyle = 'rgba(240,200,210,.45)';
      g.beginPath(); g.moveTo(x, y - 130); g.quadraticCurveTo(x + 80, y + 40, x + 40, y + 180); g.lineTo(x, y + 180); g.fill();
      g.beginPath(); g.moveTo(x + 440, y - 130); g.quadraticCurveTo(x + 360, y + 40, x + 400, y + 180); g.lineTo(x + 440, y + 180); g.fill();
      break;
    }
    case 'bath': {
      g.fillStyle = lin(g, 0, floorY, 0, H, [[0, '#6aa8b8'], [1, '#3a7088']]);
      g.beginPath(); g.ellipse(W / 2, floorY + 110, W * 0.4, 90, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9a227'; g.lineWidth = 6; g.stroke();
      for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.ellipse(rnd() * W, floorY - rnd() * 260, 120, 40, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#d8b070'; for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(W * 0.2 + rnd() * W * 0.6, floorY + 60 + rnd() * 100, 6, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'kitchen': {
      g.fillStyle = '#4a3a2c'; g.fillRect(W * 0.62, floorY - 150, 300, 150);
      const f = g.createRadialGradient(W * 0.62 + 150, floorY - 60, 5, W * 0.62 + 150, floorY - 60, 120);
      f.addColorStop(0, 'rgba(255,200,80,1)'); f.addColorStop(0.3, 'rgba(255,110,30,.8)'); f.addColorStop(1, 'rgba(255,80,20,0)');
      g.fillStyle = f; g.fillRect(W * 0.62, floorY - 180, 300, 180);
      g.fillStyle = '#7a5030'; g.fillRect(80, floorY - 200, 330, 16); g.fillRect(80, floorY - 110, 330, 16);
      for (let i = 0; i < 6; i++) { g.fillStyle = ['#a86a3a', '#6a7a8a', '#c8a060'][i % 3]; g.beginPath(); g.ellipse(120 + i * 52, floorY - 230, 20, 30, 0, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'treasury': {
      for (let i = 0; i < 5; i++) {
        const x = 140 + i * 220, y = floorY - 70 + (i % 2) * 40;
        g.fillStyle = '#5a2a10'; g.fillRect(x, y, 150, 90); g.fillStyle = '#c9a227'; g.fillRect(x, y, 150, 10); g.fillRect(x + 66, y + 30, 18, 24);
        const gl = g.createRadialGradient(x + 75, y, 2, x + 75, y, 90); gl.addColorStop(0, 'rgba(255,220,120,.5)'); gl.addColorStop(1, 'rgba(255,220,120,0)');
        g.fillStyle = gl; g.fillRect(x - 20, y - 90, 190, 180);
      }
      break;
    }
    case 'study': {
      for (const x of [110, W - 410]) {
        g.fillStyle = '#3a200e'; g.fillRect(x, H * 0.12, 300, floorY - H * 0.12);
        for (let r = 0; r < 5; r++) for (let i = 0; i < 9; i++) { g.fillStyle = ['#d8c8a0', '#a83a2a', '#2a4a6a', '#c9a227'][(r + i) % 4]; g.fillRect(x + 14 + i * 31, H * 0.15 + r * 80, 22, 60); }
      }
      break;
    }
    case 'stable': {
      g.fillStyle = '#c8a860'; for (let i = 0; i < 60; i++) g.fillRect(rnd() * W, floorY + rnd() * (H - floorY), 30, 3);
      g.fillStyle = '#4a3220'; for (let x = 100; x < W; x += 260) g.fillRect(x, floorY - 140, 16, 160);
      g.fillRect(80, floorY - 100, W - 160, 14);
      break;
    }
    case 'hall': {
      g.fillStyle = '#3a1408'; g.fillRect(W * 0.5 - 200, floorY - 40, 400, 30); g.fillRect(W * 0.5 - 180, floorY - 10, 20, 40); g.fillRect(W * 0.5 + 160, floorY - 10, 20, 40);
      g.fillStyle = '#e8d8b8'; g.beginPath(); g.ellipse(W * 0.5 - 90, floorY - 52, 22, 12, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2e6b4f'; g.beginPath(); g.ellipse(W * 0.5 + 80, floorY - 56, 26, 30, 0, 0, Math.PI * 2); g.fill();
      drapes(g, W, floorY, '#6a1428');
      break;
    }
  }
  if (theme !== 'bath') { lantern(g, W * 0.3, 140, 34, light); lantern(g, W * 0.7, 140, 34, light); }
  // 室内の明るさ
  if (light === 'night') { g.fillStyle = 'rgba(30,10,0,.25)'; g.fillRect(0, 0, W, H); }
}
function drapes(g: CanvasRenderingContext2D, W: number, floorY: number, color: string) {
  for (const side of [0, 1]) {
    const x0 = side ? W - 70 : 70;
    const dir = side ? -1 : 1;
    g.fillStyle = color;
    g.beginPath(); g.moveTo(x0, 70); g.lineTo(x0 + dir * 170, 70); g.quadraticCurveTo(x0 + dir * 60, floorY * 0.6, x0 + dir * 40, floorY + 10); g.lineTo(x0, floorY + 10); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3;
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x0 + dir * i * 32, 72); g.quadraticCurveTo(x0 + dir * i * 14, floorY * 0.6, x0 + dir * i * 8, floorY + 10); g.stroke(); }
    g.fillStyle = '#c9a227'; g.fillRect(side ? x0 - 60 : x0 + 30, floorY * 0.55, 30, 10);
  }
}
