import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { sample } from "../fixture";
import { dialog, file, NOW, restart, save, start, tab } from "./helpers";

test("初回: 壊れたファイルは拒否し、正しいファイルで始まる。日付は日本時間", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto("/");
  await page.getByLabel("バックアップファイル").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{oops") });
  await expect(page.getByRole("alert")).toContainText("JSONとして読めません");
  await page.getByLabel("バックアップファイル").setInputFiles(file(sample()));
  await expect(page.getByText("挑戦")).toBeVisible();
  await expect(page.getByText("2027年1月11日(月)")).toBeVisible();
  await expect(page.getByText("2027年末まで 354 日")).toBeVisible();
  await expect(page.getByRole("button", { name: /必達目標 0 \/ 5/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /総資産\(暫定\) 950,000円/ })).toBeVisible();
  await restart(page);
  await expect(page.getByText("挑戦")).toBeVisible();
});

test("目標の追加・編集・削除", async ({ page }) => {
  await start(page);
  await tab(page, "目標");
  await page.getByRole("button", { name: "努力目標を追加" }).click();
  await save(page);
  await expect(dialog(page).getByRole("alert")).toContainText("目標");
  await dialog(page).getByLabel("目標 *").fill("英語を学ぶ");
  await save(page);
  await page.getByRole("button", { name: /英語を学ぶ/ }).click();
  await page.getByRole("button", { name: "編集", exact: true }).first().click();
  await dialog(page).getByLabel("達成期限").fill("2027-09-30");
  await dialog(page).getByLabel("目標 *").fill("英語で話す");
  await save(page);
  await expect(page.getByRole("heading", { name: "英語で話す" })).toBeVisible();
  await expect(page.getByText(/9\/30\(木\)/)).toBeVisible();
  await restart(page);
  await expect(page.getByRole("heading", { name: "英語で話す" })).toBeVisible();
  await page.getByRole("button", { name: "編集", exact: true }).first().click();
  page.once("dialog", (d) => d.accept());
  await dialog(page).getByRole("button", { name: "削除" }).click();
  await expect(page.getByRole("heading", { name: "2027年の目標" })).toBeVisible();
  await expect(page.getByText("英語で話す")).toHaveCount(0);
});

test("目標→ToDo→予定→完了まで。完了だけでは成果は達成にならない", async ({ page }) => {
  await start(page);
  await tab(page, "目標");
  await page.getByRole("button", { name: /貸家をはじめる/ }).click();
  await page.getByRole("button", { name: "鍵を受け取る の日時を決める" }).first().click();
  await dialog(page).getByLabel("開始時刻").fill("19:30");
  await expect(dialog(page).getByRole("alert")).toContainText("定例会");
  await dialog(page).getByRole("button", { name: "20:15〜22:00" }).click();
  await expect(dialog(page).getByText("予定が重なっています")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "この日時で決める" }).click();
  await tab(page, "予定");
  await expect(page.getByTestId("timeline").getByRole("button", { name: "鍵を受け取る 20:15〜20:45" })).toBeVisible();
  await tab(page, "ホーム");
  await page.getByRole("checkbox", { name: "鍵を受け取る を完了" }).click();
  await expect(page.getByText("今日のToDo　1/1")).toBeVisible();
  await tab(page, "目標");
  await expect(page.getByRole("button", { name: /貸家をはじめる/ })).toContainText("行動 50%");
  await page.getByRole("button", { name: /貸家をはじめる/ }).click();
  await page.getByRole("checkbox", { name: "募集を出す を完了" }).first().click();
  await expect(page.getByText("行動 100%(2/2件)")).toBeVisible();
  await expect(page.getByText("未確認", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("契約家賃・賃貸開始日が未入力")).toBeVisible();
});

test("最重要3件と、1日の締め(理由つき繰り越し)", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "3件を選ぶ" }).click();
  for (const t of ["鍵を受け取る", "参考書を買う", "募集を出す"]) await dialog(page).getByRole("button", { name: new RegExp(t) }).click();
  await expect(dialog(page).getByRole("button", { name: /話し合い/ })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "決定" }).click();
  await page.getByRole("checkbox", { name: "鍵を受け取る を完了" }).click();
  await page.getByRole("button", { name: "1日を締める" }).click();
  const d = dialog(page);
  await d.getByRole("checkbox", { name: /話し合い/ }).uncheck();
  await d.getByRole("button", { name: "相手の返事待ち" }).first().click();
  await d.getByLabel("ひとこと振り返り(任意)").fill("一歩前進");
  await d.getByRole("button", { name: "2件を明日へ送って締める" }).click();
  await expect(page.getByRole("button", { name: "✓ 締め済み" })).toBeVisible();
  await tab(page, "ToDo");
  await page.getByRole("button", { name: "未完了" }).click();
  await page.locator('[data-todo="参考書を買う"]').getByRole("button", { name: /延期1回/ }).click();
  await expect(dialog(page).getByText("延期履歴(1回)")).toBeVisible();
  await expect(dialog(page)).toContainText("1/8(金) → 1/12(火)");
});

