import type { Saved } from "./db";
import type { AppState } from "./types";

export interface RemoteDoc { rev: number; data: unknown }
/** 保存先の最小限の操作。テストでは偽物に差し替える。 */
export interface Remote {
  fetch(): Promise<RemoteDoc | null>;
  insert(state: AppState): Promise<boolean>; // すでにあれば false
  update(state: AppState, expectRev: number): Promise<boolean>; // 他端末が先に更新していれば false
}

export type SyncResult =
  | { kind: "idle" }
  | { kind: "pushed"; rev: number }
  | { kind: "pull"; doc: RemoteDoc }
  | { kind: "conflict"; doc: RemoteDoc };

/**
 * 1台ぶんの同期。どちらの変更も黙って消さないことを最優先にし、
 * 両方に変更があるときは必ず conflict を返して本人に選んでもらう。
 */
export async function syncOnce(remote: Remote, local: Saved | null): Promise<SyncResult> {
  const doc = await remote.fetch();
  if (!doc) {
    if (!local) return { kind: "idle" };
    if (await remote.insert(local.state)) return { kind: "pushed", rev: 1 };
    const again = await remote.fetch();
    return again ? { kind: "conflict", doc: again } : { kind: "idle" };
  }
  if (!local) return { kind: "pull", doc };
  if (doc.rev !== local.cloudRev) return local.dirty || local.cloudRev === null ? { kind: "conflict", doc } : { kind: "pull", doc };
  if (!local.dirty) return { kind: "idle" };
  if (await remote.update(local.state, doc.rev)) return { kind: "pushed", rev: doc.rev + 1 };
  const again = await remote.fetch();
  return again ? { kind: "conflict", doc: again } : { kind: "idle" };
}
