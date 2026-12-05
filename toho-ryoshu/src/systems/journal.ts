import type { Character, GameState } from '../core/types';

export function addJournal(state: GameState, text: string, tag = '出来事') {
  state.journal.push({ day: state.clock.day, minute: state.clock.minute, text, tag });
  if (state.journal.length > 500) state.journal.splice(0, state.journal.length - 500);
}

export function notify(state: GameState, text: string) {
  state.notices.push({ id: state.seq++, text, day: state.clock.day, minute: state.clock.minute });
  if (state.notices.length > 30) state.notices.splice(0, state.notices.length - 30);
}

/** 長期記憶に残す（重要な出来事） */
export function remember(state: GameState, c: Character, kind: string, text: string, importance = 80, tags: string[] = []) {
  const entry = { id: `M${state.seq++}`, day: state.clock.day, minute: state.clock.minute, kind, importance, text, tags };
  if (importance >= 60) c.memory.longTerm.push(entry);
  else {
    c.memory.shortTerm.push(entry);
    if (c.memory.shortTerm.length > 40) c.memory.shortTerm.shift();
  }
  return entry;
}
