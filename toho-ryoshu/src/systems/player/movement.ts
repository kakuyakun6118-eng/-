// 主人公の移動と衝突判定（ピクセル座標、足元の当たり判定を壁・家具タイルと比較）
import type { Dir, GameState } from '../../core/types';
import { TILE } from '../../data/estate';
import type { EstateGrid } from '../estate/grid';
import { findPath } from '../pathfinding/astar';

export const PLAYER_SPEED = 130; // px/秒
const HALF_W = 9, FOOT_H = 10; // 足元の当たり判定（幅18×高さ10）

export function playerTile(state: GameState) {
  return { x: Math.floor(state.player.pos.x / TILE), y: Math.floor((state.player.pos.y - 1) / TILE) };
}

function boxFree(grid: EstateGrid, x: number, y: number, npcTiles?: Set<string>) {
  const xs = [x - HALF_W, x + HALF_W - 0.01], ys = [y - FOOT_H, y - 0.01];
  for (const px of xs)
    for (const py of ys) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      if (!grid.walkable(tx, ty)) return false;
      if (npcTiles?.has(`${tx},${ty}`)) return false;
    }
  return true;
}

/** 入力方向 (dx,dy: -1..1) に dtSec 移動。軸ごとに判定して壁沿いに滑る */
export function movePlayer(state: GameState, grid: EstateGrid, dx: number, dy: number, dtSec: number, npcTiles?: Set<string>) {
  const len = Math.hypot(dx, dy);
  if (len < 0.15) return false;
  const nx = dx / Math.max(1, len), ny = dy / Math.max(1, len);
  const p = state.player.pos;
  const step = PLAYER_SPEED * Math.min(dtSec, 0.1);
  // NPC と重なっている状態からは抜け出せるように、現在地がふさがっていれば NPC 判定を外す
  const npc = npcTiles && boxFree(grid, p.x, p.y, npcTiles) ? npcTiles : undefined;
  let moved = false;
  const tx = p.x + nx * step;
  if (boxFree(grid, tx, p.y, npc)) { p.x = tx; moved = true; }
  const ty = p.y + ny * step;
  if (boxFree(grid, p.x, ty, npc)) { p.y = ty; moved = true; }
  const dir: Dir = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : ny > 0 ? 'down' : 'up';
  state.player.dir = dir;
  return moved;
}

/** タップした地点へ経路を設定 */
export function setPlayerDestination(state: GameState, grid: EstateGrid, tile: { x: number; y: number }) {
  // 壁や家具をタップした場合は、近くの歩ける場所を目的地にする（指で正確に狙えないため）
  if (!grid.walkable(tile.x, tile.y)) {
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const q = { x: tile.x + dx, y: tile.y + dy };
        const d = Math.hypot(dx, dy);
        if (grid.walkable(q.x, q.y) && d < bd) { bd = d; best = q; }
      }
    if (!best) return false;
    tile = best;
  }
  const path = findPath(grid.w, grid.h, grid.walkable, playerTile(state), tile);
  state.player.path = path ?? [];
  return !!path;
}

/** 経路に沿って移動。到着したら true */
export function followPath(state: GameState, grid: EstateGrid, dtSec: number) {
  const path = state.player.path;
  if (!path.length) return true;
  const target = path[0];
  const cx = target.x * TILE + TILE / 2, cy = target.y * TILE + TILE - 6;
  const p = state.player.pos;
  const dx = cx - p.x, dy = cy - p.y;
  const dist = Math.hypot(dx, dy);
  const step = PLAYER_SPEED * Math.min(dtSec, 0.1);
  if (dist <= step) {
    p.x = cx; p.y = cy;
    path.shift();
  } else {
    p.x += (dx / dist) * step;
    p.y += (dy / dist) * step;
  }
  state.player.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  void grid;
  return !path.length;
}

/** 施設への高速移動（主人公のみ）。施設の扉の内側に移る */
export function fastTravel(state: GameState, grid: EstateGrid, facilityId: string) {
  const floor = grid.floorTiles(facilityId);
  if (!floor.length) return false;
  const door = grid.doorTiles.find((d) => d.facility === facilityId);
  let best = floor[Math.floor(floor.length / 2)];
  if (door) best = floor.reduce((a, b) => (Math.hypot(b.x - door.x, b.y - door.y) < Math.hypot(a.x - door.x, a.y - door.y) ? b : a));
  state.player.pos = { x: best.x * TILE + TILE / 2, y: best.y * TILE + TILE - 6 };
  state.player.path = [];
  return true;
}

/** 主人公の正面〜周囲で最も近い人物（会話対象） */
export function nearestCharacter(state: GameState, maxDist = TILE * 1.6) {
  let best: string | null = null, bd = Infinity;
  for (const id of state.order) {
    const t = state.characters[id].position.tile;
    const d = Math.hypot(t.x * TILE + TILE / 2 - state.player.pos.x, t.y * TILE + TILE - 6 - state.player.pos.y);
    if (d < bd && d <= maxDist) { bd = d; best = id; }
  }
  return best;
}
