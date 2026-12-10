import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

type W = { __store: { state: any; emit(): void }; __scene: any };
const state = (p: Page) => p.evaluate(() => (window as unknown as W).__store.state);

/** 単色の PNG を作る（テスト用の画像。実際の立ち絵の代わり） */
function png(w: number, h: number, rgb: [number, number, number]) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function newGame(p: Page) {
  await p.goto('/');
  await p.evaluate(() => Promise.all(['toho-ryoshu', 'toho-ryoshu-images'].map((n) => new Promise((r) => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(null); }))));
  await p.reload();
  await p.getByTestId('new-game').click();
  await p.getByTestId('family').fill('李');
  await p.getByTestId('given').fill('天佑');
  await p.getByTestId('start').click();
  await p.waitForFunction(() => !!(window as unknown as W).__scene?.player);
}

async function talkTo(p: Page, id: string) {
  await p.evaluate((id) => {
    const w = window as unknown as W;
    const s = w.__store.state;
    s.clock.speed = 0;
    const t = s.characters[id].position.tile;
    const g = w.__scene.grid;
    const n = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })).find((q) => g.walkable(q.x, q.y));
    s.player.pos = { x: n.x * 32 + 16, y: n.y * 32 + 26 };
  }, id);
  await p.evaluate((id) => (window as unknown as { __uiBus: { emit(e: unknown): void } }).__uiBus.emit({ type: 'talk', charId: id }), id);
  await expect(p.getByTestId('talk')).toBeVisible();
}

test('立ち絵を表情ごとに読み込み、奴隷身分には首輪を重ねて表示する', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('menu-人物').click();
  await page.getByTestId('card-C013').click();
  await page.getByTestId('open-images').click();
  await page.getByTestId('slot-normal').locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png(90, 120, [200, 60, 60]) });
  await expect(page.getByTestId('slot-normal')).toHaveClass(/filled/);
  await page.getByTestId('img-bulk').setInputFiles([1, 2].map((i) => ({ name: `b${i}.png`, mimeType: 'image/png', buffer: png(90, 120, [60, 60 * i, 200]) })));
  await expect(page.getByTestId('slot-smile')).toHaveClass(/filled/);
  await expect(page.getByTestId('slot-laugh')).toHaveClass(/filled/);
  await expect(page.locator('.collar-edit .collar-ov')).toBeVisible(); // 選択中の画像に首輪の位置合わせ
  // 再読み込みしても残る（IndexedDB に保存）
  await page.getByLabel('閉じる').click();
  await page.getByTestId('menu-記録').click();
  await page.getByTestId('save-slot1').click();
  await expect(page.getByRole('status')).toContainText('記録1に保存しました');
  await page.reload();
  await page.getByText('セーブ一覧').click();
  await page.getByTestId('load-slot1').click();
  await page.waitForFunction(() => !!(window as unknown as W).__scene?.player);
  await page.getByTestId('menu-人物').click();
  await expect(page.getByTestId('card-C013').locator('.portrait.real')).toBeVisible();
});

test('会話で感情に合う立ち絵・背景・首輪が表示され、命令に従う', async ({ page }) => {
  await newGame(page);
  const fac = await page.evaluate(() => (window as unknown as W).__store.state.characters.C013.position.facility);
  await page.evaluate(() => { const s = (window as unknown as W).__store.state; s.clock.speed = 0; });
  await page.getByTestId('menu-more').click();
  await page.getByTestId('full-画像').click();
  await page.getByTestId('img-char').selectOption('C013');
  await page.getByTestId('slot-smile').locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png(90, 120, [200, 60, 60]) });
  await expect(page.getByTestId('slot-smile')).toHaveClass(/filled/);
  // 首輪の位置を保存した画像にだけ、ゲームが首輪を描き足す
  await page.getByTestId('slot-smile').click();
  await page.getByRole('button', { name: 'この画像に保存' }).click();
  await expect(page.getByTestId('img-msg')).toContainText('首輪の位置を保存しました');
  await page.locator('.chip', { hasText: '背景' }).click();
  await page.getByTestId(`bg-${fac}`).locator('input[type=file]').first().setInputFiles({ name: 'bg.png', mimeType: 'image/png', buffer: png(160, 90, [30, 90, 60]) });
  await expect(page.getByTestId(`bg-${fac}`).locator('label.has')).toHaveCount(1);
  await page.getByLabel('閉じる').click();
  await talkTo(page, 'C013');
  await expect(page.locator('.talk-portrait.real img')).toBeVisible();
  await expect(page.locator('.talk-portrait .collar-ov')).toBeVisible();
  await expect(page.getByTestId('talk-bg')).toHaveAttribute('data-user-bg', '1');
  await page.getByTestId('talk-order-btn').click();
  await expect(page.getByTestId('talk-order-btn')).toContainText('命令する');
  await page.getByTestId('order-follow').click();
  await expect(page.getByTestId('talk-line')).toContainText('かしこまりました、ご主人様');
  expect((await state(page)).characters.C013.order.kind).toBe('follow');
  await expect(page.getByTestId('talk-order')).toContainText('ついて来い');
});

