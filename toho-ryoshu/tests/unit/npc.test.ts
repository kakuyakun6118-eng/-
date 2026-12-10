import { describe, expect, it } from 'vitest';
import { estateGrid } from '../../src/systems/estate/grid';
import { advance } from '../../src/systems/sim';
import { setup } from './helpers';

const g = estateGrid();

describe('女性たちの自律行動', () => {
  it('2日間、全員が常に1か所にだけ存在し、壁の中に入らず、1歩ずつ移動する', () => {
    const s = setup();
    let prev = Object.fromEntries(s.order.map((id) => [id, { ...s.characters[id].position.tile }]));
    const visited = new Map<string, Set<string>>();
    for (let i = 0; i < 2 * 1440 * 4; i++) {
      advance(s, 0.25, false);
      const stopped = new Map<string, string>();
      for (const id of s.order) {
        const p = s.characters[id].position;
        expect(g.walkable(p.tile.x, p.tile.y), `${id} が通れない場所にいる`).toBe(true);
        const d = Math.abs(p.tile.x - prev[id].x) + Math.abs(p.tile.y - prev[id].y);
        expect(d, `${id} が瞬間移動した`).toBeLessThanOrEqual(1);
        prev[id] = { ...p.tile };
        if (!p.path.length) {
          const key = `${p.tile.x},${p.tile.y}`;
          expect(stopped.get(key), `${id} と ${stopped.get(key)} が同じ場所に立ち止まっている`).toBeUndefined();
          stopped.set(key, id);
        }
        if (p.facility) (visited.get(id) ?? visited.set(id, new Set()).get(id)!).add(p.facility);
      }
    }
    // 全員がいくつもの場所を行き来している
    for (const id of s.order) expect(visited.get(id)!.size, id).toBeGreaterThanOrEqual(3);
  }, 30_000);
  it('深夜には全員が自室で就寝している', () => {
    const s = setup();
    while (!(s.clock.day === 1 && s.clock.minute >= 2 * 60)) advance(s, 1, false);
    for (const id of s.order) {
      const c = s.characters[id];
      expect(c.position.activity).toBe('就寝');
      expect(c.position.facility, c.name).toBe(c.room);
    }
  });
  it('昼間は職務に応じた場所で働く（料理係は厨房、宝物庫管理係は宝物庫）', () => {
    const s = setup();
    while (s.clock.minute < 10 * 60) advance(s, 1, false);
    const atWork = (id: string, fac: string[]) => {
      const p = s.characters[id].position;
      return fac.includes(p.target!) || fac.includes(p.facility!);
    };
    expect(atWork('C021', ['treasury'])).toBe(true);
    expect(atWork('C015', ['stable'])).toBe(true);
  });
  it('一時停止中は時間もNPCも進まない', () => {
    const s = setup();
    const before = JSON.stringify(s.characters.C001.position);
    const m = s.clock.minute;
    advance(s, 10, true);
    expect(s.clock.minute).toBe(m);
    expect(JSON.stringify(s.characters.C001.position)).toBe(before);
  });
});
