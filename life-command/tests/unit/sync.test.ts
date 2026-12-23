import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as db from "../../src/lib/db";
import { syncOnce, type Remote, type RemoteDoc } from "../../src/lib/sync";
import type { AppState } from "../../src/lib/types";
import { sample } from "../fixture";

function server(doc: RemoteDoc | null): Remote & { doc: RemoteDoc | null } {
  return {
    doc,
    async fetch() { return this.doc; },
    async insert(s) { if (this.doc) return false; this.doc = { rev: 1, data: s }; return true; },
    async update(s, rev) { if (this.doc?.rev !== rev) return false; this.doc = { rev: rev + 1, data: s }; return true; },
  };
}
const local = (p: Partial<db.Saved> = {}, state: AppState = sample()): db.Saved => ({ state, rev: 1, cloudRev: 1, dirty: true, owner: "u", ...p });

describe("同期", () => {
  it("初回は新規保存、以後は版を上げて更新", async () => {
    const s = server(null);
    expect(await syncOnce(s, local({ cloudRev: null }))).toEqual({ kind: "pushed", rev: 1 });
    expect(await syncOnce(s, local())).toEqual({ kind: "pushed", rev: 2 });
    expect(await syncOnce(s, local({ cloudRev: 2, dirty: false }))).toEqual({ kind: "idle" });
  });
  it("この端末に変更がなければ取り込み、両方に変更があれば必ず本人に聞く", async () => {
    const s = server({ rev: 5, data: {} });
    expect((await syncOnce(s, local({ dirty: false }))).kind).toBe("pull");
    expect((await syncOnce(s, null)).kind).toBe("pull");
    expect((await syncOnce(s, local())).kind).toBe("conflict");
    expect((await syncOnce(s, local({ cloudRev: null, dirty: false }))).kind).toBe("conflict");
    expect(s.doc!.rev).toBe(5);
  });
  it("確認と書き込みの間に他端末が更新しても上書きしない", async () => {
    const s = server({ rev: 1, data: {} });
    const real = s.update.bind(s);
    s.update = async (st, rev) => { s.doc = { rev: 2, data: { other: true } }; return real(st, rev); };
    expect((await syncOnce(s, local())).kind).toBe("conflict");
    expect(s.doc!.data).toEqual({ other: true });
  });
});

describe("端末への保存", () => {
  it("保存・再読込・退避(5件まで)・全消去", async () => {
    const s = sample();
    s.property.photos = [{ id: "p", caption: "", date: "2027-01-01" }];
    await db.putPhoto("p", "data:image/png;base64,AA");
    await db.writeSaved(local({}, s));
    expect((await db.loadSaved())!.state).toEqual(s);
    for (let i = 0; i < 7; i++) await db.safetyCopy(s, `${i}`);
    const c = await db.listCopies();
    expect(c).toHaveLength(5);
    expect(c[0].photos).toEqual({ p: "data:image/png;base64,AA" });
    await db.wipeDevice();
    expect(await db.loadSaved()).toBeUndefined();
    expect(await db.listCopies()).toEqual([]);
  });
});
