// 女性たちの自律行動。予定（時間帯・職務・性格・疲労）から行動と行き先を決め、
// グリッド上を実際に歩いて移動する。1人につき位置は常に1つ。
import type { ActivityId, Character, GameState } from '../../core/types';
import { JOB_BY_ID } from '../../data/jobs';
import { LEISURE_BIAS } from '../../data/personalities';
import { estateGrid } from '../estate/grid';
import { findPath } from '../pathfinding/astar';
import { absoluteMinute } from '../time/clock';

/** 歩行速度（タイル/ゲーム分）。通常速度で毎秒3タイル */
export const NPC_SPEED = 3;

export interface Plan { activity: ActivityId; facility: string; stay: number /* ゲーム分 */ }

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** 決定的な疑似乱数（同じ人物・同じ時刻なら同じ選択 → テストで再現可能） */
const pick = <T,>(arr: T[], seed: string) => arr[hash(seed) % arr.length];

function workFacility(c: Character, seed: string) {
  if (c.assignedFacility) return c.assignedFacility;
  const facs = c.jobs.flatMap((j) => JOB_BY_ID[j]?.facilities ?? []);
  return facs.length ? pick(facs, seed) : 'great_hall';
}

function leisure(c: Character, seed: string): Plan {
  const weights: Record<string, number> = { 散歩: 2, 休息: 1, 読書: 1, 談笑: 2, 練習: 0 };
  for (const p of [c.personality.main, ...c.personality.sub]) for (const [k, v] of Object.entries(LEISURE_BIAS[p] ?? {})) weights[k] += v!;
  if (c.emotion.fatigue > 60) weights['休息'] += 4;
  if (c.jobs.some((j) => JOB_BY_ID[j]?.practice)) weights['練習'] += 2;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = hash(seed) % total;
  let choice = '散歩';
  for (const [k, v] of Object.entries(weights)) { if (r < v) { choice = k; break; } r -= v; }
  switch (choice) {
    case '休息': return { activity: '休息', facility: c.room, stay: 40 };
    case '読書': return { activity: '読書', facility: pick([c.room, 'pavilion', 'guest_hall'], seed + 'r'), stay: 50 };
    case '談笑': return { activity: '談笑', facility: pick(['pavilion', 'great_hall', 'central_garden', 'south_yard'], seed + 't'), stay: 40 };
    case '練習': {
      const pr = c.jobs.map((j) => JOB_BY_ID[j]?.practice).find(Boolean) ?? '舞踊の練習';
      return { activity: pr, facility: pr === '舞踊の練習' ? 'dance_hall' : 'music_room', stay: 50 };
    }
    default: return { activity: '散歩', facility: pick(['central_garden', 'south_yard', 'middle_corridor'], seed + 'w'), stay: 30 };
  }
}

/** その時刻にその人物がすべきこと */
export function planFor(c: Character, day: number, minute: number): Plan {
  const h = minute / 60;
  const seed = `${c.id}:${day}:${Math.floor(minute / 30)}`;
  const evening = c.jobs.some((j) => JOB_BY_ID[j]?.evening);
  const upper = c.jobs.some((j) => j === '侍女長' || j === '専属侍女' || j === '踊り子');
  const meal = upper ? 'dining_hall' : 'kitchen';
  if (h < 6 || h >= 22.5) return { activity: '就寝', facility: c.room, stay: 60 };
  if (h < 6.75) return { activity: h < 6.3 ? '起床' : '着替え', facility: c.room, stay: 20 };
  if (h < 7.75) return { activity: '食事', facility: meal, stay: 45 };
  if (h < 12) return workOrPractice(c, seed);
  if (h < 13) return { activity: '食事', facility: meal, stay: 50 };
  if (h < 17) return workOrPractice(c, seed);
  if (h < 19) return leisure(c, seed);
  if (h < 21) return evening ? { activity: '職務', facility: c.jobs.includes('料理係') ? 'kitchen' : 'dining_hall', stay: 40 } : leisure(c, seed + 'e');
  if (h < 21.75) return { activity: '入浴', facility: 'great_bath', stay: 40 };
  return { activity: '休息', facility: c.room, stay: 40 };
}

function workOrPractice(c: Character, seed: string): Plan {
  const practice = c.jobs.map((j) => JOB_BY_ID[j]?.practice).find(Boolean);
  if (practice && hash(seed + 'p') % 3 === 0) return { activity: practice, facility: practice === '舞踊の練習' ? 'dance_hall' : 'music_room', stay: 45 };
  return { activity: '職務', facility: workFacility(c, seed), stay: 45 };
}

