// セーブ・ロード: IndexedDB（オートセーブ＋手動5枠＋直前のオートセーブの控え）と、ファイル書き出し・読み込み。
// 版番号による移行と、チェックサムによる破損検出を行う。
import type { GameState } from '../../core/types';
import { SAVE_VERSION } from '../newGame';
import { formatDate, formatTime } from '../time/clock';

export type SlotId = 'auto' | 'auto_prev' | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5';
export const MANUAL_SLOTS: SlotId[] = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5'];

export interface SaveEnvelope {
  format: 'toho-ryoshu-save';
  version: number;
  savedAt: string;
  summary: string;
  checksum: string;
  state: GameState;
}

export function checksum(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function summarize(state: GameState) {
  const p = state.player;
  return `${p.familyName} ${p.givenName}／${formatDate(state.clock.day)} ${formatTime(state.clock.minute)}／金貨${Math.floor(state.finance.gold).toLocaleString()}枚`;
}

export function toEnvelope(state: GameState): SaveEnvelope {
  const stateJson = JSON.stringify(state);
  // その瞬間の写しを保存する。元の state を渡すと、IndexedDB への書き込みを待つ間にゲームが進んで
  // 中身がチェックサムと食い違い、「破損」と判定されてしまう（v0.1.0 の不具合）
  return { format: 'toho-ryoshu-save', version: state.version, savedAt: new Date().toISOString(), summary: summarize(state), checksum: checksum(stateJson), state: JSON.parse(stateJson) };
}

/** 旧版からの移行。版ごとに関数を足していく（例: 1→2） */
const MIGRATIONS: Record<number, (s: any) => any> = {
  // 0: 試作版（版番号なし）→ 1
  0: (s) => ({ ...s, version: 1, flags: s.flags ?? {}, album: s.album ?? [], notices: s.notices ?? [] }),
};

export class SaveError extends Error {}

/** 封筒を検証して GameState を取り出す。破損・未知の形式は SaveError */
export function fromEnvelope(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') throw new SaveError('セーブデータの形式が正しくありません');
  const env = raw as Partial<SaveEnvelope>;
  if (env.format !== 'toho-ryoshu-save' || !env.state) throw new SaveError('このゲームのセーブデータではありません');
  if (env.checksum && checksum(JSON.stringify(env.state)) !== env.checksum) throw new SaveError('セーブデータが破損しています（チェックサム不一致）');
  let s: any = env.state;
  let v = typeof s.version === 'number' ? s.version : 0;
  if (v > SAVE_VERSION) throw new SaveError(`新しい版のセーブデータです（版${v}）。ゲームを更新してください`);
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new SaveError(`版${v}からの移行に対応していません`);
    s = m(s);
    v = s.version;
  }
  validate(s);
  return s as GameState;
}

function validate(s: any) {
  const need = ['player', 'clock', 'characters', 'order', 'finance'];
  for (const k of need) if (!(k in s)) throw new SaveError(`セーブデータに${k}がありません`);
  for (const id of s.order) {
    const c = s.characters[id];
    if (!c || !c.position || !c.position.tile) throw new SaveError(`人物${id}のデータが壊れています`);
  }
}

// ── IndexedDB ──
const DB = 'toho-ryoshu';
const STORE = 'saves';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function writeSlot(slot: SlotId, state: GameState) {
  const env = toEnvelope(state);
  if (slot === 'auto') {
    // 直前のオートセーブを控えとして残す（書き込み途中で壊れても戻れるように）
    const prev = await tx<unknown>('readonly', (s) => s.get('auto'));
    if (prev) await tx('readwrite', (s) => s.put(prev, 'auto_prev'));
  }
  await tx('readwrite', (s) => s.put(env, slot));
  return env;
}

export async function readSlot(slot: SlotId): Promise<GameState | null> {
  const raw = await tx<unknown>('readonly', (s) => s.get(slot));
  if (!raw) return null;
  return fromEnvelope(raw);
}

export async function listSlots(): Promise<Record<SlotId, { summary: string; savedAt: string } | { error: string } | null>> {
  const out = {} as Record<SlotId, any>;
  for (const slot of ['auto', 'auto_prev', ...MANUAL_SLOTS] as SlotId[]) {
    const raw = (await tx<unknown>('readonly', (s) => s.get(slot))) as SaveEnvelope | undefined;
    if (!raw) { out[slot] = null; continue; }
    try {
      fromEnvelope(raw);
      out[slot] = { summary: raw.summary, savedAt: raw.savedAt };
    } catch (e) {
      out[slot] = { error: (e as Error).message };
    }
  }
  return out;
}

export async function deleteSlot(slot: SlotId) {
  await tx('readwrite', (s) => s.delete(slot));
}

/** ファイルとして書き出し（iPhone では「ファイル」アプリに保存、共有シートがあればそれを使う） */
export async function exportToFile(state: GameState) {
  const env = toEnvelope(state);
  const name = `toho-ryoshu_${state.player.familyName}${state.player.givenName}_day${state.clock.day}.json`;
  const blob = new Blob([JSON.stringify(env)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: '東方領主 セーブデータ' });
      return name;
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

export async function importFromFile(file: File): Promise<GameState> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SaveError('ファイルを読み取れません（JSONではありません）');
  }
  return fromEnvelope(raw);
}

export const LAST_EXPORT_KEY = 'toho-ryoshu:lastExport';
