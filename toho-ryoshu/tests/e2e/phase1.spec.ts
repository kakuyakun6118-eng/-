import { expect, test, type Page } from '@playwright/test';

type W = { __store: { state: any; emit(): void }; __scene: any };
const state = (p: Page) => p.evaluate(() => (window as unknown as W).__store.state);

async function newGame(p: Page, family = '李', given = '天佑') {
  await p.goto('/');
  await p.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('toho-ryoshu'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }));
  await p.reload();
  await p.getByTestId('new-game').click();
  await p.getByTestId('family').fill(family);
  await p.getByTestId('given').fill(given);
  await p.getByTestId('start').click();
  await p.waitForFunction(() => !!(window as unknown as W).__scene?.player);
}

/** 仮想ジョイスティックを指で倒したまま ms ミリ秒 */
async function joystick(p: Page, dx: number, dy: number, ms: number) {
  const box = (await p.getByTestId('joystick').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await p.mouse.move(cx, cy);
  await p.mouse.down();
  await p.mouse.move(cx + dx * 45, cy + dy * 45, { steps: 3 });
  await p.waitForTimeout(ms);
  await p.mouse.up();
}

test('主人公の名前を自由に設定でき、画面に反映される', async ({ page }) => {
  await newGame(page, '司馬', '月華');
  await expect(page.locator('.hud-time b')).toHaveText('司馬 月華');
  const s = await state(page);
  expect(s.player.familyName + s.player.givenName).toBe('司馬月華');
  expect(s.journal[0].text).toContain('司馬月華様');
});

test('仮想ジョイスティックで移動でき、壁は通り抜けない', async ({ page }) => {
  await newGame(page);
  const before = (await state(page)).player.pos;
  await joystick(page, 1, 0, 700);
  const after = (await state(page)).player.pos;
  expect(after.x).toBeGreaterThan(before.x + 40);
  // 北回廊から上（扉のない壁）へ押し続けても回廊から出ない
  await joystick(page, 0, -1, 1500);
  const s = await state(page);
  expect(Math.floor((s.player.pos.y - 10) / 32)).toBeGreaterThanOrEqual(12);
});

test('時間が進み、停止・早送りが効く', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('speed-16').click();
  const m0 = (await state(page)).clock.minute;
  await page.waitForTimeout(1500);
  const m1 = (await state(page)).clock.minute;
  expect(m1 - m0).toBeGreaterThan(10);
  await page.getByTestId('speed-0').click();
  const m2 = (await state(page)).clock.minute;
  await page.waitForTimeout(800);
  expect((await state(page)).clock.minute).toBe(m2);
});

test('人物一覧に30人が並び、詳細を開ける', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('menu-人物').click();
  await expect(page.locator('.char-card')).toHaveCount(30);
  await page.getByTestId('card-C013').click();
  await expect(page.getByRole('dialog')).toContainText('タマル');
  await expect(page.getByRole('dialog')).toContainText('銀製の首輪');
});

test('高速移動して女性に話しかけると「ご主人様」と呼ばれる', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('speed-0').click();
  // 侍女長の居場所へ高速移動し、隣に立って話す
  await page.evaluate(() => {
    const w = window as unknown as W;
    const s = w.__store.state;
    const t = s.characters.C001.position.tile;
    const g = w.__scene.grid;
    const n = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })).find((q) => g.walkable(q.x, q.y));
    s.player.pos = { x: n.x * 32 + 16, y: n.y * 32 + 26 };
  });
  await page.getByTestId('btn-talk').click();
  await expect(page.getByTestId('talk')).toBeVisible();
  await expect(page.getByTestId('talk-line')).toContainText('ご主人様');
  // 会話中は操作部品が隠れ、速度が通常でも時間が止まる
  await expect(page.getByTestId('joystick')).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as W).__store.state.clock.speed = 1; });
  const m = (await state(page)).clock.minute;
  await page.waitForTimeout(700);
  expect((await state(page)).clock.minute).toBe(m);
  await page.getByTestId('talk-close').click();
  await expect(page.getByTestId('talk')).toHaveCount(0);
});

