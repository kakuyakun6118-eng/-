import { FACILITIES, MAP_H, MAP_W, WATER_RECTS, type FacilityDef, type FurnitureKind } from '../../data/estate';

export const enum T {
  Grass = 0, Stone = 1, Wood = 2, Marble = 3, Wall = 4, Door = 5, Water = 6, Furniture = 7, Gate = 8, Tatami = 9,
}

export interface EstateGrid {
  w: number; h: number;
  tiles: Uint8Array; // T
  facility: Int16Array; // FACILITIES のインデックス、-1 は区画外の小道
  furniture: (FurnitureKind | null)[];
  walkable(x: number, y: number): boolean;
  facilityAt(x: number, y: number): FacilityDef | null;
  /** 施設内の歩ける床タイル（扉は除く） */
  floorTiles(facilityId: string): { x: number; y: number }[];
  doorTiles: { x: number; y: number; facility: string }[];
}

const FLOOR: Record<string, T> = { grass: T.Grass, stone: T.Stone, wood: T.Wood, marble: T.Marble, tatami: T.Tatami };

export function buildEstateGrid(): EstateGrid {
  const w = MAP_W, h = MAP_H;
  const tiles = new Uint8Array(w * h).fill(T.Grass);
  const facility = new Int16Array(w * h).fill(-1);
  const furniture: (FurnitureKind | null)[] = new Array(w * h).fill(null);
  const idx = (x: number, y: number) => y * w + x;
  const doorTiles: EstateGrid['doorTiles'] = [];

  // 屋外区画 → 部屋 の順に塗る（部屋が上書き）
  const ordered = FACILITIES.map((f, i) => ({ f, i })).sort((a, b) => Number(!!b.f.outdoor) - Number(!!a.f.outdoor));
  for (const { f, i } of ordered) {
    const { x, y, w: rw, h: rh } = f.rect;
    for (let yy = y; yy < y + rh; yy++)
      for (let xx = x; xx < x + rw; xx++) {
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = idx(xx, yy);
        if (f.outdoor) {
          // 池は中央庭園の中に重ねる区画なので、床は変えず区画だけ設定
          if (f.id !== 'pond') tiles[k] = FLOOR[f.floor ?? 'grass'];
          facility[k] = i;
          continue;
        }
        const edge = xx === x || yy === y || xx === x + rw - 1 || yy === y + rh - 1;
        if (edge) {
          // 隣の部屋と共有する壁は、どちらかの扉なら扉のまま
          if (tiles[k] !== T.Door) tiles[k] = T.Wall;
        } else {
          tiles[k] = FLOOR[f.floor ?? 'wood'];
          facility[k] = i;
        }
      }
    for (const d of f.doors ?? []) {
      tiles[idx(d.x, d.y)] = T.Door;
      facility[idx(d.x, d.y)] = i;
      doorTiles.push({ ...d, facility: f.id });
    }
  }
  for (const r of WATER_RECTS)
    for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) tiles[idx(xx, yy)] = T.Water;
  for (const f of FACILITIES)
    for (const fu of f.furniture ?? [])
      for (let yy = fu.y; yy < fu.y + fu.h; yy++)
        for (let xx = fu.x; xx < fu.x + fu.w; xx++) {
          // 絨毯は通行可（床として扱い、描画のみ）
          furniture[idx(xx, yy)] = fu.kind;
          if (fu.kind !== 'carpet') tiles[idx(xx, yy)] = T.Furniture;
        }
  // 外周の塀と正門
  for (let x = 0; x < w; x++) { tiles[idx(x, 0)] = T.Wall; tiles[idx(x, h - 1)] = T.Wall; }
  for (let y = 0; y < h; y++) { tiles[idx(0, y)] = T.Wall; tiles[idx(w - 1, y)] = T.Wall; }
  const gate = FACILITIES.findIndex((f) => f.id === 'main_gate');
  for (let x = 46; x <= 49; x++) { tiles[idx(x, h - 1)] = T.Gate; facility[idx(x, h - 1)] = gate; }

  const walkable = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const t = tiles[idx(x, y)];
    return t === T.Grass || t === T.Stone || t === T.Wood || t === T.Marble || t === T.Door || t === T.Tatami || t === T.Gate;
  };
  const floorCache = new Map<string, { x: number; y: number }[]>();
  return {
    w, h, tiles, facility, furniture, doorTiles, walkable,
    facilityAt(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      const i = facility[idx(x, y)];
      return i >= 0 ? FACILITIES[i] : null;
    },
    floorTiles(facilityId) {
      let list = floorCache.get(facilityId);
      if (!list) {
        const fi = FACILITIES.findIndex((f) => f.id === facilityId);
        list = [];
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++)
            if (facility[idx(x, y)] === fi && walkable(x, y) && tiles[idx(x, y)] !== T.Door && tiles[idx(x, y)] !== T.Gate) list.push({ x, y });
        floorCache.set(facilityId, list);
      }
      return list;
    },
  };
}

let shared: EstateGrid | null = null;
export function estateGrid(): EstateGrid {
  return (shared ??= buildEstateGrid());
}