test('背景を読み込んでいない施設でも、描画した背景が表示され、会話ログが見られる', async ({ page }) => {
  await newGame(page);
  await talkTo(page, 'C001');
  await expect(page.getByTestId('talk-bg')).toHaveAttribute('style', /data:image\/jpeg/);
  await expect(page.getByTestId('talk-bg')).toHaveAttribute('data-user-bg', '0');
  await page.getByTestId('talk-thanks').click();
  await page.getByTestId('talk-log-btn').click();
  await expect(page.getByTestId('talk-log')).toContainText('いつもご苦労だな');
  // 会話画面の部品が画面からはみ出さない
  const vp = page.viewportSize()!;
  for (const sel of ['.vn-box', '.vn-menu', '.vn-name']) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
  }
});

test('会話中の立ち絵は全身が画面に収まり、文字と重ならない（縦長・横長の画像とも）', async ({ page }) => {
  await newGame(page);
  for (const [w, h] of [[1024, 1536], [1086, 1448], [160, 90]] as const) {
    await page.evaluate(() => { const s = (window as unknown as W).__store.state; s.clock.speed = 0; });
    await page.getByTestId('menu-more').click();
    await page.getByTestId('full-画像').click();
    await page.getByTestId('img-char').selectOption('C023');
    const slot = page.getByTestId('slot-normal');
    await slot.locator('input[type=file]').first().setInputFiles({ name: `p${w}.png`, mimeType: 'image/png', buffer: png(w, h, [180, 120, 140]) });
    await expect(slot).toHaveClass(/filled/);
    const baked = w === 1024; // 首輪が描き込まれた画像：ゲームの首輪を重ねない
    await slot.click();
    if (baked) await page.getByTestId('collar-baked').check();
    await page.getByRole('button', { name: 'この画像に保存' }).click();
    await expect(page.getByTestId('img-msg')).toContainText('保存しました');
    await page.getByLabel('閉じる').click();
    await talkTo(page, 'C023');
    await expect(page.locator('.vn-portrait .collar-ov')).toHaveCount(baked ? 0 : 1);
    // どの表情でも、未設定なら「通常」の画像へフォールバックする
    await expect(page.locator('.vn-portrait .art-box img')).toBeVisible();
    const r = await page.evaluate(() => {
      const rect = (q: string) => { const b = document.querySelector(q)!.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      return { art: rect('.vn-portrait .art-box'), others: ['.vn-box', '.vn-name', '.vn-place', '.vn-menu'].map(rect), vw: innerWidth, vh: innerHeight };
    });
    expect(r.art.l).toBeGreaterThanOrEqual(0); expect(r.art.t).toBeGreaterThanOrEqual(0);
    expect(r.art.r).toBeLessThanOrEqual(r.vw); expect(r.art.b).toBeLessThanOrEqual(r.vh + 0.5);
    for (const o of r.others) {
      const overlap = r.art.l < o.r && o.l < r.art.r && r.art.t < o.b && o.t < r.art.b;
      expect(overlap).toBe(false);
    }
    await page.getByTestId('talk-close').click();
    await page.getByTestId('menu-more').click();
    await page.getByTestId('full-画像').click();
    await page.getByTestId('img-char').selectOption('C023');
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'すべて削除' }).click();
    await expect(page.getByTestId('slot-normal')).not.toHaveClass(/filled/);
    await page.getByLabel('閉じる').click();
  }
});

