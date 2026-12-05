import { useSyncExternalStore } from 'react';
import type { GameState } from './types';

/**
 * ゲーム状態の唯一の正本。
 * シミュレーションは state を直接更新し、React への通知は emit() で行う。
 * Phaser は毎フレーム state を読むだけなので、画面間で状態がずれない。
 */
class GameStore {
  state: GameState | null = null;
  private version = 0;
  private listeners = new Set<() => void>();
  /** UI が開いている間は時間を止める（会話・メニューなど） */
  uiPauseReasons = new Set<string>();

  load(state: GameState) {
    this.state = state;
    this.emit();
  }
  clear() {
    this.state = null;
    this.emit();
  }
  emit() {
    this.version++;
    for (const l of this.listeners) l();
  }
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getVersion = () => this.version;

  setUiPause(reason: string, on: boolean) {
    if (on) this.uiPauseReasons.add(reason);
    else this.uiPauseReasons.delete(reason);
    this.emit();
  }
  get paused() {
    return !this.state || this.state.clock.speed === 0 || this.uiPauseReasons.size > 0;
  }
}

export const store = new GameStore();

/** React から状態を購読する（再描画のきっかけだけを受け取り、値は store.state から読む） */
export function useGame(): GameState | null {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store.state;
}

/** 入力（仮想ジョイスティック等）。ゲーム状態ではないので保存しない */
export const input = {
  joyX: 0,
  joyY: 0,
  talkRequested: false,
  inspectRequested: false,
  fastTravelTo: null as string | null,
};
