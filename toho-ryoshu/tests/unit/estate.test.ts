import { describe, expect, it } from 'vitest';
import { FACILITIES, PLAYER_START, TILE } from '../../src/data/estate';
import { estateGrid, T } from '../../src/systems/estate/grid';
import { findPath } from '../../src/systems/pathfinding/astar';
import { movePlayer } from '../../src/systems/player/movement';
import { setup } from './helpers';

const g = estateGrid();

describe('邸宅マップ', () => {
  it('すべての施設に主人公の初期位置から歩いて行ける（扉を通る）', () => {
    for (const f of FACILITIES) {
      const floor = g.floorTiles(f.id);
      expect(floor.length, f.name).toBeGreaterThan(0);
      const path = findPath(g.w, g.h, g.walkable, PLAYER_START, floor[0]);
      expect(path, `${f.name}へ行けない`).not.toBeNull();
    }
  });
  it('部屋の外周は扉以外は壁で、扉は通れる', () => {
    const bed = FACILITIES.find((f) => f.id === 'master_bedroom')!;
    const { x, y, w } = bed.rect;
    let doors = 0;
    for (let xx = x; xx < x + w; xx++) {
      const t = g.tiles[y * g.w + xx];
      expect([T.Wall, T.Door]).toContain(t);
      if (t === T.Door) doors++;
    }
    const bottom = y + bed.rect.h - 1;
    for (let xx = x; xx < x + w; xx++) if (g.tiles[bottom * g.w + xx] === T.Door) doors++;
    expect(doors).toBe(1);
    expect(g.walkable(21, 11)).toBe(true);
    expect(g.walkable(20, 11)).toBe(false);
  });
  it('寝室から北回廊へ出る経路は必ず扉を通る', () => {
    const path = findPath(g.w, g.h, g.walkable, { x: 21, y: 8 }, { x: 10, y: 12 })!;
    expect(path.some((p) => g.tiles[p.y * g.w + p.x] === T.Door)).toBe(true);
  });
  it('主人公は壁と家具を通り抜けない', () => {
    const s = setup();
    // 回廊から寝室の壁(y=11)に向かって上へ歩き続ける（扉のない位置 x=16）
    s.player.pos = { x: 16 * TILE + 16, y: 13 * TILE + 26 };
    for (let i = 0; i < 100; i++) movePlayer(s, g, 0, -1, 0.05);
    expect(Math.floor((s.player.pos.y - 10) / TILE)).toBeGreaterThanOrEqual(12);
    // 寝台（家具）にも入れない
    s.player.pos = { x: 21 * TILE + 16, y: 9 * TILE + 26 };
    for (let i = 0; i < 100; i++) movePlayer(s, g, 0, -1, 0.05);
    expect(Math.floor((s.player.pos.y - 10) / TILE)).toBeGreaterThanOrEqual(7);
  });
  it('主人公は扉から部屋に入れる', () => {
    const s = setup();
    s.player.pos = { x: 21 * TILE + 16, y: 12 * TILE + 26 };
    for (let i = 0; i < 60; i++) movePlayer(s, g, 0, -1, 0.05);
    expect(g.facilityAt(Math.floor(s.player.pos.x / TILE), Math.floor((s.player.pos.y - 1) / TILE))?.id).toBe('master_bedroom');
  });
});

describe('タップ移動', () => {
  it('壁をタップすると近くの歩ける場所へ向かう', async () => {
    const { setPlayerDestination } = await import('../../src/systems/player/movement');
    const s = setup();
    expect(setPlayerDestination(s, g, { x: 27, y: 14 })).toBe(true);
    const last = s.player.path[s.player.path.length - 1];
    expect(g.walkable(last.x, last.y)).toBe(true);
    expect(Math.abs(last.x - 27) + Math.abs(last.y - 14)).toBeLessThanOrEqual(2);
  });
});
