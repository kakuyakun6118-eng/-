import { expect, test, type Page } from "@playwright/test";
import { sample } from "../fixture";
import { file, tab } from "./helpers";

// Supabase の代役。本物の Supabase との接続確認ではない。
const uid = "00000000-0000-0000-0000-00000000000a";
async function fake(page: Page, db: { row: { rev: number; data: unknown } | null }) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = `${b64({ alg: "HS256" })}.${b64({ sub: uid, exp: 4102444800 })}.x`;
  await page.route("https://example.supabase.co/**", async (r) => {
    const q = r.request(), u = new URL(q.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    const json = (status: number, body: unknown) => r.fulfill({ status, headers: cors, json: body });
    if (q.method() === "OPTIONS") return r.fulfill({ status: 200, headers: cors });
    if (u.pathname === "/auth/v1/token") return q.postDataJSON().password === "correct"
      ? json(200, { access_token: token, token_type: "bearer", expires_in: 3600, refresh_token: "r", user: { id: uid, email: "me@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" } })
      : json(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
    if (u.pathname === "/auth/v1/logout") return r.fulfill({ status: 204, headers: cors });
    if (q.headers().authorization !== `Bearer ${token}`) return json(401, { message: "no auth" });
    if (q.method() === "GET") return json(200, db.row ? [db.row] : []);
    if (q.method() === "POST") { db.row = { rev: 1, data: q.postDataJSON().data }; return json(201, null); }
    const want = Number(u.searchParams.get("rev")!.replace("eq.", ""));
    if (db.row?.rev !== want) return json(200, []);
    db.row = { rev: q.postDataJSON().rev, data: q.postDataJSON().data };
    return json(200, [{ rev: db.row.rev }]);
  });
}
async function login(page: Page) {
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill("me@example.com");
  await page.getByLabel("パスワード").fill("correct");
  await page.getByRole("button", { name: "ログイン" }).click();
}

test("ログインするまで何も見えない。同期・別端末・競合・ログアウト", async ({ page, browser }) => {
  page.on("dialog", (d) => d.accept());
  const db = { row: null as { rev: number; data: unknown } | null };
  await fake(page, db);
  await page.goto("/#/goals");
  await expect(page.getByLabel("パスワード")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByLabel("メールアドレス").fill("me@example.com");
  await page.getByLabel("パスワード").fill("wrong");
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("alert")).toContainText("違います");
  await login(page);
  await page.getByLabel("バックアップファイル").setInputFiles(file(sample()));
  await expect.poll(() => db.row?.rev, { timeout: 10000 }).toBe(1);

  const other = await (await browser.newContext({ baseURL: "http://localhost:4318", serviceWorkers: "block" })).newPage();
  await fake(other, db);
  await login(other);
  await expect(other.getByText("挑戦")).toBeVisible();
  await tab(other, "ToDo");
  await other.getByRole("button", { name: "すべて", exact: true }).click();
  await other.getByRole("checkbox", { name: "募集を出す を完了" }).click();
  await expect.poll(() => db.row?.rev, { timeout: 10000 }).toBe(2);

  await tab(page, "ToDo");
  await page.getByRole("button", { name: "すべて", exact: true }).click();
  await page.getByRole("checkbox", { name: "鍵を受け取る を完了" }).click();
  await expect(page.getByRole("heading", { name: "どちらのデータを使いますか?" })).toBeVisible({ timeout: 10000 });
  expect(db.row?.rev).toBe(2);
  await page.getByRole("button", { name: "クラウドのデータを使う" }).click();
  await page.getByRole("button", { name: "すべて", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "募集を出す を完了" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "鍵を受け取る を完了" })).not.toBeChecked();

  await page.getByRole("button", { name: "設定" }).click();
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page.getByLabel("パスワード")).toBeVisible();
  const left = await page.evaluate(() => new Promise<number>((r) => { const q = indexedDB.open("life-command-2027"); q.onsuccess = () => { const g = q.result.transaction("kv").objectStore("kv").count(); g.onsuccess = () => r(g.result); }; }));
  expect(left).toBe(0);
  expect(await page.evaluate(() => Object.keys(localStorage).length)).toBe(0);
});
