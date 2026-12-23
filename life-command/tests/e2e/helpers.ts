import { expect, type Page } from "@playwright/test";
import { APP_ID } from "../../src/lib/backup";
import type { AppState } from "../../src/lib/types";
import { sample } from "../fixture";

// 日本時間 2027-01-11(月) 09:00。端末(ニューヨーク)ではまだ10日。
export const NOW = new Date("2027-01-11T00:00:00Z");
export const file = (state: AppState) => ({ name: "data.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: APP_ID, schema: 1, state, photos: {} })) });
export async function start(page: Page, state = sample(), at = NOW) {
  await page.clock.install({ time: at });
  await page.goto("/");
  await page.getByLabel("バックアップファイル").setInputFiles(file(state));
  await expect(page.getByRole("navigation", { name: "メイン" })).toBeVisible();
}
export const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "メイン" }).getByRole("button", { name }).click();
export const dialog = (page: Page) => page.getByRole("dialog").last();
export const save = (page: Page) => dialog(page).getByRole("button", { name: "保存", exact: true }).click();
/** 保存が端末に書き込まれるのを待ってから再起動する */
export async function restart(page: Page) {
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.open("life-command-2027"); q.onsuccess = () => { const t = q.result.transaction("kv", "readwrite"); t.oncomplete = () => { q.result.close(); r(null); }; t.objectStore("kv").count(); }; }));
  await page.reload();
}
