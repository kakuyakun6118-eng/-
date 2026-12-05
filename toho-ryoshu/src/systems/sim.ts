// シミュレーションの進行（Phaser 非依存）。時間・NPC・感情・財産・誕生日をまとめて進める。
import type { GameState } from '../core/types';
import { TILE } from '../data/estate';
import { settleDay } from './finance/finance';
import { addJournal, notify, remember } from './journal';
import { hourlyEmotion, updateNpcs } from './npc/behavior';
import { formatDate, isBirthday } from './time/clock';

/** 1回の呼び出しで進める最大ゲーム分（タブ復帰時の暴走防止） */
const MAX_STEP_MIN = 30;

/**
 * 現実の経過秒 dtSec だけ進める。戻り値: 何か通知すべき変化があったか（React 再描画の目安）
 */
export function advance(state: GameState, dtSec: number, paused: boolean): boolean {
  if (paused || state.clock.speed === 0) return false;
  let remain = Math.min(dtSec * state.clock.speed, MAX_STEP_MIN);
  let changed = false;
  const playerTile = { x: Math.floor(state.player.pos.x / TILE), y: Math.floor((state.player.pos.y - 1) / TILE) };
  const blocked = (x: number, y: number) => x === playerTile.x && y === playerTile.y;
  // 細かく刻んで進める（早送りでも壁抜けや施設の取り違えが起きないように）
  while (remain > 0) {
    const dt = Math.min(remain, 0.25);
    remain -= dt;
    const before = state.clock.minute;
    state.clock.minute += dt;
    updateNpcs(state, dt, blocked);
    if (Math.floor(before / 60) !== Math.floor(state.clock.minute / 60)) {
      hourlyEmotion(state);
      changed = true;
    }
    if (state.clock.minute >= 1440) {
      state.clock.minute -= 1440;
      onNewDay(state);
      changed = true;
    }
    if (Math.floor(before) !== Math.floor(state.clock.minute)) changed = true;
  }
  return changed;
}

export function onNewDay(state: GameState) {
  settleDay(state, state.clock.day);
  state.clock.day += 1;
  const day = state.clock.day;
  for (const id of state.order) {
    const c = state.characters[id];
    if (isBirthday(c.birthday, day)) {
      if (state.ageMode === 'aging') c.age += 1;
      remember(state, c, '誕生日', `${formatDate(day)}、${c.age}歳の誕生日を迎えた`, 70, ['誕生日']);
      notify(state, `本日は${c.name}の誕生日です`);
      addJournal(state, `${c.name}の誕生日。${state.ageMode === 'aging' ? `${c.age}歳になった。` : ''}`, '誕生日');
    }
  }
  if (isBirthday(state.player.birthday, day) && state.ageMode === 'aging') {
    state.player.age += 1;
    addJournal(state, `ご自身の誕生日。${state.player.age}歳となられた。`, '誕生日');
  }
}

/** 年齢モードの切り替え。年齢は巻き戻さない */
export function setAgeMode(state: GameState, mode: 'fixed' | 'aging') {
  if (state.ageMode === mode) return;
  state.ageMode = mode;
  addJournal(state, `年齢の扱いを「${mode === 'aging' ? '年齢進行' : '年齢固定'}」に変更した。`, '設定');
}

/** 恋愛対象の年齢判定（すべての恋愛処理の入口で使う） */
export const isAdult = (age: number) => age >= 18;
