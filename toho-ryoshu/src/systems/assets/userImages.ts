// プレイヤーが端末から読み込んだ画像（人物の立ち絵・施設の背景）。
// 画像は IndexedDB（セーブとは別のデータベース）に保存し、この端末の中だけで使う。サーバーへは送らない。
import { useSyncExternalStore } from 'react';
import type { ExprId } from './expressions';

export interface CollarFit { x: number; y: number; w: number; rot: number } // 画像に対する割合（0..1）と角度
/** 顔の位置（一覧の顔写真・地図上の人物に使う）。x・y は中心（画像の幅・高さに対する割合）、s は顔の直径（幅に対する割合） */
export interface FaceFit { x: number; y: number; s: number }
export interface UserImage { key: string; blob: Blob; w: number; h: number; addedAt: number; collar?: CollarFit; face?: FaceFit }
export type BgBand = 'day' | 'night';

export const charKey = (id: string, expr: ExprId) => `char:${id}:${expr}`;
export const bgKey = (facility: string, band: BgBand) => `bg:${facility}:${band}`;
export const DEFAULT_COLLAR: CollarFit = { x: 0.52, y: 0.42, w: 0.14, rot: 0 };
/** 顔の位置の初期値。上半身〜全身の立ち絵で、顔が中央上寄りにある前提（画像ごとに調整できる） */
export function defaultFace(w: number, h: number): FaceFit {
  const r = w / h; // 縦長ほど顔は上に小さく写る
  return { x: 0.5, y: r < 0.8 ? 0.2 : 0.26, s: r < 0.8 ? 0.3 : 0.26 };
}
export const userImageVersion = () => version;
const MAX_EDGE = 1600;

const DB = 'toho-ryoshu-images';
const STORE = 'images';
const meta = new Map<string, Omit<UserImage, 'blob'>>();
const urls = new Map<string, string>();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; for (const l of listeners) l(); };
export function useUserImages() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('保存が中断されました（端末の空き容量をご確認ください）'));
    });
  } finally { db.close(); }
}

function remember(img: UserImage) {
  const { blob, ...m } = img;
  meta.set(img.key, m);
  const old = urls.get(img.key);
  if (old) URL.revokeObjectURL(old);
  urls.set(img.key, URL.createObjectURL(blob));
}

/** 起動時に全画像を読み込む */
export async function loadUserImages() {
  try {
    const all = await run<UserImage[]>('readonly', (s) => s.getAll() as IDBRequest<UserImage[]>);
    for (const img of all) remember(img);
    emit();
  } catch { /* IndexedDB が使えない環境では画像読み込み機能なし */ }
}

export const userImageUrl = (key: string) => urls.get(key) ?? null;
export const userImageMeta = (key: string) => meta.get(key) ?? null;
export const userImageKeys = () => [...meta.keys()];
export const userImageCount = () => meta.size;

