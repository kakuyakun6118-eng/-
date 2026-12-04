// 時間の上限:900秒
// Version 88:遊ぶ人の指示「お忍びで街に繰り出せ、そこで複数のイベント用意。会話可能で皇帝と悟られずに恋愛可能。街で会える登場する女性を増やす。西域の女性も追加可能」。
// 1. 「宮廷 ▾」から「お忍びで街へ」。朝・昼・夕に出られ、夜は出られない。戻ると刻が一つ進む。同じ刻に二度は出られない。
// 2. 街の女性は8人(うち西域4人)。全員が架空で大人(18歳以上)。出会い・三つの話・告白・正体・宮に迎える文がそろう。
// 3. 画面:場所を選ぶと女性が出て、出会いの場面に文字で答えられる。
// 4. 文字の会話:好意が上がる。「朕」などと口をすべらせると疑いが上がり、満ちると正体が知れる。
// 5. 悟られずに恋人になれる(想いを告げると、決めるのは本人)。正体を明かし、本人が望めば宮に入る(妃として宮の人物に加わる)。
// 6. 街の出来事が起きる(8種類)。金や記録が変わり、同じ外出で同じ出来事は二度起きない。
// 7. セーブとロードで街の状態が残る。8. 公開版で Claude に頼む文に「皇帝だとは知らない」と偽名・表現の決まりが入る。
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1500)); if (!ok) problems.push(label); };
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  await p.evaluate(async () => { const g = window.__goko; g.campaign.speed = 0; g.changeSettings({ playerFactionId: 'chu' }); g.enterPalace(); await new Promise(r => setTimeout(r, 800)); window.__gokoChatTest.setChatSampleForTest(null); });

  // ---------- 1. 出かける・戻る ----------
  const r1 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, T = P.town, hud = g.palace.hud;
    const inDrawer = !!document.querySelector('.ph-more [data-s="town"]');
    P.slot = 3; const night = T.canGo();
    g.campaign.day = Math.floor(g.campaign.day) + 0.25; P.slot = 1; hud.sheet('town'); await w(50); const btn = document.querySelector('[data-a="towngo"]'); const btnOk = btn && !btn.disabled; btn.click(); await w(100);
    const open = hud.town.isOpen && !document.querySelector('.tw').hidden; const slot0 = P.slot;
    document.querySelector('.tw-back').click(); await w(50);
    const slot1 = P.slot; const closed = !hud.town.isOpen;
    P.slot = 1; T.s.lastOut = Math.floor(g.campaign.day) * 4 + 1; const twice = T.canGo();
    T.s.lastOut = -1;
    return { inDrawer, night, btnOk, open, slot0, slot1, closed, twice }; });
  check('1 「宮廷 ▾」に「お忍びで街へ」がある。夜は出られない(宮門)。昼に出ると街の画面が開き、「宮へ戻る」で閉じて刻が一つ進む。同じ刻に二度は出られない',
    r1.inDrawer && /宮門/.test(r1.night) && r1.btnOk && r1.open && r1.slot1 === r1.slot0 + 1 && r1.closed && /もう街へ出ました/.test(r1.twice), r1);

  // ---------- 2. 8人の女性 ----------
  const r2 = await p.evaluate(() => { const g = window.__goko, P = g.campaign.palace, T = P.town; const y = P.year();
    const gs = T.constructor === undefined ? [] : null; const list = window.__gokoTown?.TOWN_GIRLS ?? [];
    return { n: list.length, west: list.filter(x => x.west).length, minAge: Math.min(...list.map(x => y - x.born)), full: list.every(x => x.meet.choices.length >= 2 && x.episodes.length === 3 && x.episodes.every(e => e.choices.length >= 2) && x.confess.yes && x.confess.no && x.reveal.warm && x.reveal.cold && x.invite.yes && x.invite.no),
      origins: list.filter(x => x.west).map(x => x.origin), events: (window.__gokoTown?.TOWN_EVENTS ?? []).length }; });
  check('2 街の女性は8人で、うち4人が西域の出(ソグド・亀茲・于闐・波斯)。全員が大人(18歳以上)。出会い・三つの話・告白・正体・宮に迎える文がそろう。街の出来事は8種類',
    r2.n === 8 && r2.west === 4 && r2.minAge >= 18 && r2.full && r2.events === 8, r2);

  // ---------- 3. 画面で出会う ----------
  const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, c = g.campaign, P = c.palace, T = P.town, hud = g.palace.hud;
    P.slot = 1; T.s.lastOut = -1; hud.town.open(); let spot = null;
    for (let d = 0; d < 20 && !spot; d++) { for (const s of ['tavern', 'caravan', 'teahouse', 'market', 'books', 'herbs', 'temple', 'ferry']) { T.s.spot = s; if (T.here().some(x => !T.st(x.id).met)) { spot = s; break; } } if (!spot) c.day += 1; }
    hud.town.render(); await w(50);
    const card = [...document.querySelectorAll('.tw-card')].find(e => !T.st(e.dataset.girl).met); const id = card.dataset.girl; const nameHidden = /見知らぬ娘/.test(card.textContent); card.click(); await w(50);
    const sceneShown = !!document.querySelector('.tw-panel .tw-scene[data-kind="meet"]'); const hiddenBtns = [...document.querySelectorAll('.tw-scene [data-choice]')].every(e => getComputedStyle(e).display === 'none');
    const label = document.querySelector('.tw-scene [data-choice]').textContent;
    const ta = document.querySelector('.tw-panel .ph-say textarea'); ta.value = label; document.querySelector('.tw-panel .ph-say button').click(); await w(200);
    const met = T.st(id).met; const eff = document.querySelector('.tw-scene .ph-effect')?.textContent ?? '';
    const inside = (() => { const r = document.querySelector('.tw').getBoundingClientRect(); return r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1; })();
    return { spot, id, nameHidden, sceneShown, hiddenBtns, met, eff, inside }; });
  check('3 街の画面:場所に女性が出る(出会う前は「見知らぬ娘」)。押すと出会いの場面が出て、選択肢は見せず、文字で答えると出会いが済む。画面に収まる(スマホ縦)',
    !!r3.spot && r3.nameHidden && r3.sceneShown && r3.hiddenBtns && r3.met && /好意/.test(r3.eff) && r3.inside, r3);
  await p.screenshot({ path: require('path').join(__dirname, 'out', '58-town-phone.png') });

  // ---------- 4. 文字の会話と、口のすべり ----------
  const r4 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, T = g.campaign.palace.town, hud = g.palace.hud;
    const id = Object.keys(T.s.girls).find(k => T.st(k).met); document.querySelector('[data-a="twnext"]')?.click(); await w(50);
    document.querySelector(`.tw-card[data-girl="${id}"]`)?.click(); await w(50);
    const a0 = T.st(id).aff; const ta = document.querySelector('.tw-panel .ph-say textarea'); ta.value = '君の笛はとても上手だね'; document.querySelector('.tw-panel .ph-say button').click(); await w(200);
    const a1 = T.st(id).aff; const s0 = T.st(id).sus;
    const log1 = [...document.querySelectorAll('.tw-panel .ph-chatlog p')].map(e => e.textContent);
    const ta2 = document.querySelector('.tw-panel .ph-say textarea'); ta2.value = '朕は、後宮よりこの街が好きだ'; document.querySelector('.tw-panel .ph-say button').click(); await w(200);
    const s1 = T.st(id).sus; const eff = [...document.querySelectorAll('.tw-panel .ph-effect')].map(e => e.textContent).pop();
    for (let i = 0; i < 4 && !T.st(id).known; i++) T.talk(id, '朕の宮中では');
    return { id, a0, a1, s0, s1, eff, known: T.st(id).known, log1 }; });
  check('4 文字の会話で好意が上がる(褒め言葉は多め)。「朕」「後宮」と口をすべらせると疑いが上がり、そう表示される。疑いが満ちると正体が知れる',
    r4.a1 >= r4.a0 + 6 && r4.s0 === 0 && r4.s1 === 40 && /口がすべった/.test(r4.eff) && r4.known && r4.log1.some(t => t.startsWith('楊玄「')), r4);

  // ---------- 5. 悟られずに恋人 → 正体を明かす → 宮に迎える ----------
  const r5 = await p.evaluate(async () => { const g = window.__goko, c = g.campaign, P = c.palace, T = P.town;
    const id = 'T5'; const st = T.st(id); st.met = true; st.known = false; st.sus = 0; st.trust = 60;
    // 三つの話を進める(好意は話の条件に合わせて上げる)
    const seen = [];
    for (let k = 0; k < 3; k++) { st.aff = [15, 35, 60][k]; const sc = T.scene(id); seen.push(sc?.kind + ':' + sc?.sc.title); T.answer(id, 'ep', sc.sc.choices[0].id); }
    st.aff = 90; let conf = null; for (let i = 0; i < 8 && !st.lover; i++) { st.coolUntil = undefined; conf = T.confess(id); }
    const secret = st.secret === true && st.lover && !st.known;
    const inviteBefore = T.invite(id);
    const rev = T.reveal(id);
    let inv = null; for (let i = 0; i < 8 && st.status === 'town'; i++) inv = T.invite(id);
    const n = P.npcs.find(x => x.town === id);
    return { seen, secret, inviteBefore, rev: typeof rev === 'string' ? rev : rev.warm, status: st.status, npc: n && [n.name, n.rank, n.bond, n.title, n.portrait], here: T.here('tavern').some(x => x.id === id), person: !!(n && g.campaign.court.added?.some(x => x.id === n.personId)) }; });
  check('5 西域の安娜蜜と三つの話を進め、正体を知られないまま想いを告げて恋人になれる(悟られずに結ばれた)。宮に迎えるには正体を明かす必要がある。明かすと受け入れ、本人が望めば才人として宮に入り、街からは消える',
    r5.seen.length === 3 && r5.seen.every(s => s.startsWith('ep:')) && r5.secret && /正体を明かす必要/.test(r5.inviteBefore) && r5.rev === true && r5.status === 'palace' && r5.npc && r5.npc[1] === 'consort' && r5.npc[2] === 'spouse' && r5.npc[4] === 'T5' && !r5.here, r5);

  // ---------- 6. 街の出来事 ----------
  const r6 = await p.evaluate(async () => { const g = window.__goko, c = g.campaign, P = c.palace, T = P.town; const f = c.factionStates[P.factionId];
    const ev = window.__gokoTown.TOWN_EVENTS.find(e => e.id === 'caravan'); const g0 = f.gold;
    const a = T.answerEvent(ev, 'buy'); const g1 = f.gold; const again = T.answerEvent(ev, 'ask');
    // 女性の関わる出来事(酔漢・詩会・灯籠・通り雨)は、出会った人がその場にいるときだけ起きるので、全員と出会ったことにして確かめる
    for (const x of window.__gokoTown.TOWN_GIRLS) if (T.st(x.id).status === 'town') T.st(x.id).met = true; T.s.evDone = {};
    let found = 0; const seen = new Set(); for (let d = 0; d < 60; d++) { c.day += 1; for (const s of ['market', 'teahouse', 'temple', 'ferry', 'caravan', 'tavern', 'books', 'herbs']) { for (const sl of [0, 1, 2]) { P.slot = sl; const e = T.eventAt(s); if (e) { found++; seen.add(e.id); } } } }
    return { a: typeof a === 'string' ? a : a.effect, gold: g0 - g1, again, found, kinds: [...seen] }; });
  check('6 街の出来事:隊商で玻璃の器を買うと金が15減り記録に残る。同じ外出で同じ出来事は二度起きない。日と場所と刻によって、いろいろな出来事が起きる(5種類以上)',
    r6.gold === 15 && /玻璃/.test(r6.a) && /もう済みました/.test(r6.again) && r6.found > 10 && r6.kinds.length >= 5, r6);

  // ---------- 7. セーブとロード ----------
  const r7 = await p.evaluate(async () => { const g = window.__goko, P = g.campaign.palace, T = P.town; const before = JSON.stringify(T.s.girls); T.s.out = true;
    const sv = g.buildSave(); g.applySave(sv); await new Promise(r => setTimeout(r, 800)); const T2 = g.campaign.palace.town;
    return { same: JSON.stringify(T2.s.girls) === before, out: T2.s.out, npc: !!g.campaign.palace.npcs.find(x => x.town === 'T5') }; });
  check('7 セーブとロードで、街の女性の状態と宮に入った人が残る(読み込むと宮から始まる)', r7.same && r7.out === false && r7.npc, r7);

  // ---------- 8. Claude に頼む文 ----------
  const r8 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, T = P.town, hud = g.palace.hud;
    const prompts = []; const fake = async (input) => { prompts.push(String(input)); return { text: 'まあ、楊玄さま。今日もいらしたのね。' }; }; fake.json = async (i) => { prompts.push(String(i)); return { id: null }; };
    window.__gokoChatTest.setChatSampleForTest(fake);
    const id = 'T1'; const st = T.st(id); st.met = true; st.known = false; st.ep = 3; st.aff = 30;
    P.slot = 1; T.s.lastOut = -1; T.s.out = false; hud.town.open(); const gg = window.__gokoTown.TOWN_GIRLS.find(x => x.id === id);
    await hud.town.chat(gg, 'こんにちは。また来たよ'); await w(50);
    window.__gokoChatTest.setChatSampleForTest(undefined); document.querySelector('.tw-back')?.click();
    const t = prompts[0] ?? '';
    return { n: prompts.length, unaware: /皇帝だとは知らない/.test(t), alias: /楊玄/.test(t), rules: /性的な行為の描写はしない/.test(t) && /大人の女性/.test(t), reply: document.querySelector('.tw-panel .ph-her[data-claude="1"]')?.textContent ?? 'closed' }; });
  check('8 公開版(Claude を使うとき):頼む文に「皇帝だとは知らない」・偽名「楊玄」・表現の決まり(性的な描写をしない・大人)が入る',
    r8.n >= 1 && r8.unaware && r8.alias && r8.rules, r8);

  console.log('errors:', errs.slice(0, 3));
  check('9 ページの誤りが出ない', errs.length === 0, errs.slice(0, 3));
  await b.close();
  if (problems.length) { console.log('問題:', problems); process.exit(1); }
})();