test("ToDoの登録・絞り込み・繰り返し", async ({ page }) => {
  await start(page);
  await tab(page, "ToDo");
  await page.getByRole("button", { name: "＋ 追加" }).click();
  await dialog(page).getByLabel("タスク名").fill("水やり");
  await dialog(page).getByLabel("達成期限").fill("2027-01-11");
  await dialog(page).getByLabel("関連する目標").selectOption({ label: "本を書く" });
  await dialog(page).getByLabel("繰り返し").selectOption({ label: "毎日・日ごと" });
  await dialog(page).getByLabel("間隔(日ごと)").fill("3");
  await save(page);
  await page.getByRole("checkbox", { name: "水やり を完了" }).click();
  await page.getByRole("button", { name: "今週" }).click();
  await expect(page.locator('[data-todo="水やり"]')).toHaveCount(2);
  await expect(page.locator('[data-todo="水やり"]').first()).toContainText("期限 1/14(木)");
  await page.getByRole("button", { name: "すべて", exact: true }).click();
  await page.getByLabel("目標で絞り込み").selectOption({ label: "貸家をはじめる" });
  await expect(page.locator("[data-todo]")).toHaveCount(2);
});

test("繰り返し予定: 曜日を決めて生成し、1回だけ削除", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: /初期設定の残り 3件/ }).click();
  await dialog(page).getByRole("button", { name: /ジム.*曜日・時間/ }).click();
  await save(page);
  await expect(dialog(page).getByRole("alert")).toContainText("曜日");
  await dialog(page).getByRole("button", { name: "火曜日" }).click();
  await dialog(page).getByRole("button", { name: "金曜日" }).click();
  await save(page);
  await dialog(page).getByRole("button", { name: "閉じる" }).click();
  await tab(page, "予定");
  await page.getByRole("button", { name: "週", exact: true }).click();
  await expect(page.locator("main").getByRole("button", { name: /10:00 ジム/ })).toHaveCount(2);
  await page.locator("main").getByRole("button", { name: /10:00 ジム/ }).first().click();
  await dialog(page).getByRole("button", { name: "削除" }).click();
  await dialog(page).getByRole("button", { name: "1/12(火) の回だけ削除" }).click();
  await expect(page.locator("main").getByRole("button", { name: /10:00 ジム/ })).toHaveCount(1);
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.locator("main").getByRole("button", { name: /10:00 ジム/ })).toHaveCount(2);
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.getByRole("button", { name: "1/19(火) 1件" })).toBeVisible();
});

test("空き時間への提案は、確定するまで反映しない", async ({ page }) => {
  await start(page);
  await tab(page, "予定");
  await page.getByRole("button", { name: "空き時間に提案" }).click();
  const n = await dialog(page).getByRole("checkbox").count();
  expect(n).toBeGreaterThan(1);
  await dialog(page).getByRole("button", { name: "閉じる" }).click();
  await expect(page.getByTestId("timeline").getByText("☐")).toHaveCount(0);
  await page.getByRole("button", { name: "空き時間に提案" }).click();
  await dialog(page).getByRole("checkbox").nth(1).uncheck();
  await dialog(page).getByRole("button", { name: `${n - 1}件をこの内容で確定` }).click();
  await expect(page.getByTestId("timeline").getByText("☐").first()).toBeVisible();
});

test("学習・筋トレの記録と判定", async ({ page }) => {
  await start(page);
  await tab(page, "目標");
  await page.getByRole("button", { name: /見本検定に合格/ }).click();
  await expect(page.getByText("試験日は未確認")).toBeVisible();
  await page.getByRole("button", { name: "30分を記録" }).click();
  await page.getByLabel("学習時間(分)").fill("４５");
  await page.getByRole("button", { name: "記録", exact: true }).click();
  await expect(page.getByText("1時間15分").first()).toBeVisible();
  await page.locator("section", { hasText: "受験日まで" }).getByRole("button", { name: "編集" }).click();
  await dialog(page).getByLabel("受験予定日").fill("2027-02-20");
  await save(page);
  await expect(page.getByText("あと 40日")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "合格を確認" }).click();
  await expect(page.getByText("✓ 達成").first()).toBeVisible();

  await tab(page, "目標");
  await page.getByRole("button", { name: /体を鍛える/ }).click();
  await page.getByRole("button", { name: "トレーニングを記録" }).click();
  await dialog(page).getByRole("button", { name: "見本メニュー" }).click();
  await dialog(page).getByLabel("重量(kg)").first().fill("42.5");
  await save(page);
  await expect(page.getByText("自己ベスト").locator("..")).toContainText("42.5kg × 10回");
  await expect(page.getByText("1/2 回")).toBeVisible();
  await expect(page.getByRole("img", { name: /種目A: 1\/11 42.5kg。目標 目標 70kg/ })).toBeVisible();
  await page.getByRole("button", { name: /達成の基準/ }).click();
  await dialog(page).getByLabel(/何回挙げたら/).fill("5");
  await save(page);
  await expect(page.getByText("70kg × 5回 ›")).toBeVisible();
  await tab(page, "ホーム");
  await expect(page.getByRole("button", { name: /今週の筋トレ 1 \/ 2 回/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /必達目標 1 \/ 5/ })).toBeVisible();
});

