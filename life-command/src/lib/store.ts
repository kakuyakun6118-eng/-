import { useSyncExternalStore } from "react";
import { makeBackup, parseState, type Photos } from "./backup";
import { cloudEnabled, currentUser, remoteFor, signOut as cloudSignOut } from "./cloud";
import { loadSaved, photosOf, putPhoto, safetyCopy, wipeDevice, writeSaved, type Saved } from "./db";
import { emptyState } from "./defaults";
import { syncOnce, type RemoteDoc } from "./sync";
import type { AppState } from "./types";

export interface View {
  phase: "loading" | "signin" | "first" | "ready" | "broken";
  state: AppState;
  save: "saved" | "saving" | "error";
  cloud: "off" | "synced" | "syncing" | "pending" | "error";
  conflict: RemoteDoc | null;
  user: { id: string; email: string } | null;
  message: string;
}
let view: View = { phase: "loading", state: emptyState(), save: "saved", cloud: cloudEnabled ? "pending" : "off", conflict: null, user: null, message: "" };
let saved: Saved | null = null;
const subs = new Set<() => void>();
const set = (p: Partial<View>) => { view = { ...view, ...p }; subs.forEach((f) => f()); };
export const getView = () => view;
export const useView = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getView);
export const useApp = () => useView().state;

// 別のタブで変更されたら読み直す(古いタブが新しいデータを上書きしないように)。
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("life-command-2027");
channel?.addEventListener("message", () => { void reload(); });
async function reload() {
  if (writing || wantWrite) return;
  const s = await loadSaved();
  if (!s && saved) return location.reload(); // 別タブでログアウトされた
  if (s && saved && s.rev >= saved.rev && s.owner === saved.owner) { saved = s; set({ state: s.state }); }
}

let writing = false;
let wantWrite = false;
async function persist() {
  wantWrite = true;
  if (writing) return;
  writing = true;
  set({ save: "saving" });
  try {
    while (wantWrite) { wantWrite = false; await writeSaved(saved!); }
    set({ save: "saved", message: "" });
    channel?.postMessage(1);
  } catch (e) {
    set({ save: "error", message: `この端末に保存できませんでした。設定からバックアップを書き出してください。(${(e as Error)?.message ?? e})` });
  } finally { writing = false; }
}
const commit = (state: AppState, p: Partial<Saved> = {}) => {
  saved = { rev: (saved?.rev ?? 0) + 1, cloudRev: saved?.cloudRev ?? null, owner: saved?.owner ?? view.user?.id ?? null, dirty: true, ...p, state };
  set({ state, phase: "ready" });
  void persist();
};

/** すべての変更はここを通り、自動保存される。 */
export function update(f: (draft: AppState) => void) {
  const next = structuredClone(view.state);
  f(next);
  commit(next);
  scheduleSync();
}
export const startEmpty = () => { commit(emptyState()); scheduleSync(); };

export async function replaceAll(state: AppState, photos: Photos, reason: string) {
  if (view.phase === "ready") await safetyCopy(view.state, reason);
  for (const [id, data] of Object.entries(photos)) await putPhoto(id, data);
  commit(state);
  scheduleSync();
}
export const exportBackup = async () => makeBackup(view.state, await photosOf(view.state));

// ---------- クラウド同期(設定したときだけ) ----------
let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync() {
  if (!cloudEnabled) return;
  set({ cloud: "pending" });
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), 1500);
}
let syncing: Promise<void> | null = null;
export function sync(): Promise<void> {
  if (!cloudEnabled || !view.user || view.conflict) return Promise.resolve();
  return (syncing ??= doSync().finally(() => { syncing = null; }));
}
async function doSync() {
  set({ cloud: "syncing" });
  const sent = saved;
  try {
    const r = await syncOnce(remoteFor(view.user!.id), sent);
    // 通信中に入力があった場合は、pull で上書きせず次の同期で判断する。
    if (r.kind === "pull" && saved?.rev !== sent?.rev) return scheduleSync();
    if (r.kind === "pull") {
      const state = parseState(r.doc.data);
      commit(state, { cloudRev: r.doc.rev, dirty: false, owner: view.user!.id });
    } else if (r.kind === "conflict") {
      return set({ conflict: r.doc, cloud: "pending" });
    } else if (r.kind === "pushed") {
      const same = saved!.rev === sent!.rev;
      saved = { ...saved!, cloudRev: r.rev, dirty: !same, owner: view.user!.id };
      await persist();
      if (!same) return scheduleSync();
    }
    set({ cloud: "synced", message: "" });
  } catch (e) {
    set({ cloud: "error", message: navigator.onLine ? `クラウドに同期できませんでした(${(e as Error).message})。データはこの端末に保存済みです。` : "" });
  }
}
export async function resolveConflict(use: "device" | "cloud") {
  const doc = view.conflict;
  if (!doc) return;
  if (use === "cloud") {
    const state = parseState(doc.data);
    await safetyCopy(view.state, "クラウドのデータを採用");
    commit(state, { cloudRev: doc.rev, dirty: false, owner: view.user!.id });
  } else {
    await safetyCopy(parseState(doc.data), "この端末のデータを採用(クラウド側の控え)");
    commit(view.state, { cloudRev: doc.rev, dirty: true, owner: view.user!.id });
  }
  set({ conflict: null });
  await sync();
}
export const hasUnsynced = () => !!saved?.dirty;
export async function signOutAndWipe() {
  await cloudSignOut();
  await wipeDevice();
  saved = null;
  channel?.postMessage(1);
  location.reload();
}

export async function boot() {
  try {
    void navigator.storage?.persist?.().catch(() => false);
    const user = cloudEnabled ? await currentUser() : null;
    if (cloudEnabled && !user) return set({ phase: "signin" });
    set({ user });
    const s = (await loadSaved()) ?? null;
    if (s && user && s.owner && s.owner !== user.id)
      return set({ phase: "broken", message: "この端末には別のアカウントのデータが残っています。そのアカウントでログインし直してください。" });
    if (s) {
      saved = { ...s, state: parseState(s.state) };
      set({ state: saved.state, phase: "ready" });
      if (user) void sync();
      return;
    }
    if (user) await sync();
    // sync で取り込めていれば phase は ready になっている。
    if (view.phase === "loading") {
      if (view.cloud === "error") return set({ phase: "broken", message: "クラウドのデータを確認できませんでした。通信状態を確認して開き直してください。" });
      set({ phase: "first" });
    }
  } catch (e) {
    set({ phase: "broken", message: `保存データを読み込めませんでした。データは消していません。(${(e as Error)?.message ?? e})` });
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("online", () => void sync());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { void reload(); void sync(); } });
}