test('読み込んだ顔が人物一覧と地図に出て、未設定の人物は地図で描いた顔を使わない', async ({ page }) => {
  await newGame(page);
  await page.evaluate(() => { (window as unknown as W).__store.state.clock.speed = 0; });
  // 未設定：地図上は名前の一文字の丸（描いた顔なし）
  expect(await page.evaluate(() => (window as unknown as W).__scene.npcs.get('C005').sprite.texture.key)).toBe('npc_C005_free');
  await page.getByTestId('menu-more').click();
  await page.getByTestId('full-画像').click();
  await page.getByTestId('img-char').selectOption('C005');
  await page.getByTestId('slot-normal').locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png(200, 300, [200, 160, 150]) });
  await expect(page.getByTestId('slot-normal')).toHaveClass(/filled/);
  // 顔の位置を調整して保存
  await page.getByTestId('slot-normal').click();
  await page.getByTestId('face-y').fill('0.3');
  await page.getByTestId('face-save').click();
  await expect(page.getByTestId('img-msg')).toContainText('顔の位置を保存しました');
  await page.getByLabel('閉じる').click();
  await page.getByTestId('menu-人物').click();
  await expect(page.getByTestId('card-C005').locator('.face-thumb')).toBeVisible();
  await expect(page.getByTestId('card-C001').locator('.face-thumb')).toHaveCount(0);
  await page.getByLabel('閉じる').click();
  // 地図：朴の近くへ行くと、顔写真入りのスプライトに切り替わる
  await page.evaluate(() => { const s = (window as unknown as W).__store.state; const t = s.characters.C005.position.tile; s.player.pos = { x: t.x * 32 + 16, y: t.y * 32 + 60 }; });
  await page.waitForFunction(() => /^npc_C005_free_f/.test((window as unknown as W).__scene.npcs.get('C005').sprite.texture.key));
});

test('首輪の位置を保存していない画像には、ゲームが首輪を描き足さない', async ({ page }) => {
  await newGame(page);
  await page.getByTestId('menu-more').click();
  await page.getByTestId('full-画像').click();
  await page.getByTestId('img-char').selectOption('C023');
  await page.getByTestId('img-bulk').setInputFiles([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: png(80, 120, [150, 20 * i, 90]) })));
  await expect(page.getByTestId('slot-sleepy')).toHaveClass(/filled/);
  await page.getByLabel('閉じる').click();
  await talkTo(page, 'C023');
  await expect(page.locator('.vn-portrait .art-box img')).toBeVisible();
  await expect(page.locator('.vn-portrait .collar-ov')).toHaveCount(0);
});

