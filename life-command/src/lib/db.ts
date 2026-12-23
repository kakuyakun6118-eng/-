import type { Photos } from "./backup";
import type { AppState } from "./types";

// IndexedDB。localStorage は容量が小さく写真を置けないため使わない。
const NAME = "life-command-2027"; // 旧アプリとは別名。旧データには触れない。
export interface Saved { state: AppState; rev: number; cloudRev: number | null; dirty: boolean; owner: string | null }
export interface SafetyCopy { id: string; at: string; reason: string; state: AppState; photos: Photos }

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("kv");
      r.result.createObjectStore("photos");
      r.result.createObjectStore("copies", { keyPath: "id" });
    };
    r.onsuccess = () => {
      // iOS は背面に回ったアプリの接続を切ることがあるので、次回は開き直す。
      r.result.onclose = () => { opening = null; };
      res(r.result);
    };
    r.onerror = () => { opening = null; rej(r.error); };
  }));
}
async function run<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const go = async () => {
    const tx = (await open()).transaction(store, mode);
    return new Promise<T>((res, rej) => {
      const req = f(tx.objectStore(store));
      tx.oncomplete = () => res(req ? req.result : (undefined as T));
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  };
  try { return await go(); } catch (e) {
    if (!(e instanceof DOMException) || e.name !== "InvalidStateError") throw e;
    opening = null;
    return go();
  }
}
export const loadSaved = () => run<Saved | undefined>("kv", "readonly", (s) => s.get("main"));
export const writeSaved = (v: Saved) => run("kv", "readwrite", (s) => void s.put(v, "main"));

export const getPhoto = (id: string) => run<string | undefined>("photos", "readonly", (s) => s.get(id));
export const putPhoto = (id: string, data: string) => run("photos", "readwrite", (s) => void s.put(data, id));
export const deletePhoto = (id: string) => run("photos", "readwrite", (s) => void s.delete(id));
export async function photosOf(state: AppState): Promise<Photos> {
  const out: Photos = {};
  for (const p of state.property.photos) { const d = await getPhoto(p.id); if (d) out[p.id] = d; }
  return out;
}

export const listCopies = async () => (await run<SafetyCopy[]>("copies", "readonly", (s) => s.getAll())).sort((a, b) => b.at.localeCompare(a.at));
/** 上書きの前に今のデータを退避する。直近5件を残す。 */
export async function safetyCopy(state: AppState, reason: string) {
  const at = new Date().toISOString();
  const photos = await photosOf(state);
  await run("copies", "readwrite", (s) => void s.put({ id: `${at}-${Math.random()}`, at, reason, state, photos } satisfies SafetyCopy));
  for (const c of (await listCopies()).slice(5)) await run("copies", "readwrite", (s) => void s.delete(c.id));
}
/** ログアウト時に、この端末に残る個人データをすべて消す */
export async function wipeDevice() {
  for (const n of ["kv", "photos", "copies"]) await run(n, "readwrite", (s) => void s.clear());
}