/** 読み込んだ画像を縮小（長辺1600px）して保存する。透過PNGの透明部分は保つ */
export async function putUserImage(key: string, file: Blob, collar?: CollarFit) {
  const bmp = await decode(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  if ('close' in bmp) (bmp as ImageBitmap).close();
  let blob = await toBlob(cv, 'image/webp', 0.9);
  // Safari は WebP で書き出せないことがあるので PNG に切り替える
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(cv, 'image/png');
  if (!blob) throw new Error('画像を変換できませんでした');
  const img: UserImage = { key, blob, w, h, addedAt: Date.now(), collar: collar ?? meta.get(key)?.collar, face: meta.get(key)?.face };
  await run('readwrite', (s) => s.put(img));
  remember(img);
  emit();
}

export async function setCollarFit(key: string, collar: CollarFit) {
  const img = await run<UserImage | undefined>('readonly', (s) => s.get(key) as IDBRequest<UserImage | undefined>);
  if (!img) return;
  img.collar = collar;
  await run('readwrite', (s) => s.put(img));
  meta.set(key, { ...meta.get(key)!, collar });
  emit();
}

export async function setFaceFit(key: string, face: FaceFit) {
  const img = await run<UserImage | undefined>('readonly', (s) => s.get(key) as IDBRequest<UserImage | undefined>);
  if (!img) return;
  img.face = face;
  await run('readwrite', (s) => s.put(img));
  meta.set(key, { ...meta.get(key)!, face });
  emit();
}

export async function moveUserImage(from: string, to: string) {
  const img = await run<UserImage | undefined>('readonly', (s) => s.get(from) as IDBRequest<UserImage | undefined>);
  if (!img) return;
  const target = await run<UserImage | undefined>('readonly', (s) => s.get(to) as IDBRequest<UserImage | undefined>);
  await run('readwrite', (s) => s.put({ ...img, key: to }));
  if (target) await run('readwrite', (s) => s.put({ ...target, key: from })); // 入れ替え
  else await run('readwrite', (s) => s.delete(from));
  const all = await run<UserImage[]>('readonly', (s) => s.getAll() as IDBRequest<UserImage[]>);
  for (const k of [from, to]) { const u = urls.get(k); if (u) URL.revokeObjectURL(u); urls.delete(k); meta.delete(k); }
  for (const i of all) if (i.key === from || i.key === to) remember(i);
  emit();
}

export async function deleteUserImage(key: string) {
  await run('readwrite', (s) => s.delete(key));
  const u = urls.get(key);
  if (u) URL.revokeObjectURL(u);
  urls.delete(key); meta.delete(key);
  emit();
}

export async function deleteUserImagesWithPrefix(prefix: string) {
  for (const k of userImageKeys().filter((k) => k.startsWith(prefix))) await deleteUserImage(k);
}

export async function userImagesBytes() {
  const all = await run<UserImage[]>('readonly', (s) => s.getAll() as IDBRequest<UserImage[]>);
  return all.reduce((a, b) => a + b.blob.size, 0);
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file); } catch { /* HEIC 等は下の方法で */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('この画像形式は読み込めませんでした（PNG・JPEG・WebP をお使いください）');
  } finally { URL.revokeObjectURL(url); }
}
const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => cv.toBlob(r, type, q));

/**
 * 単色の背景（白など）を透明にする。画像の四辺から、隅の色に近い画素をたどって消す（人物の内側は消さない）。
 * 室内などの絵の背景は消せない。戻り値は消した割合
 */
export async function removeFlatBackground(key: string, tolerance = 38): Promise<number> {
  const img = await run<UserImage | undefined>('readonly', (s) => s.get(key) as IDBRequest<UserImage | undefined>);
  if (!img) return 0;
  const bmp = await decode(img.blob);
  const cv = document.createElement('canvas');
  cv.width = img.w; cv.height = img.h;
  const g = cv.getContext('2d')!;
  g.drawImage(bmp, 0, 0, img.w, img.h);
  const data = g.getImageData(0, 0, img.w, img.h);
  const removed = clearFromEdges(data.data, img.w, img.h, tolerance);
  if (removed < 0.03) return removed; // ほとんど消えない＝単色背景ではない
  g.putImageData(data, 0, 0);
  let blob = await toBlob(cv, 'image/webp', 0.92);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(cv, 'image/png');
  if (!blob) return 0;
  const next = { ...img, blob };
  await run('readwrite', (s) => s.put(next));
  remember(next);
  emit();
  return removed;
}