test("資産: 重複確認・更新・月次記録", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: /総資産/ }).click();
  await expect(page.getByText("含まれている場合、総資産は 900,000円 になります。")).toBeVisible();
  await page.getByRole("button", { name: "含まれている" }).click();
  await expect(page.getByText("900,000円").first()).toBeVisible();
  await expect(page.getByText("差額(未照合)").locator("..")).toContainText("＋10,000円");
  await page.getByRole("button", { name: /^株式/ }).click();
  await dialog(page).getByLabel("評価額(円) *").fill("６００,０００");
  await dialog(page).getByLabel(/評価損益/).fill("");
  await save(page);
  await expect(page.getByText("✓ 達成").first()).toBeVisible();
  await page.getByRole("button", { name: "今月分を記録" }).click();
  await expect(page.getByRole("button", { name: /2027年1月 1,000,000円/ })).toBeVisible();
});

test("物件: 見積もり・収支・写真、ご褒美", async ({ page }) => {
  await start(page);
  await tab(page, "目標");
  await page.getByRole("button", { name: /貸家をはじめる/ }).click();
  await page.locator("section", { hasText: "業者の見積もり" }).getByRole("button", { name: "＋ 追加" }).click();
  await dialog(page).getByLabel("業者名").fill("見本工務店");
  await dialog(page).getByLabel("見積額(円)").fill("1200000");
  await dialog(page).getByLabel("この業者に決定").check();
  await save(page);
  await expect(page.getByRole("button", { name: /見本工務店 ✓ 決定 1,200,000円/ })).toBeVisible();
  const rent = page.locator("section", { hasText: "賃貸の収支" });
  await rent.getByRole("button", { name: "編集" }).click();
  await dialog(page).getByLabel("契約家賃(円/月)").fill("80000");
  await dialog(page).getByLabel("賃貸開始日").fill("2027-01-10");
  await save(page);
  await rent.getByRole("button", { name: "＋ 費用" }).click();
  await dialog(page).getByLabel("内容").fill("管理費");
  await dialog(page).getByLabel("月額(円)").fill("12000");
  await save(page);
  await expect(rent.getByText("月間キャッシュフロー").locator("..")).toContainText("68,000円");
  await expect(page.getByText("月額 80,000円 で賃貸中")).toBeVisible();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("写真を選ぶ").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("img", { name: "物件の写真" })).toBeVisible();
  await restart(page);
  await expect(page.getByRole("img", { name: "物件の写真" })).toBeVisible();
  await tab(page, "目標");
  await page.getByRole("button", { name: /小旅行/ }).click();
  await dialog(page).getByLabel("獲得条件").fill("合格したら");
  await dialog(page).getByLabel("予算(円)").fill("50000");
  await save(page);
  await expect(page.getByRole("button", { name: /小旅行/ })).toContainText("条件: 合格したら");
});

test("バックアップを書き出し、別の内容から復元し、退避データで戻せる", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "設定", exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "バックアップを書き出す(JSON)" }).click()]);
  expect(dl.suggestedFilename()).toBe("life-command-2027-2027-01-11.json");
  const text = readFileSync(await dl.path(), "utf8");
  expect(JSON.parse(text).state).toEqual(sample());
  const other = sample(); other.theme = "別の年";
  await page.getByLabel("バックアップファイル").setInputFiles(file(other));
  await dialog(page).getByRole("button", { name: "入れ替える" }).click();
  await expect(page.getByRole("button", { name: /年間テーマ/ })).toContainText("別の年");
  await page.getByRole("button", { name: /復元の前/ }).click();
  await dialog(page).getByRole("button", { name: "入れ替える" }).click();
  await expect(page.getByRole("button", { name: /年間テーマ/ })).toContainText("挑戦");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "ToDo", exact: true }).first().click()]);
  expect(readFileSync(await csv.path(), "utf8")).toContain("鍵を受け取る");
  await page.getByLabel("旧データのファイル").setInputFiles({ name: "old.json", mimeType: "application/json", buffer: Buffer.from('{"old":1}') });
  await page.getByRole("button", { name: /old.json/ }).click();
  const [old] = await Promise.all([page.waitForEvent("download"), dialog(page).getByRole("button", { name: "元のファイルを取り出す" }).click()]);
  expect(readFileSync(await old.path(), "utf8")).toBe('{"old":1}');
});

test("外部への通信なし・オフライン起動・横にはみ出さない・ライトモード", async ({ page, context }) => {
  const outside: string[] = [];
  page.on("request", (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith("http://localhost:4317")) outside.push(r.url()); });
  await start(page);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const h of ["home", "goals", "goals/g-home", "goals/g-exam", "goals/g-gym", "goals/g-money", "goals/g-free", "todo", "schedule", "settings"]) {
    await page.evaluate((x) => { location.hash = `/${x}`; }, h);
    await page.waitForTimeout(50);
    await fits();
  }
  await page.getByRole("button", { name: "ライト" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await tab(page, "ホーム");
  await expect(page.getByText("挑戦")).toBeVisible();
  expect(outside).toEqual([]);
});