test('人事画面から解放すると首輪が外れ、身分が解放民になる', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('menu-人事').click();
  await page.getByTestId('staff-C014').click();
  await page.getByTestId('free-btn').click();
  await page.getByTestId('free-confirm').click();
  const c = (await state(page)).characters.C014;
  expect(c.legalStatus).toBe('解放民');
  expect(c.statusOrnament).toBeNull();
  await expect(page.getByTestId('free-btn')).toHaveCount(0);
  // マップ用スプライトも首輪なしに切り替わる
  await page.locator('.close').click();
  await page.evaluate(() => { const w = window as unknown as W; const t = w.__store.state.characters.C014.position.tile; w.__store.state.player.pos = { x: t.x * 32 + 16, y: t.y * 32 + 60 }; });
  await page.waitForTimeout(500);
  const key = await page.evaluate(() => (window as unknown as W).__scene.npcs.get('C014').sprite.texture.key);
  expect(key).toBe('npc_C014_free');
});

test('手動セーブして、タイトルから読み込める', async ({ page }) => {
  await newGame(page, '王', '景');
  await page.getByTestId('speed-16').click();
  await page.waitForTimeout(800);
  await page.getByTestId('menu-記録').click();
  await page.getByTestId('save-slot2').click();
  await expect(page.getByRole('status')).toContainText('記録2に保存しました');
  const saved = await state(page);
  await page.reload();
  await page.getByText('セーブ一覧').click();
  await page.getByTestId('load-slot2').click();
  await page.waitForFunction(() => !!(window as unknown as W).__scene?.player);
  const loaded = await state(page);
  expect(loaded.player.givenName).toBe('景');
  expect(loaded.clock.day).toBe(saved.clock.day);
  expect(Math.abs(loaded.clock.minute - saved.clock.minute)).toBeLessThan(30);
});

test('画面がはみ出さず、ページ全体がスクロールしない', async ({ page }) => {
  await newGame(page);
  const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
  expect(dims.sw).toBeLessThanOrEqual(dims.w);
  expect(dims.sh).toBeLessThanOrEqual(dims.h);
  // 上部の操作部品が互いに重ならない（縦・横どちらの配置でも）
  const boxes = await page.evaluate(() => ['.crest', '.hud-time', '.speed', '.hud-menu', '.hud-tr'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    expect(a[0] < b[2] - 0.5 && b[0] < a[2] - 0.5 && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5, `${i}と${j}が重なる`).toBe(false);
    expect(Math.max(a[2], b[2])).toBeLessThanOrEqual(dims.w);
  }
});

test('人物一覧が画面内に収まり、スクロールで30人目まで見られる', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('menu-人物').click();
  const r = await page.evaluate(() => { const pb = document.querySelector('.panel-body')!; const pn = document.querySelector('.panel')!.getBoundingClientRect(); return { bottom: pn.bottom, vh: innerHeight, sh: pb.scrollHeight, ch: pb.clientHeight }; });
  expect(r.bottom).toBeLessThanOrEqual(r.vh);
  expect(r.sh).toBeGreaterThan(r.ch);
  // 指でなぞってスクロール
  const box = (await page.locator('.panel-body').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2, y0 = box.y + box.height * 0.8;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - i * box.height * 0.05 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.querySelector('.panel-body')!.scrollTop)).toBeGreaterThan(50);
  await page.getByTestId('card-C030').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('card-C030')).toBeInViewport();
});

test('地面タップで経路移動できる', async ({ page }) => {
  await newGame(page);
  const before = (await state(page)).player.pos;
  const vp = page.viewportSize()!;
  await page.touchscreen.tap(vp.width / 2 + 120, vp.height / 2 + 4);
  await page.waitForTimeout(1500);
  const after = (await state(page)).player.pos;
  expect(after.x).toBeGreaterThan(before.x + 60);
});