/** NPC を dtMin ゲーム分だけ進める */
export function updateNpcs(state: GameState, dtMin: number, isBlocked?: (x: number, y: number) => boolean) {
  const grid = estateGrid();
  const now = absoluteMinute(state.clock.day, state.clock.minute);
  // 目的地として予約済みのタイル（同じ場所に2人が立ち止まらないように）
  const reserved = new Set<string>();
  for (const id of state.order) {
    const p = state.characters[id].position;
    const end = p.path.length ? p.path[p.path.length - 1] : p.tile;
    reserved.add(`${end.x},${end.y}`);
  }
  /** 施設内の空いている床を目的地にして経路を設定する */
  const goTo = (id: string, facility: string, avoid?: (x: number, y: number) => boolean) => {
    const pos = state.characters[id].position;
    const floor = grid.floorTiles(facility);
    const start = hash(`${id}:${now}`) % Math.max(1, floor.length);
    for (let i = 0; i < floor.length; i++) {
      const t = floor[(start + i * 7) % floor.length];
      if (reserved.has(`${t.x},${t.y}`) || avoid?.(t.x, t.y)) continue;
      const path = findPath(grid.w, grid.h, avoid ? (x, y) => grid.walkable(x, y) && !avoid(x, y) : grid.walkable, pos.tile, t);
      if (!path) return false;
      const end = pos.path.length ? pos.path[pos.path.length - 1] : pos.tile;
      reserved.delete(`${end.x},${end.y}`);
      reserved.add(`${t.x},${t.y}`);
      pos.path = path;
      pos.progress = 0;
      return true;
    }
    return false;
  };
  for (const id of state.order) {
    const c = state.characters[id];
    const pos = c.position;
    if (!pos.path.length && now >= pos.waitUntil) {
      const plan = planFor(c, state.clock.day, state.clock.minute);
      const here = grid.facilityAt(pos.tile.x, pos.tile.y);
      const sameActivity = plan.activity === pos.activity && here?.id === plan.facility;
      // 職務・散歩などは同じ施設内でも時々歩き回る
      const wander = sameActivity && (plan.activity === '職務' || plan.activity === '散歩' || plan.activity === '談笑');
      if (!sameActivity || wander) goTo(id, plan.facility);
      pos.activity = plan.activity;
      pos.target = plan.facility;
      pos.waitUntil = now + (wander ? plan.stay : Math.min(plan.stay, 30));
    }
    // 移動
    if (pos.path.length) {
      pos.progress += NPC_SPEED * dtMin;
      while (pos.progress >= 1 && pos.path.length) {
        const next = pos.path[0];
        if (isBlocked?.(next.x, next.y)) {
          // 主人公が立っていれば少し待ち、それでも動かなければ迂回する
          pos.progress = 0.99;
          pos.blockedMin = (pos.blockedMin ?? 0) + dtMin;
          if (pos.blockedMin > 2) {
            // 今の予定の場所へ、主人公を避けて行き直す。道がなければ（扉の前に立たれている等）諦めて別の行動へ
            pos.blockedMin = 0;
            const plan = planFor(c, state.clock.day, state.clock.minute);
            const old = pos.path;
            pos.path = [];
            if (!goTo(id, plan.facility, isBlocked)) {
              const someoneHere = state.order.some((o) => o !== id && !state.characters[o].position.path.length
                && state.characters[o].position.tile.x === pos.tile.x && state.characters[o].position.tile.y === pos.tile.y);
              if (someoneHere) { pos.path = old; pos.blockedMin = -8; } // 10分後にもう一度
              else { pos.waitUntil = now + 10; pos.progress = 0; }
            } else pos.target = plan.facility;
          }
          break;
        }
        pos.blockedMin = 0;
        pos.progress -= 1;
        pos.dir = next.x > pos.tile.x ? 'right' : next.x < pos.tile.x ? 'left' : next.y > pos.tile.y ? 'down' : 'up';
        pos.tile = { x: next.x, y: next.y };
        pos.path.shift();
        pos.facility = grid.facilityAt(next.x, next.y)?.id ?? null;
      }
      if (!pos.path.length) pos.progress = 0;
    }
  }
}

/** 1時間ごとの感情の変化（Phase 1 は疲労・ストレス・幸福の基本のみ） */
export function hourlyEmotion(state: GameState) {
  for (const id of state.order) {
    const c = state.characters[id];
    const e = c.emotion;
    const a = c.position.activity;
    const clamp = (v: number) => Math.max(0, Math.min(100, v));
    if (a === '職務' || a === '舞踊の練習' || a === '音楽の練習') e.fatigue = clamp(e.fatigue + 3);
    else if (a === '就寝') e.fatigue = clamp(e.fatigue - 7);
    else if (a === '休息' || a === '入浴') e.fatigue = clamp(e.fatigue - 3);
    const roomLux = state.estate.luxury[c.room] ?? 50;
    const base = 45 + roomLux * 0.2 + (c.legalStatus === '奴隷' ? -5 : 5) - e.fatigue * 0.1 - e.stress * 0.1;
    e.happiness = clamp(e.happiness + (base - e.happiness) * 0.05);
    e.stress = clamp(e.stress + (e.fatigue > 70 ? 1 : -0.5));
  }
}
