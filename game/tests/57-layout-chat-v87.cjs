// 時間の上限:900秒
// Version 87:遊ぶ人の指示「レイアウトでメニュー被りがある。簡素化して。また、会話は選択肢ではなく、入力式にして自然な日本語でチャットできるようにして」。
// 1. 宮殿の画面の配置:スマホ縦・スマホ横・PC で、上の欄・右上のボタン・地図・皇帝の札が重ならず、画面に収まる。
//    右上は「宮廷 ▾」と「政務に戻る」だけ。一覧に前と同じ項目(8つの欄・十日・一月・メニュー)が全部ある。
// 2. 人物との会話:文字を打ちこんで話せる。一言ごとに前の「話す」を一度押したのと同じ効き目(同じ日の二度目からは小さい。前からの決まり)。
// 3. 場面の答え:選択肢のボタンは見せず、打ちこんだ言葉に近い答えを選ぶ(手元では語の手がかりで。分からなければ聞き返す)。
// 4. Claude が使えるとき(公開版):近い答えの判断と、自然な返事を Claude に頼む。頼む文に表現の決まり(性的な描写をしない・大人)が入る。
//    王のあいだは、返事の「陛下」も「殿下」に読み替える。数値は前の答えの結果のまま(Claude は数値を決めない)。
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1500)); if (!ok) problems.push(label); };
  const open = async (ctx) => { const p = await (await b.newContext(ctx)).newPage(); p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
    await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
    await p.evaluate(async () => { const g = window.__goko; g.campaign.speed = 0; g.changeSettings({ playerFactionId: 'chu' }); g.enterPalace(); await new Promise(r => setTimeout(r, 1200)); }); return p; };

  // ---------- 1. 配置 ----------
  const lay = [];
  for (const [label, ctx] of [['スマホ縦', { ...devices['iPhone 13'] }], ['スマホ横', { ...devices['iPhone 13 landscape'] }], ['PC', { viewport: { width: 1280, height: 800 } }]]) {
    const p = await open(ctx);
    const r = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms));
      const box = s => { const el = document.querySelector(s); if (!el || getComputedStyle(el).display === 'none') return null; const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const ov = (a, b) => !!(a && b) && !(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]);
      const ins = a => !!a && a[0] >= -1 && a[1] >= -1 && a[2] <= innerWidth + 1 && a[3] <= innerHeight + 1;
      const B = Object.fromEntries(['.ph-top', '.ph-side', '.p2-map', '.p2-emperor'].map(s => [s, box(s)]));
      const overlaps = [['.ph-top', '.ph-side'], ['.p2-map', '.p2-emperor'], ['.ph-top', '.p2-map'], ['.ph-side', '.p2-map'], ['.ph-side', '.p2-emperor']].filter(([a, b]) => ov(B[a], B[b]));
      const visibleSide = [...document.querySelectorAll('.ph-side > button')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.textContent.replace(/\d+$/, ''));
      document.querySelector('.ph-more-btn').click(); await w(100);
      const items = [...document.querySelectorAll('.ph-more [data-s]')].map(e => e.dataset.s).concat([...document.querySelectorAll('.ph-more [data-t]')].map(e => 't' + e.dataset.t), document.querySelector('.ph-more .menu-open') ? ['menu'] : []);
      const moreIn = ins(box('.ph-more'));
      // 地図の場所のボタンが、地図の枠からはみ出さない
      const mb = box('.p2-map'); const mapBtnsIn = [...document.querySelectorAll('.p2-map button')].every(e => { const r = e.getBoundingClientRect(); return r.left >= mb[0] - 1 && r.right <= mb[2] + 1 && r.top >= mb[1] - 1 && r.bottom <= mb[3] + 1; });
      document.querySelector('.ph-more [data-s="roster"]').click(); await w(100);
      const sheet = !document.querySelector('.ph-sheet').hidden && document.querySelector('.ph-more').hidden;
      document.querySelector('.ph-sheet .ph-close').click();
      return { overlaps, inside: Object.values(B).every(ins), visibleSide, items, moreIn, mapBtnsIn, sheet, hscroll: document.documentElement.scrollWidth > innerWidth + 1 }; });
    lay.push({ label, ...r }); await p.close();
  }
  const need = ['harem', 'reports', 'ministers', 'roster', 'incidents', 'children', 'banquet', 'portraits', 't10', 't30', 'menu'];
  check('1 スマホ縦・スマホ横・PC:上の欄・右上・地図・劉皓の札が重ならず画面に収まる。右上は「宮廷 ▾」「政務に戻る」の2つ。一覧に前と同じ項目が全部あり、押すと欄が開いて一覧は閉じる。地図の名前が枠からはみ出さない',
    lay.every(x => !x.overlaps.length && x.inside && x.visibleSide.length === 2 && need.every(k => x.items.includes(k)) && x.moreIn && x.mapBtnsIn && x.sheet && !x.hscroll), lay);

  const p = await open({ viewport: { width: 1280, height: 800 } });
  // ---------- 2. 人物との文字の会話(手元:Claude なし) ----------
  const r2 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, s = g.palace.screen, P = g.campaign.palace;
    window.__gokoChatTest.setChatSampleForTest(null);
    for (const a of ['ladiesStation', 'garden', 'consortQuarters', 'empressPalace', 'corridor']) { s.moveTo(a); if (s.here().length) break; }
    const n = P.npc(s.here()[0].id); g.palace.hud.openNpc(n.id); await w(100);
    const visibleChoices = [...document.querySelectorAll('.ph-panel .ph-say')].length;
    const i0 = n.intimacy; const ta = document.querySelector('.ph-panel .ph-say textarea'); ta.value = 'こんにちは。今日は何をしていたのか聞かせてくれ'; document.querySelector('.ph-panel .ph-say button').click(); await w(300);
    const i1 = n.intimacy; const log1 = [...document.querySelectorAll('.ph-panel .ph-chatlog p')].map(e => e.textContent);
    const ta2 = document.querySelector('.ph-panel .ph-say textarea'); ta2.value = 'もう少し話そう'; document.querySelector('.ph-panel .ph-say button').click(); await w(300);
    const i2 = n.intimacy; const log2 = [...document.querySelectorAll('.ph-panel .ph-chatlog p')].map(e => e.textContent);
    g.palace.hud.closeNpc();
    return { visibleChoices, i0, i1, i2, log1, log2 }; });
  check('2 人物の欄に文字の入力欄がある。打ちこむと自分の言葉と相手の返事が出て、「話す」と同じく親密度が上がる。同じ日の二言目は、前からの決まりどおり効き目が小さい',
    r2.visibleChoices === 1 && r2.i1 > r2.i0 && r2.i2 > r2.i1 && (r2.i2 - r2.i1) < (r2.i1 - r2.i0) && r2.log1.some(t => t.startsWith('劉皓「こんにちは')) && r2.log1.length >= 3 && r2.log2.some(t => t.startsWith('劉皓「もう少し話そう')), r2);

  // ---------- 3. 場面の答えを文字で(手元:語の手がかり) ----------
  const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, H = P.harem;
    window.__gokoChatTest.setChatSampleForTest(null);
    H.queue({ kind: 'meet', hero: 'H1' }); const sc = H.pending().find(x => x.kind === 'meet' && x.hero === 'H1'); g.palace.hud.harem.scene(sc); await w(50);
    const shownChoices = [...document.querySelectorAll('.ph-hscene-box [data-choice]')].filter(e => getComputedStyle(e).display !== 'none').length;
    const kept = [...document.querySelectorAll('.ph-hscene-box [data-choice]')].map(e => e.dataset.choice);
    const ta = document.querySelector('.ph-hscene-box .ph-say textarea'); ta.value = 'あ'; document.querySelector('.ph-hscene-box .ph-say button').click(); await w(200);
    const unsure = document.querySelector('.ph-hscene-box .ph-say-note')?.textContent ?? ''; const stillOpen = !!document.querySelector('.ph-hscene-box .ph-say');
    const ta2 = document.querySelector('.ph-hscene-box .ph-say textarea'); ta2.value = 'いまはまだ早い。また今度にしよう'; document.querySelector('.ph-hscene-box .ph-say button').click(); await w(200);
    const eff = document.querySelector('.ph-hscene-box .ph-effect')?.textContent ?? ''; const st = H.s.heroes.H1.status;
    document.querySelector('[data-a="hclose"]')?.click();
    return { shownChoices, kept, unsure, stillOpen, eff, st, guess: window.__gokoChatTest.guessLocal('一緒に宮へ来てほしい', [{ id: 'ask', label: '迎えたいと伝える(決めるのは本人)' }, { id: 'later', label: 'いまは見送る' }]) }; });
  check('3 場面の選択肢のボタンは見せない(結果の処理のために隠して残す)。意味の分からない言葉なら聞き返し、場面は開いたまま。「いまはまだ早い。また今度」は「見送る」の結果になる。「一緒に宮へ来てほしい」は「迎えたい」と判断',
    r3.shownChoices === 0 && r3.kept.join() === 'ask,later' && /はかりかねて/.test(r3.unsure) && r3.stillOpen && /見送りました/.test(r3.eff) && r3.st === 'declined' && r3.guess === 'ask', r3);

  // ---------- 4. Claude が使えるとき(代わりの関数で確かめる) ----------
  const r4 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, H = P.harem;
    const prompts = []; const fake = async (input, opts) => { prompts.push(String(input)); opts?.onText?.({ text: '陛下、うれしゅうございます', delta: '' }); return { text: '陛下、うれしゅうございます。お供いたします。' }; };
    fake.json = async (input) => { prompts.push(String(input)); return { id: 'ask', sure: 0.9 }; };
    window.__gokoChatTest.setChatSampleForTest(fake);
    H.s.heroes.H2.status = 'waiting'; H.queue({ kind: 'meet', hero: 'H2' }); const sc = H.pending().find(x => x.kind === 'meet' && x.hero === 'H2'); const tries0 = H.s.heroes.H2.tries;
    g.palace.hud.harem.scene(sc); await w(50);
    const ta = document.querySelector('.ph-hscene-box .ph-say textarea'); ta.value = 'あなたの琴を、もっと近くで聞いていたい'; document.querySelector('.ph-hscene-box .ph-say button').click(); await w(300);
    const line = document.querySelector('.ph-hscene-box .ph-talk p[data-claude="1"]')?.textContent ?? ''; const you = document.querySelector('.ph-hscene-box .ph-you')?.textContent ?? '';
    const tries1 = H.s.heroes.H2.tries; const st = H.s.heroes.H2.status;
    document.querySelector('[data-a="hclose"]')?.click(); window.__gokoChatTest.setChatSampleForTest(undefined);
    return { line, you, tries0, tries1, st, rules: prompts.some(t => t.includes('性的な行為の描写はしない')) && prompts.some(t => t.includes('大人の女性')), asked: prompts.length }; });
  check('4 Claude が使えるとき:近い答え(迎えたい)を Claude が選び、その答えの結果(本人が決める)がそのまま進む。返事は Claude の自然な言葉で、王のあいだは「陛下」が「殿下」に読み替わる。頼む文に表現の決まりと「大人」が入る',
    r4.asked >= 2 && r4.tries1 === r4.tries0 + 1 && ['entered', 'declined'].includes(r4.st) && /殿下、うれしゅうございます/.test(r4.line) && !/陛下/.test(r4.line) && /劉皓「あなたの琴/.test(r4.you) && r4.rules, r4);

  console.log('errors:', errs.slice(0, 3));
  check('5 ページの誤りが出ない', errs.length === 0, errs.slice(0, 3));
  await b.close();
  if (problems.length) { console.log('問題:', problems); process.exit(1); }
})();