/** 四辺から塗りつぶしで背景を透明にし、境目を少しぼかす（純粋関数・単体テスト可） */
export function clearFromEdges(px: Uint8ClampedArray, w: number, h: number, tol: number): number {
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  const ref = [0, 1, 2].map((k) => corners.reduce((a, i) => a + px[i * 4 + k], 0) / 4);
  // 暗い背景は黒髪と見分けられないので扱わない（白・明るい単色の背景だけ）
  if (Math.min(...ref) < 200) return 0;
  const near = (i: number, t: number) => Math.abs(px[i * 4] - ref[0]) + Math.abs(px[i * 4 + 1] - ref[1]) + Math.abs(px[i * 4 + 2] - ref[2]) <= t * 3 && px[i * 4 + 3] > 0;
  const seen = new Uint8Array(w * h);
  // 隣の画素との色の差が小さい間は背景が続いているとみなす（ぼかしやグラデーションの背景にも対応）
  const step = (i: number, j: number) => Math.abs(px[i * 4] - px[j * 4]) + Math.abs(px[i * 4 + 1] - px[j * 4 + 1]) + Math.abs(px[i * 4 + 2] - px[j * 4 + 2]) <= 18;
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, x, (h - 1) * w + x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w, y * w + w - 1, y * w + w - 1);
  let n = 0;
  while (stack.length) {
    const from = stack.pop()!, i = stack.pop()!;
    if (seen[i]) continue;
    if (i === from ? !near(i, tol) : !(step(i, from) && near(i, tol * 3))) continue;
    seen[i] = 1; n++;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) stack.push(i - 1, i);
    if (x < w - 1) stack.push(i + 1, i);
    if (y > 0) stack.push(i - w, i);
    if (y < h - 1) stack.push(i + w, i);
  }
  const diff = (i: number, j: number) => (Math.abs(px[i * 4] - px[j * 4]) + Math.abs(px[i * 4 + 1] - px[j * 4 + 1]) + Math.abs(px[i * 4 + 2] - px[j * 4 + 2])) / 3;
  // 境目の数画素は、隣の背景の色に近いほど透明に（髪の縁に白い縁取りや色の帯が残らないように）
  for (let pass = 0; pass < 4; pass++) {
    const ring: [number, number][] = [];
    for (let i = 0; i < w * h; i++) {
      if (seen[i]) continue;
      const x = i % w;
      let d = Infinity;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && (seen[j] === 1 || seen[j] === 2)) d = Math.min(d, diff(i, j));
      if (d < Infinity) ring.push([i, d]);
    }
    for (const [i, d] of ring) {
      if (d > 45) { seen[i] = 3; continue; } // 人物の色: そのまま残す
      px[i * 4 + 3] = Math.min(px[i * 4 + 3], Math.round(Math.max(0, (d - 5) / 40) * 255));
      seen[i] = 2;
    }
  }
  for (let i = 0; i < w * h; i++) if (seen[i] === 1) px[i * 4 + 3] = 0;
  return n / (w * h);
}

/** 単体テスト用: IndexedDB とキャンバスを使わずに画像を登録する */
export function registerUserImageForTest(key: string, url: string, collar?: CollarFit, face?: FaceFit) {
  meta.set(key, { key, w: 300, h: 400, addedAt: 0, collar, face });
  urls.set(key, url);
  emit();
}

// ── 画像セット（まとめて読み込み・書き出し）──
// 1つのファイルに、画像と「どの人物のどの表情か」・顔の位置・首輪の位置をまとめたもの。
// 端末の間（Safari とホーム画面のアプリなど）で画像を移すときや、表情を割り当て済みの画像を一度に読み込むときに使う。
export const PACK_FORMAT = 'toho-ryoshu-images';
export interface PackEntry { key: string; data: string; face?: FaceFit; collar?: CollarFit; clearBg?: boolean }
export interface ImagePack { format: typeof PACK_FORMAT; version: 1; images: PackEntry[] }

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

export async function exportImagePack(): Promise<Blob> {
  const all = await run<UserImage[]>('readonly', (s) => s.getAll() as IDBRequest<UserImage[]>);
  const images: PackEntry[] = [];
  for (const i of all) images.push({ key: i.key, data: await toDataUrl(i.blob), face: i.face, collar: i.collar });
  return new Blob([JSON.stringify({ format: PACK_FORMAT, version: 1, images } satisfies ImagePack)], { type: 'application/json' });
}

/** 画像セットを読み込む。同じ人物・表情の画像は置き換える。読み込んだ枚数を返す */
export async function importImagePack(file: Blob, onProgress?: (done: number, total: number) => void): Promise<number> {
  let pack: ImagePack;
  try { pack = JSON.parse(await file.text()); } catch { throw new Error('画像セットのファイルではありません'); }
  if (pack?.format !== PACK_FORMAT || !Array.isArray(pack.images)) throw new Error('画像セットのファイルではありません');
  const ok = /^(char:C\d{3}:[a-z]+|bg:[a-z_]+:(day|night))$/;
  const list = pack.images.filter((e) => typeof e.key === 'string' && ok.test(e.key) && typeof e.data === 'string' && e.data.startsWith('data:image/'));
  let n = 0;
  for (const e of list) {
    const blob = await (await fetch(e.data)).blob();
    await putUserImage(e.key, blob, e.collar);
    if (e.face) await setFaceFit(e.key, e.face);
    if (e.clearBg) await removeFlatBackground(e.key).catch(() => 0);
    onProgress?.(++n, list.length);
  }
  return n;
}
