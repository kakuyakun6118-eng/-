// 邸宅の初期マップ定義（1タイル=32px、96×72タイル）
// 部屋は外周が壁、doors の位置が扉。屋外区画(outdoor)は壁なし。

export const MAP_W = 96;
export const MAP_H = 72;
export const TILE = 32;

export type Zone = '主人専用区画' | '交流・娯楽区画' | '居住区画' | '管理区画' | '屋外';

export interface Furniture { x: number; y: number; w: number; h: number; kind: FurnitureKind }
export type FurnitureKind = 'bed' | 'table' | 'shelf' | 'bath' | 'stage' | 'carpet' | 'stove' | 'chest' | 'flowerbed' | 'fountain' | 'stall' | 'desk' | 'wardrobe' | 'instrument';

export interface FacilityDef {
  id: string;
  name: string;
  zone: Zone;
  rect: { x: number; y: number; w: number; h: number }; // 壁込み（屋外は範囲）
  doors?: { x: number; y: number }[];
  outdoor?: boolean;
  floor?: 'wood' | 'marble' | 'stone' | 'tatami' | 'grass';
  furniture?: Furniture[];
  luxury: number; // 豪華さ 0-100
  bgm?: string;
  background?: string; // 背景画像ID
}

const R = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });

export const FACILITIES: FacilityDef[] = [
  // ── 主人専用区画（北） ──
  { id: 'study', name: '書斎', zone: '主人専用区画', rect: R(2, 2, 12, 10), doors: [{ x: 7, y: 11 }], floor: 'wood', luxury: 80,
    furniture: [{ x: 3, y: 3, w: 10, h: 1, kind: 'shelf' }, { x: 6, y: 6, w: 3, h: 2, kind: 'desk' }] },
  { id: 'master_bedroom', name: '主人の寝室', zone: '主人専用区画', rect: R(13, 2, 16, 10), doors: [{ x: 21, y: 11 }], floor: 'marble', luxury: 95,
    furniture: [{ x: 18, y: 3, w: 6, h: 4, kind: 'bed' }, { x: 15, y: 7, w: 3, h: 3, kind: 'carpet' }] },
  { id: 'private_bath', name: '専用浴室', zone: '主人専用区画', rect: R(28, 2, 10, 10), doors: [{ x: 32, y: 11 }], floor: 'marble', luxury: 90,
    furniture: [{ x: 30, y: 4, w: 6, h: 4, kind: 'bath' }] },
  { id: 'dressing_room', name: '衣装室', zone: '主人専用区画', rect: R(37, 2, 9, 10), doors: [{ x: 41, y: 11 }], floor: 'wood', luxury: 80,
    furniture: [{ x: 38, y: 3, w: 7, h: 1, kind: 'wardrobe' }] },
  { id: 'office', name: '執務室', zone: '主人専用区画', rect: R(45, 2, 12, 10), doors: [{ x: 50, y: 11 }], floor: 'wood', luxury: 80,
    furniture: [{ x: 49, y: 4, w: 4, h: 2, kind: 'desk' }, { x: 46, y: 3, w: 1, h: 7, kind: 'shelf' }] },
  { id: 'private_salon', name: '私的応接室', zone: '主人専用区画', rect: R(56, 2, 12, 10), doors: [{ x: 61, y: 11 }], floor: 'marble', luxury: 90,
    furniture: [{ x: 60, y: 5, w: 4, h: 2, kind: 'table' }, { x: 58, y: 4, w: 8, h: 4, kind: 'carpet' }] },
  { id: 'master_garden', name: '専用庭園', zone: '主人専用区画', rect: R(69, 2, 25, 10), outdoor: true, floor: 'grass', luxury: 90,
    furniture: [{ x: 74, y: 4, w: 3, h: 2, kind: 'flowerbed' }, { x: 84, y: 5, w: 4, h: 3, kind: 'flowerbed' }] },
  { id: 'north_corridor', name: '北回廊', zone: '屋外', rect: R(1, 12, 94, 2), outdoor: true, floor: 'stone', luxury: 60 },

  // ── 上位居住・管理 ──
  { id: 'wife_chamber', name: '正妻の居室', zone: '居住区画', rect: R(2, 14, 12, 9), doors: [{ x: 7, y: 14 }], floor: 'marble', luxury: 90,
    furniture: [{ x: 3, y: 18, w: 4, h: 3, kind: 'bed' }] },
  { id: 'consort_hall', name: '側室用居住棟', zone: '居住区画', rect: R(13, 14, 14, 9), doors: [{ x: 20, y: 14 }], floor: 'marble', luxury: 80,
    furniture: [{ x: 14, y: 19, w: 3, h: 2, kind: 'bed' }, { x: 23, y: 19, w: 3, h: 2, kind: 'bed' }] },
  { id: 'lover_hall', name: '恋人用居住棟', zone: '居住区画', rect: R(26, 14, 14, 9), doors: [{ x: 33, y: 14 }], floor: 'wood', luxury: 75,
    furniture: [{ x: 27, y: 19, w: 3, h: 2, kind: 'bed' }, { x: 36, y: 19, w: 3, h: 2, kind: 'bed' }] },
  { id: 'guest_hall', name: '客殿', zone: '居住区画', rect: R(39, 14, 14, 9), doors: [{ x: 46, y: 14 }], floor: 'wood', luxury: 70,
    furniture: [{ x: 44, y: 17, w: 4, h: 2, kind: 'table' }] },
  { id: 'treasury', name: '宝物庫', zone: '管理区画', rect: R(59, 14, 11, 9), doors: [{ x: 64, y: 14 }], floor: 'stone', luxury: 70,
    furniture: [{ x: 60, y: 16, w: 1, h: 6, kind: 'chest' }, { x: 68, y: 16, w: 1, h: 6, kind: 'chest' }, { x: 62, y: 20, w: 5, h: 1, kind: 'shelf' }] },
  { id: 'admin_office', name: '管理事務室', zone: '管理区画', rect: R(69, 14, 13, 9), doors: [{ x: 75, y: 14 }], floor: 'wood', luxury: 55,
    furniture: [{ x: 72, y: 17, w: 2, h: 2, kind: 'desk' }, { x: 77, y: 17, w: 2, h: 2, kind: 'desk' }, { x: 70, y: 21, w: 11, h: 1, kind: 'shelf' }] },
  { id: 'middle_corridor', name: '中回廊', zone: '屋外', rect: R(1, 23, 94, 2), outdoor: true, floor: 'stone', luxury: 60 },

  // ── 交流・娯楽区画 ──
  { id: 'banquet_hall', name: '宴会殿', zone: '交流・娯楽区画', rect: R(2, 25, 18, 10), doors: [{ x: 19, y: 29 }, { x: 10, y: 25 }], floor: 'marble', luxury: 90,
    furniture: [{ x: 5, y: 28, w: 10, h: 3, kind: 'table' }, { x: 3, y: 26, w: 4, h: 2, kind: 'stage' }] },
  { id: 'great_hall', name: '大広間', zone: '交流・娯楽区画', rect: R(2, 34, 18, 13), doors: [{ x: 19, y: 40 }, { x: 10, y: 46 }], floor: 'marble', luxury: 95,
    furniture: [{ x: 6, y: 37, w: 10, h: 6, kind: 'carpet' }] },
  { id: 'central_garden', name: '中央庭園', zone: '屋外', rect: R(20, 25, 50, 22), outdoor: true, floor: 'grass', luxury: 85,
    furniture: [
      { x: 44, y: 34, w: 3, h: 3, kind: 'fountain' },
      { x: 24, y: 41, w: 4, h: 2, kind: 'flowerbed' }, { x: 62, y: 41, w: 4, h: 2, kind: 'flowerbed' },
      { x: 36, y: 27, w: 3, h: 2, kind: 'flowerbed' }, { x: 51, y: 43, w: 3, h: 2, kind: 'flowerbed' },
    ] },
  { id: 'pond', name: '池', zone: '屋外', rect: R(27, 29, 11, 7), outdoor: true, floor: 'grass', luxury: 85 },
  { id: 'pavilion', name: '東屋', zone: '交流・娯楽区画', rect: R(55, 28, 8, 7), doors: [{ x: 55, y: 31 }, { x: 59, y: 34 }], floor: 'wood', luxury: 80,
    furniture: [{ x: 58, y: 30, w: 2, h: 2, kind: 'table' }] },
  { id: 'dance_hall', name: '舞踊殿', zone: '交流・娯楽区画', rect: R(70, 25, 14, 11), doors: [{ x: 70, y: 30 }, { x: 83, y: 30 }], floor: 'marble', luxury: 90,
    furniture: [{ x: 74, y: 27, w: 6, h: 3, kind: 'stage' }] },
  { id: 'music_room', name: '音楽室', zone: '交流・娯楽区画', rect: R(83, 25, 12, 11), doors: [{ x: 89, y: 25 }], floor: 'wood', luxury: 80,
    furniture: [{ x: 86, y: 27, w: 2, h: 2, kind: 'instrument' }, { x: 90, y: 27, w: 2, h: 2, kind: 'instrument' }] },
  { id: 'dining_hall', name: '晩餐室', zone: '交流・娯楽区画', rect: R(70, 35, 14, 12), doors: [{ x: 70, y: 41 }, { x: 76, y: 46 }], floor: 'marble', luxury: 85,
    furniture: [{ x: 73, y: 38, w: 8, h: 3, kind: 'table' }] },
  { id: 'great_bath', name: '大浴殿', zone: '交流・娯楽区画', rect: R(83, 35, 12, 12), doors: [{ x: 89, y: 46 }], floor: 'marble', luxury: 85,
    furniture: [{ x: 85, y: 37, w: 8, h: 5, kind: 'bath' }] },
  { id: 'south_corridor', name: '南回廊', zone: '屋外', rect: R(1, 47, 94, 2), outdoor: true, floor: 'stone', luxury: 60 },

  // ── 居住区画・管理区画（南） ──
  { id: 'head_maid_room', name: '侍女長の部屋', zone: '居住区画', rect: R(2, 49, 9, 7), doors: [{ x: 6, y: 49 }], floor: 'wood', luxury: 65,
    furniture: [{ x: 3, y: 52, w: 2, h: 3, kind: 'bed' }, { x: 7, y: 52, w: 2, h: 1, kind: 'desk' }] },
  { id: 'maid_room_east', name: '専属侍女の個室・東', zone: '居住区画', rect: R(10, 49, 7, 7), doors: [{ x: 13, y: 49 }], floor: 'wood', luxury: 60,
    furniture: [{ x: 11, y: 52, w: 2, h: 3, kind: 'bed' }] },
  { id: 'maid_room_west', name: '専属侍女の個室・西', zone: '居住区画', rect: R(16, 49, 7, 7), doors: [{ x: 19, y: 49 }], floor: 'wood', luxury: 60,
    furniture: [{ x: 17, y: 52, w: 2, h: 3, kind: 'bed' }] },
  { id: 'maid_room_south', name: '専属侍女の個室・南', zone: '居住区画', rect: R(22, 49, 7, 7), doors: [{ x: 25, y: 49 }], floor: 'wood', luxury: 60,
    furniture: [{ x: 23, y: 52, w: 2, h: 3, kind: 'bed' }] },
  { id: 'maid_quarters', name: '一般侍女居住棟', zone: '居住区画', rect: R(28, 49, 16, 7), doors: [{ x: 36, y: 49 }], floor: 'wood', luxury: 50,
    furniture: [{ x: 29, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 33, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 38, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 41, y: 53, w: 2, h: 2, kind: 'bed' }] },
  { id: 'dancer_quarters', name: '踊り子居住棟', zone: '居住区画', rect: R(43, 49, 16, 7), doors: [{ x: 51, y: 49 }], floor: 'wood', luxury: 55,
    furniture: [{ x: 44, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 48, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 53, y: 53, w: 2, h: 2, kind: 'bed' }, { x: 56, y: 53, w: 2, h: 2, kind: 'bed' }] },
  { id: 'kitchen', name: '厨房', zone: '管理区画', rect: R(62, 49, 12, 8), doors: [{ x: 67, y: 49 }], floor: 'stone', luxury: 45,
    furniture: [{ x: 63, y: 55, w: 6, h: 1, kind: 'stove' }, { x: 64, y: 52, w: 5, h: 2, kind: 'table' }] },
  { id: 'pantry', name: '食料庫', zone: '管理区画', rect: R(73, 49, 9, 8), doors: [{ x: 77, y: 49 }], floor: 'stone', luxury: 35,
    furniture: [{ x: 74, y: 52, w: 1, h: 4, kind: 'shelf' }, { x: 80, y: 52, w: 1, h: 4, kind: 'shelf' }] },
  { id: 'wardrobe_store', name: '衣装庫', zone: '管理区画', rect: R(81, 49, 13, 8), doors: [{ x: 87, y: 49 }], floor: 'wood', luxury: 50,
    furniture: [{ x: 82, y: 52, w: 1, h: 4, kind: 'wardrobe' }, { x: 92, y: 52, w: 1, h: 4, kind: 'wardrobe' }] },
  { id: 'servant_quarters', name: '使用人居住棟', zone: '居住区画', rect: R(2, 56, 32, 7), doors: [{ x: 17, y: 62 }], floor: 'wood', luxury: 40,
    furniture: Array.from({ length: 9 }, (_, i) => ({ x: 3 + i * 3 + (i > 4 ? 1 : 0), y: 57, w: 2, h: 2, kind: 'bed' as const })) },
  { id: 'stable', name: '馬屋', zone: '管理区画', rect: R(81, 57, 13, 7), doors: [{ x: 87, y: 63 }], floor: 'stone', luxury: 30,
    furniture: [{ x: 82, y: 58, w: 11, h: 1, kind: 'stall' }] },
  { id: 'south_yard', name: '南庭', zone: '屋外', rect: R(1, 63, 94, 8), outdoor: true, floor: 'grass', luxury: 60,
    furniture: [{ x: 30, y: 66, w: 4, h: 2, kind: 'flowerbed' }, { x: 62, y: 66, w: 4, h: 2, kind: 'flowerbed' }] },
  { id: 'main_gate', name: '正門', zone: '屋外', rect: R(45, 70, 6, 2), outdoor: true, floor: 'stone', luxury: 70 },
];

/** 池の水面（通行不可）。pond 区画の内側 */
export const WATER_RECTS = [R(28, 30, 9, 5)];

export const FACILITY_BY_ID = Object.fromEntries(FACILITIES.map((f) => [f.id, f]));

/** 人物データの居室名（「一般侍女居住棟・一号室」等）→ 施設ID */
export function facilityForRoomLabel(label: string): string {
  const exact = FACILITIES.find((f) => f.name === label);
  if (exact) return exact.id;
  const head = label.split('・')[0];
  const f = FACILITIES.find((x) => x.name === head);
  if (!f) throw new Error(`未定義の居室: ${label}`);
  return f.id;
}

/** 主人公の初期位置（主人の寝室の前の回廊。扉をふさがない位置） */
export const PLAYER_START = { x: 24, y: 13 };