test('画像セットを読み込むと、表情・顔の位置つきで一度に登録される（不正な項目は無視）', async ({ page }) => {
  await newGame(page);
  const data = (rgb: [number, number, number]) => 'data:image/png;base64,' + png(60, 90, rgb).toString('base64');
  const pack = { format: 'toho-ryoshu-images', version: 1, images: [
    { key: 'char:C010:normal', data: data([200, 100, 100]), face: { x: 0.5, y: 0.2, s: 0.3 } },
    { key: 'char:C010:smile', data: data([100, 200, 100]) },
    { key: '../evil', data: data([0, 0, 0]) },
    { key: 'char:C011:normal', data: 'javascript:alert(1)' },
  ] };
  await page.getByTestId('menu-more').click();
  await page.getByTestId('full-画像').click();
  await page.getByTestId('pack-import').setInputFiles({ name: 'set.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack)) });
  await expect(page.getByTestId('img-msg')).toContainText('2枚の画像を読み込みました');
  await page.getByTestId('img-char').selectOption('C010');
  await expect(page.getByTestId('slot-normal')).toHaveClass(/filled/);
  await expect(page.getByTestId('slot-smile')).toHaveClass(/filled/);
  await page.getByTestId('img-char').selectOption('C011');
  await expect(page.getByTestId('slot-normal')).not.toHaveClass(/filled/);
  // 画像の無い人物は、描いた顔ではなくヴェールの影で表示
  await page.getByLabel('閉じる').click();
  await page.getByTestId('menu-人物').click();
  await expect(page.getByTestId('card-C010').locator('.face-thumb')).toBeVisible();
  await expect(page.getByTestId('card-C011').locator('.ph-badge')).toHaveText('画像未設定');
});

test('会話は文字を入力して話しかけられ、返事とログが残る（変換中の Enter では送らない）', async ({ page }) => {
  await newGame(page);
  await talkTo(page, 'C009');
  const input = page.getByTestId('talk-input');
  await input.fill('今日も綺麗だな');
  await page.getByTestId('talk-send').click();
  await expect(page.getByTestId('talk-line')).toContainText('ご主人様');
  await expect(input).toHaveValue('');
  const first = await page.getByTestId('talk-line').textContent();
  // 変換中（compositionstart〜end）の Enter では送信しない
  await input.fill('好きな食べ物は');
  await input.dispatchEvent('compositionstart');
  await input.press('Enter');
  await expect(input).toHaveValue('好きな食べ物は');
  await input.dispatchEvent('compositionend');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByTestId('talk-line')).not.toHaveText(first!);
  // 話題の例から選んでも話しかけられる
  await page.getByTestId('talk-topics-btn').click();
  await page.getByTestId('talk-topics').getByRole('button', { name: '一緒に散歩しよう' }).click();
  await page.getByTestId('talk-log-btn').click();
  await expect(page.getByTestId('talk-log')).toContainText('ご主人様：今日も綺麗だな');
  await expect(page.getByTestId('talk-log')).toContainText('ご主人様：一緒に散歩しよう');
  // 会話は記憶に残る
  expect((await state(page)).characters.C009.memory.longTerm.some((m: { kind: string }) => m.kind === '会話')).toBe(true);
});

test('会話は直前の流れを受けて続く（問いかけ→答え→好みを覚える）', async ({ page }) => {
  await newGame(page);
  await talkTo(page, 'C010');
  const input = page.getByTestId('talk-input');
  await input.fill('元気か'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('お変わりございませんか');
  await page.waitForTimeout(900);
  await input.fill('少し疲れた'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('お持ちいたしましょうか');
  await page.waitForTimeout(900);
  await input.fill('頼む'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText(/お持ちいたします|お淹れいたします/);
  await page.waitForTimeout(900);
  await input.fill('俺は桃が好きだ'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('桃');
  expect((await state(page)).flags['playerLike:C010']).toBe('桃');
});

test('AI会話を有効にすると中継サーバーの返事を使い、つながらない時はオフラインで返事する', async ({ page }) => {
  const bodies: any[] = [];
  let fail = false;
  await page.route('https://relay.example/**', async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
    bodies.push({ pass: req.headers()['x-relay-pass'], body: req.postDataJSON() });
    if (fail) return r.fulfill({ status: 502, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":"network"}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ text: 'ご主人様、星がきれいな夜でございますね。', expr: 'shy' }) });
  });
  await newGame(page);
  // 設定画面から URL と合言葉を入れる（APIキーの欄はない）
  await page.evaluate(() => localStorage.setItem('toho-ryoshu-ai', JSON.stringify({ enabled: true, url: 'https://relay.example/', pass: 'aikotoba' })));
  await talkTo(page, 'C010');
  const input = page.getByTestId('talk-input');
  await input.fill('今夜は星が見えるな'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('星がきれいな夜');
  expect(bodies[0].pass).toBe('aikotoba');
  expect(bodies[0].body.input).toBe('今夜は星が見えるな');
  expect(bodies[0].body.character.名前).toBeTruthy();
  expect(JSON.stringify(bodies[0])).not.toMatch(/sk-ant|apiKey|api_key/);
  await page.waitForTimeout(900);
  // 2回目は直前のやりとりを履歴として渡す
  await input.fill('そうだな'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('星がきれいな夜');
  expect(bodies[1].body.history).toEqual([{ role: 'user', text: '今夜は星が見えるな' }, { role: 'assistant', text: 'ご主人様、星がきれいな夜でございますね。' }]);
  await page.waitForTimeout(900);
  fail = true;
  await input.fill('元気か'); await input.press('Enter');
  await expect(page.getByTestId('talk-ai-note')).toContainText('オフライン');
  await expect(page.getByTestId('talk-line')).toContainText('ご主人様');
  await expect(page.getByTestId('talk-line')).not.toContainText('星がきれい');
});

test('設定画面にAI会話の欄があり、APIキーではなくURLと合言葉を保存する', async ({ page }) => {
  await newGame(page);
  await page.getByRole('button', { name: '目録' }).click();
  await page.getByRole('button', { name: /設定/ }).first().click();
  await page.getByTestId('ai-enabled').check();
  await page.getByTestId('ai-url').fill('https://relay.example/');
  await page.getByTestId('ai-pass').fill('aikotoba');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('toho-ryoshu-ai')!));
  expect(saved).toEqual({ enabled: true, url: 'https://relay.example/', pass: 'aikotoba' });
});

test('内蔵AI（模擬モデル）を有効にすると、オフラインの返事を言い直して使い、決まりに合わない言い直しは使わない', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__localOut = 'ご主人様、お声をかけていただき、まことに嬉しゅうございます。ご主人様はいかがでございますか？';
    w.__localPrompts = [];
    w.__tohoLocalFactory = async (_id: string, onP: (p: number, t: string) => void) => {
      onP(0.4, 'ダウンロード中'); onP(1, '完了');
      return { complete: async (p: string) => { w.__localPrompts.push(p); return w.__localOut; } };
    };
  });
  await newGame(page);
  // 設定画面で有効にして準備する
  await page.getByRole('button', { name: '目録' }).click();
  await page.getByRole('button', { name: /設定/ }).first().click();
  await page.getByTestId('local-enabled').check();
  await page.getByTestId('local-model').selectOption('qwen05');
  await page.getByTestId('local-prepare').click();
  await expect(page.getByTestId('local-status')).toContainText('準備できました');
  await page.getByTestId('local-test').click();
  await expect(page.getByTestId('local-msg')).toContainText('動きました');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toho-ryoshu-local-ai2')!))).toEqual({ enabled: true, model: 'qwen05' });
  await page.getByLabel('閉じる').click();
  await talkTo(page, 'C010');
  const input = page.getByTestId('talk-input');
  await input.fill('元気か'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('まことに嬉しゅうございます');
  const prompt = await page.evaluate(() => (window as any).__localPrompts.at(-1));
  expect(prompt).toContain('下書き：「');
  expect(prompt).toContain('ご主人様の言葉：「元気か」');
  await page.waitForTimeout(900);
  // くだけた言い直しは捨てて、オフラインの返事を出す
  await page.evaluate(() => { (window as any).__localOut = 'ご主人様、まあまあだよ！'; });
  await input.fill('今日は何をしていた'); await input.press('Enter');
  await expect(page.getByTestId('talk-line')).toContainText('ご主人様');
  await expect(page.getByTestId('talk-line')).not.toContainText('まあまあだよ');
});

test('内蔵AIの準備中にページが落ちていたら、次に開いた時に止めて案内する', async ({ page }) => {
  await newGame(page);
  await page.evaluate(() => {
    localStorage.setItem('toho-ryoshu-local-ai2', JSON.stringify({ enabled: true, model: 'jpn' }));
    localStorage.setItem('toho-ryoshu-local-ai-guard', JSON.stringify({ model: 'jpn', at: Date.now() }));
  });
  await page.getByRole('button', { name: '目録' }).click();
  await page.getByRole('button', { name: /設定/ }).first().click();
  await expect(page.getByTestId('local-status')).toContainText('ページが落ちました');
  await expect(page.getByTestId('local-enabled')).not.toBeChecked();
});
