// プレイヤーが端末から読み込んだ画像（人物の立ち絵・施設の背景）。
// 画像は IndexedDB（セーブとは別のデータベース）に保存し、この端末の中だけで使う。サーバーへは送らない。
import { useSyncExternalStore } from 'react';
import type { ExprId } from './expressions';

export interface CollarFit { x: number; y: number; w: number; rot: number } // 画像に対する割合（0..1）と角度
export interface UserImage { key: string; blob: Blob; w: number; h: number; addedAt: number; collar?: CollarFit }
export type BgBand = 'day' | 'night';

export const charKey = (id: string, expr: ExprId) => `char:${id}:${expr}`;
export const bgKey = (facility: string, band: BgBand) => `bg:${facility}:${band}`;
export const DEFAULT_COLLAR: CollarFit = { x: 0.52, y: 0.42, w: 0.14, rot: 0 };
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
  const img: UserImage = { key, blob, w, h, addedAt: Date.now(), collar: collar ?? meta.get(key)?.collar };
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

/** 単体テスト用: IndexedDB とキャンバスを使わずに画像を登録する */
export function registerUserImageForTest(key: string, url: string, collar?: CollarFit) {
  meta.set(key, { key, w: 300, h: 400, addedAt: 0, collar });
  urls.set(key, url);
  emit();
}
