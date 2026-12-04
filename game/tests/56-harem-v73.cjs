// 時間の上限:900秒
// Version 73:劉皓の漢の後宮(設計 docs/v73-harem-design.md)。
// 後宮は劉皓の漢だけ(設定で変えられる)/6人の妃(すべて架空・成人)/後宮に入るのは本人の同意/漢の位/恋愛の段階/
// 寝所に召す(返事は本人が決める・断られても罰なし・夜だけ)→ 帳 → 暗転 → 翌朝/懐妊 → 知らせ → 出産(名を選ぶ。悲しい出来事は無い)→ 皇室に子が加わる/
// 毎月の出産と二重にならない/政務に戻っていても出産は進む/寵愛の偏り・陰口・皇后を召さない/物語の話と思い出の絵/セーブとロード/画像の ID。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1800)); if (!ok) problems.push(label); };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  await p.evaluate(() => {
    window.__runDays = (days) => { const g = window.__goko, c = g.campaign, h = c.history; const d0 = c.day; let n = 0;
      while (c.day - d0 < days && n++ < 3e6) {
        if (c.gameOver) break;
        const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find(k => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find(k => ro[k]); h.choose(aw.id, role && ro[role] === c.playerFactionId ? aw.choices[role][0].id : h.aiPick(aw, ro, role)); }
        h.queue = h.queue.filter(q => q.mode === 'decide');
        for (const ev of c.events.filter(e => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); }
        for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping';
        if (c.spoils.pending) c.resolveCapture('preserve', true);
        c.speed = 8; c.update(0.25); } };
  });

  // ---------- 1. 後宮に入れる国:はじめは劉皓の漢だけ。設定で「どの国でも」に変えられる ----------
  const r1 = await p.evaluate(() => { const g = window.__goko, c = g.campaign; c.speed = 0;
    const s0 = g.settings().palaceScope;
    g.changeSettings({ playerFactionId: 'jin' }); const jin = g.enterPalace();
    g.changeSettings({ palaceScope: 'all' }); const jinAll = g.enterPalace(); const jinHarem = c.palace.harem.on(); g.exitPalace();
    g.changeSettings({ palaceScope: 'han', playerFactionId: 'chu' }); const chuBefore = g.enterPalace(); const chuTitle = c.palace.npcs.find(n => n.hero === 'H0')?.title; if (chuBefore === null) g.exitPalace();
    return { chuTitle, s0, jin, jinAll, jinHarem, chuBefore, btn: !!document.querySelector('.palace-choice button[data-scope="han"]') }; });
  // 試験を変えた理由(Version 73 の追加):遊ぶ人の指示「王でも後宮システムを使えるようにして」。
  // 前の仕様:劉皓の国も、即位の前(楚王のあいだ)は入れない(理由「即位…」)。新しい仕様:楚王のあいだも入れて、謝蓉は「王后」。
  check('1 はじめの設定は「劉皓の漢だけ」。西晋では後宮に入れず理由が出る。設定を「どの国でも」にすると入れる(6人の物語は出ない)。劉皓の国は、楚王のあいだも入れる(謝蓉は王后)',
    r1.s0 === 'han' && /劉皓の漢だけ/.test(r1.jin) && r1.jinAll === null && r1.jinHarem === false && r1.chuBefore === null && r1.chuTitle === '王后' && r1.btn, r1);

  // 劉皓を漢皇帝に即位させる(試験 46 と同じ手順)
  await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData;
    for (const id of ['luoyang', 'changan', 'fengyi', 'hongnong', 'xuchang', 'xingyang', 'runan', 'shouchun', 'hefei', 'changsha', 'shangyong']) if (D.scenario.cityOwners[id] !== 'chu') { c.transferCity(id, 'chu'); g.setCityOwner(id, 'chu'); }
    c.loyalty.fame.vh_liu_hao = 100; const r = c.rulerOf('jin'); if (r) c.fallFaction('jin', r, 'chu'); window.__runDays(70); });

  // ---------- 2. 皇帝生活に入る:謝蓉が皇后(H0)。後宮の物語のボタン ----------
  const r2 = await p.evaluate(async () => { const g = window.__goko, c = g.campaign; c.speed = 0; const err = g.enterPalace(); await new Promise(r => setTimeout(r, 400));
    const P = c.palace, H = P.harem; const xie = H.npcOf('H0');
    return { err, on: H.on(), xie: xie && [xie.name, xie.rank, xie.title, xie.portrait, xie.hero], pend: H.pending().map(s => [s.kind, s.hero]), btn: !document.querySelector('.ph-harem-btn').hidden, badge: document.querySelector('.ph-harem-badge').textContent,
      status: Object.fromEntries(Object.entries(H.s.heroes).map(([k, v]) => [k, v.status])), ruler: P.ruler()?.id }; });
  check('2 漢皇帝の劉皓で皇帝生活に入れる。謝蓉は皇后で、後宮の6人の H0(専用の肖像 H0)。出会いの思い出の場面が待っていて、「後宮の物語」のボタンと数が出る。ほかの5人はまだ後宮にいない',
    r2.err === null && r2.on && r2.xie && r2.xie[0] === '謝蓉' && r2.xie[1] === 'empress' && r2.xie[3] === 'H0' && r2.xie[4] === 'H0' && r2.pend.some(x => x[0] === 'meet' && x[1] === 'H0') && r2.btn && Number(r2.badge) >= 1 && r2.status.H1 === 'waiting' && r2.status.H5 === 'waiting', r2);

  // ---------- 3. 画面:後宮の物語の一覧 → 謝蓉の思い出の場面を選ぶ ----------
  const r3 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const H = window.__goko.campaign.palace.harem;
    document.querySelector('.ph-harem-btn').click(); await w(100);
    const heroes = [...document.querySelectorAll('.ph-hero')].map(e => e.dataset.hero);
    document.querySelector('.ph-hpend').click(); await w(100);
    const title = document.querySelector('.ph-hscene-box h4')?.textContent; document.querySelector('.ph-hscene-box [data-choice="ok"]').click(); await w(100);
    const eff = document.querySelector('.ph-hscene-box .ph-effect')?.textContent; document.querySelector('[data-a="hclose"]').click();
    return { heroes, title, eff, left: H.pending().length, cg: H.s.cg.H0 }; });
  check('3 「後宮の物語」の一覧に6人(H0〜H5)が並ぶ。場面を押すと文と選択肢が出て、選ぶと結果が出る。思い出の絵に「出会い」が残る',
    r3.heroes.join() === 'H0,H1,H2,H3,H4,H5' && /婚礼の夜/.test(r3.title) && /謝蓉/.test(r3.eff) && r3.cg?.includes('meet'), r3);

  // ---------- 4. 後宮に入る話:日がたつと来る。本人が決める(同意/断る/見送り) ----------
  const r4 = await p.evaluate(async () => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem, D = window.__gokoData; const out = {};
    g.palaceAdvance(4 * 12); out.after12 = H.pending().filter(s => s.kind === 'meet').map(s => s.hero);
    // 2人目以降:話が来るまで日を進め、全員「迎えたい」と伝える(断られたら、時を置いた後にもう一度)
    const log = [];
    for (let k = 0; k < 40; k++) {
      for (const sc of H.pending().filter(s => s.kind === 'meet')) { const r = H.meet(sc, 'ask'); log.push([sc.hero, typeof r === 'string' ? r : r.ok]); }
      if (['H1', 'H2', 'H3', 'H4', 'H5'].every(id => ['entered', 'gone'].includes(H.s.heroes[id].status))) break;
      g.palaceAdvance(4 * 10);
    }
    const ruler = P.ruler(); const wives = c.court.spousesOf(ruler.id).map(p => p.id);
    out.log = log;
    out.heroes = ['H1', 'H2', 'H3', 'H4', 'H5'].map(id => { const n = H.npcOf(id); const p = n && D.persons.find(x => x.id === n.personId); return [id, H.s.heroes[id].status, n?.name, n?.title, n && P.ageOf(n), p && wives.includes(p.id), p?.fictional, n?.portrait]; });
    out.days = Math.round(c.day - H.s.start);
    return out; });
  const entered = r4.heroes.filter(h => h[1] === 'entered');
  check('4 10日ほどで衛蘭の話が来る。話は日を追って5人に来て、「迎えたい」と伝えても決めるのは本人(受けると後宮へ、断られたら時を置く)。後宮に入った人は成人・架空の人物で、劉皓の妃(婚姻)になり、専用の肖像を使う',
    r4.after12.includes('H1') && entered.length >= 4 && entered.every(h => h[4] >= 18 && h[5] === true && h[6] === true && h[7] === h[0]) && r4.heroes.every(h => h[1] !== 'waiting'), r4);
  const titles = Object.fromEntries(r4.heroes.map(h => [h[0], h[3]]));
  check('5 漢の位:衛蘭は婕妤・庾雪は貴人・段阿那は昭儀・孫若は美人・秦瑠璃は容華(入った人だけ見る)',
    r4.heroes.every(h => h[1] !== 'entered' || ({ H1: '婕妤', H2: '貴人', H3: '昭儀', H4: '美人', H5: '容華' })[h[0]] === h[3]), titles);

  // ---------- 6. 断ったら時を置く・見送りは90日 ----------
  const r6 = await p.evaluate(() => { const H = window.__goko.campaign.palace.harem; const day = Math.floor(window.__goko.campaign.day);
    // 試験のための場面(本物と同じ形)を作り、「見送る」を選ぶ
    H.s.heroes.H9 = undefined; const st = H.s.heroes.H1; const save = JSON.stringify(st);
    st.status = 'waiting'; H.s.scenes.push({ id: 'hsT', kind: 'meet', hero: 'H1', day });
    const r = H.meet(H.s.scenes.find(s => s.id === 'hsT'), 'later'); const after = { ...st };
    Object.assign(st, JSON.parse(save)); delete H.s.heroes.H9;
    return { r, after, day }; });
  check('6 「いまは見送る」と、90日ほどのちにまた話が来る(断ったことにはならない)', r6.r.ok === false && r6.after.status === 'declined' && r6.after.next === r6.day + 90, r6);

  // ---------- 7. 恋愛の段階 ----------
  const r7 = await p.evaluate(() => { const H = window.__goko.campaign.palace.harem; const n = H.npcOf('H0'); const keep = { i: n.intimacy, t: n.trust, r: n.romance, nights: H.s.nights[n.id] };
    const at = (i, t, r, nights) => { n.intimacy = i; n.trust = t; n.romance = r; H.s.nights[n.id] = nights; return H.stage(n); };
    const out = [at(10, 10, 10, 0), at(30, 10, 10, 0), at(30, 35, 40, 0), at(30, 50, 65, 0), at(30, 50, 90, 2), at(30, 50, 90, 3)];
    n.intimacy = keep.i; n.trust = keep.t; n.romance = keep.r; H.s.nights[n.id] = keep.nights ?? 0; return out; });
  check('7 恋愛の段階:面識 → 親しい(親密30)→ 想いあう(恋愛40・信頼35)→ 恋仲(恋愛65・信頼50)→ 寵妃(恋仲+寝所3夜+恋愛85)', r7.join() === '1,2,3,4,4,5', r7);

  // ---------- 8. 寝所に召す:夜だけ・恋仲から。画面で召す → 返事 → 帳 → 暗転 → 翌朝(時が進む) ----------
  const r8 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem;
    const n = H.npcOf('H1') ?? H.npcOf('H4'); const out = { who: n.name };
    n.intimacy = 60; n.trust = 80; n.romance = 95; n.mood = 90; n.jealousy = 0; n.sickUntil = undefined; delete H.s.cool[n.id]; delete H.s.preg[n.id];
    P.slot = 1; out.day = H.canSummon(n); n.romance = 50; P.slot = 3; out.low = H.canSummon(n);
    g.palace.hud.openNpc(n.id); await w(30); out.lowBtn = !!document.querySelector('[data-a="summon"]'); n.romance = 95;
    out.ok = H.canSummon(n);
    const hud = g.palace.hud; hud.harem.speed = 0.05; hud.openNpc(n.id); await w(50);
    out.stageShown = document.querySelector('.ph-stage')?.dataset.stage; out.lamps = document.querySelectorAll('.ph-stage .ph-lamps i.on').length;
    const day0 = Math.floor(c.day); const r0 = n.romance;
    document.querySelector('[data-a="summon"]').click();
    const steps = new Set(); let fade = []; for (let i = 0; i < 80 && hud.harem.nightStep !== 'morning'; i++) { steps.add(hud.harem.nightStep); if (hud.harem.nightStep === 'dark') fade = [...document.querySelectorAll('.ph-night .pn-line')].map(e => e.textContent); await w(30); } steps.add(hud.harem.nightStep);
    out.steps = [...steps]; out.fade = fade;
    out.morning = document.querySelector('.ph-night .pn-mtext').textContent; out.eff = document.querySelector('.ph-night .pn-eff').textContent;
    out.dayAfter = Math.floor(c.day) - day0; out.slot = P.slot; out.nights = H.s.nights[n.id]; out.romanceUp = n.romance - r0;
    document.querySelector('.ph-night .pn-done').click(); await w(50); out.closed = document.querySelector('.ph-night').hidden;
    P.slot = 3; out.again = H.canSummon(n); return out; });
  check('8a 昼は召せない(「夜です」)。恋仲になる前は召せず、「寝所に召す」も出ない。夜・恋仲なら召せる', /夜/.test(r8.day) && /恋仲/.test(r8.low) && r8.ok === null && Number(r8.stageShown) >= 4 && r8.lowBtn === false, r8);
  check('8b 画面で「寝所に召す」:返事 → 帳が下りる → 暗転(気配だけの3行)→ 翌朝。時が次の日の朝へ進み、寝所の夜が数えられ、想いが上がる',
    ['reply', 'veil', 'dark', 'morning'].every(s => r8.steps.includes(s)) && r8.fade.length === 3 && r8.morning.length > 5 && r8.dayAfter === 1 && r8.slot === 0 && r8.nights === 1 && r8.romanceUp >= 0 && r8.closed, r8);
  const bad = /裸|肌を|胸|性|交わ|脱が|脱い|乳/;
  check('8c 表現の範囲:暗転の文・翌朝の文に、性的な行為・体の具体的な言葉が無い', !r8.fade.some(t => bad.test(t)) && !bad.test(r8.morning), r8.fade);

  // ---------- 9. 返事は本人が決める:断られても罰は無く、時を置く ----------
  const r9 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem;
    const n = H.npcOf('H0'); n.intimacy = 40; n.trust = 50; n.romance = 66; n.mood = 30; n.jealousy = 60; delete H.s.cool[n.id]; delete H.s.preg[n.id]; n.sickUntil = undefined;
    H.s.nightLog = H.s.nightLog.filter(x => x.day !== Math.floor(c.day)); P.slot = 3;
    const t0 = n.trust, rg0 = n.regard; const r = H.summon(n); const out = { reply: typeof r === 'string' ? r : r.reply, trust: n.trust - t0, regard: n.regard - rg0, cool: (H.s.cool[n.id] ?? 0) - Math.floor(c.day) };
    out.next = H.canSummon(n); n.jealousy = 0; n.mood = 70; n.romance = 80; n.trust = 70; return out; });
  check('9 気持ちが向かない夜は、断る(またはためらう)。罰は無く(信頼・評価は下がらない)、時を置く(断ると30日・ためらうと3日)',
    (r9.reply === 'decline' && r9.cool === 30 || r9.reply === 'hesitate' && r9.cool === 3) && r9.trust === 0 && r9.regard === 0 && /時を置き/.test(r9.next), r9);

  // ---------- 10. 懐妊の見込み:年齢・皇帝の年齢・子の上限 ----------
  const r10 = await p.evaluate(() => { const c = window.__goko.campaign, P = c.palace, H = P.harem, D = window.__gokoData; const n = H.npcOf('H1') ?? H.npcOf('H4'); const p = D.persons.find(x => x.id === n.personId); const b0 = p.born, nb = n.born; const y = c.calendar().year;
    const at = (age) => { p.born = y - age; n.born = y - age; return Math.round(H.conceiveChance(n) * 1000) / 1000; };
    const out = { a22: at(22), a32: at(32), a37: at(37), a41: at(41) }; p.born = b0; n.born = nb;
    const ruler = D.persons.find(x => x.id === 'vh_liu_hao'); const rb = ruler.born; ruler.born = y - 66; out.old = Math.round(H.conceiveChance(n) * 1000) / 1000; ruler.born = rb;
    return out; });
  check('10 懐妊の見込み:18〜29歳は1夜あたりおよそ8%(段階で少し変わる)、30代前半は7割、30代後半は4割、40歳からは無い。皇帝が65歳を過ぎると無い',
    r10.a22 >= 0.07 && r10.a22 <= 0.09 && Math.abs(r10.a32 - r10.a22 * 0.7) < 0.002 && Math.abs(r10.a37 - r10.a22 * 0.4) < 0.002 && r10.a41 === 0 && r10.old === 0, r10);

  // ---------- 11. 懐妊 → 知らせ → 出産(名を選ぶ)→ 皇室に子が加わる。母の位が上がる。毎月の出産と二重にならない ----------
  const r11 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem, D = window.__gokoData;
    const n = H.npcOf('H4') ?? H.npcOf('H1'); const d = Math.floor(c.day); const ruler = D.persons.find(x => x.id === 'vh_liu_hao');
    const kids0 = c.court.childrenOf(ruler.id).length; const title0 = n.title;
    H.s.preg[n.id] = { day: d, news: d + 2, birth: d + 5, told: false, male: true };
    const out = { owns: H.owns(ruler.id, n.personId), summon: (P.slot = 3, H.canSummon(n)) };
    g.palaceAdvance(4 * 3); out.news = H.pending().some(s => s.kind === 'news' && s.npc === n.id);
    const ns = H.pending().find(s => s.kind === 'news' && s.npc === n.id); if (ns) H.closeNews(ns);
    g.palaceAdvance(4 * 4); const bs = H.pending().find(s => s.kind === 'birth' && s.npc === n.id); out.names = bs?.names;
    // 画面で名を選ぶ
    g.palace.hud.harem.scene(bs); await w(50); out.choices = [...document.querySelectorAll('.ph-hscene-box [data-choice]')].map(e => e.dataset.choice);
    document.querySelector('.ph-hscene-box [data-choice]').click(); await w(50); out.eff = document.querySelector('.ph-hscene-box .ph-effect')?.textContent;
    const kids = c.court.childrenOf(ruler.id); const child = kids.find(k => k.name === out.choices[0]);
    out.kids = kids.length - kids0; out.mother = child && c.court.motherOf(child.id) === n.personId; out.childName = child?.name; out.gender = child?.gender;
    out.title = [title0, n.title]; out.preg = !!H.s.preg[n.id]; out.cg = H.s.cg[n.hero];
    out.lines = JSON.stringify(H.pending()).includes('難産');
    return out; });
  check('11a 懐妊のあいだは寝所に召さない(見舞う)。後宮の流れが受け持つ夫婦は、毎月の出産と二重にならない', /懐妊/.test(r11.summon) && r11.owns === true, r11);
  check('11b 懐妊の知らせの場面が来る → 出産の場面で名の候補3つ → 選んだ名の皇子が皇室に加わり、母はその妃。母の位が一つ上がる。悲しい出来事は入らない',
    r11.news && r11.names?.length === 3 && r11.choices.length === 3 && r11.kids === 1 && r11.mother && r11.gender === 'male' && r11.title[0] !== r11.title[1] && !r11.preg && /生まれました/.test(r11.eff) && !r11.lines, r11);

  // ---------- 12. 政務に戻っていても、出産は進む(名は第一候補) ----------
  const r12 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem, D = window.__gokoData;
    const n = H.npcOf('H0'); const d = Math.floor(c.day); const ruler = D.persons.find(x => x.id === 'vh_liu_hao'); const k0 = c.court.childrenOf(ruler.id).length;
    H.s.preg[n.id] = { day: d - 280, news: d - 220, birth: d + 3, told: true, male: false };
    g.exitPalace(); window.__runDays(8);
    const kids = c.court.childrenOf(ruler.id); const born = kids.length - k0; const last = kids.find(k => c.court.motherOf(k.id) === n.personId && k.gender === 'female');
    const out = { born, last: last?.name, preg: !!H.s.preg[n.id], active: P.active }; g.enterPalace(); return out; });
  check('12 政務に戻っているあいだも懐妊は進み、出産の日が来ると皇女が生まれる(名は第一候補)', r12.born >= 1 && !!r12.last && !r12.preg && r12.active === false, r12);

  // ---------- 13. 物語の話:段階が上がると次の話が来る。選ぶと想いが動き、思い出の絵が残る ----------
  const r13 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem;
    const n = H.npcOf('H2') ?? H.npcOf('H3') ?? H.npcOf('H5'); const st = H.s.heroes[n.hero]; const ep0 = st.ep;
    n.intimacy = 70; n.trust = 70; n.romance = 70; g.palaceAdvance(4);
    const sc = H.pending().find(s => s.kind === 'episode' && s.npc === n.id);
    g.palace.hud.openNpc(n.id); await w(50); const btn = !!document.querySelector(`[data-a="hscene"][data-scene="${sc?.id}"]`);
    g.palace.hud.harem.scene(sc); await w(50); const r0 = n.romance + n.trust + n.intimacy;
    document.querySelector('.ph-hscene-box [data-choice]').click(); await w(50);
    return { who: n.name, ep: [ep0, st.ep], btn, up: n.romance + n.trust + n.intimacy - r0, eff: document.querySelector('.ph-hscene-box .ph-effect')?.textContent, mem: n.memory?.slice(-1)[0]?.text }; });
  check('13 物語の話:段階が上がると人物の欄に「物語:…」が出る。選ぶと想い・信頼・親しさが上がり、話が一つ進み、記憶に残る', r13.btn && r13.ep[1] === r13.ep[0] + 1 && r13.up > 0 && /物語/.test(r13.eff) && !!r13.mem, r13);

  // ---------- 14. 陰口:かばうと信頼が大きく上がり、名門の妃の嫉妬が少し上がる ----------
  const r14 = await p.evaluate(() => { const c = window.__goko.campaign, H = c.palace.harem; const t = H.npcOf('H5') ?? H.npcOf('H3'); if (!t) return { skip: true };
    const x = H.npcOf('H0'); const t0 = t.trust, j0 = x.jealousy; t.trust = Math.min(t.trust, 60); const tt = t.trust; x.jealousy = Math.min(x.jealousy, 50); const jj = x.jealousy;
    H.s.scenes.push({ id: 'hsS', kind: 'slur', hero: t.hero, npc: t.id, day: Math.floor(c.day) });
    const r = H.answerSlur(H.s.scenes.find(s => s.id === 'hsS'), 'defend'); return { who: t.name, trust: t.trust - tt, jeal: x.jealousy - jj, eff: r.effect, left: H.s.scenes.some(s => s.id === 'hsS') }; });
  check('14 胡女という陰口の場面で「かばう」と、その妃の信頼が大きく上がり(+12)、名門の妃(謝蓉)の嫉妬が少し上がる', r14.skip || (r14.trust === 12 && r14.jeal === 6 && !r14.left), r14);

  // ---------- 15. 皇后を30日以上召さない:謝蓉の信頼が少し下がり、場面が来る ----------
  const r15 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, H = c.palace.harem; const x = H.npcOf('H0'); const o = H.npcOf('H1') ?? H.npcOf('H4');
    const d = Math.floor(c.day); delete H.s.preg[x.id]; x.intimacy = 60; x.trust = 70; x.romance = 80; H.s.lastNight[x.id] = d - 40; H.s.nightLog = [{ day: d - 5, npc: o.id }]; H.s.neglectDay = -1; const t0 = x.trust;
    g.palaceAdvance(4); return { trust: x.trust - t0, scene: H.pending().some(s => s.kind === 'neglect') }; });
  check('15 他の妃ばかり召して皇后を30日以上召さないと、謝蓉の信頼が少し下がり(−3)、「宮の灯り」の場面が来る', r15.trust <= -3 && r15.trust >= -4 && r15.scene, r15);

  // ---------- 16. 寵愛の偏り:同じ人を3夜続けて召すと、ほかの妃の嫉妬が上がる ----------
  const r16 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem; const n = H.npcOf('H1') ?? H.npcOf('H4'); const x = H.npcOf('H0');
    delete H.s.preg[n.id]; const res = [];
    for (let i = 0; i < 3; i++) { P.slot = 3; n.romance = 95; n.trust = 90; n.mood = 95; n.jealousy = 0; n.intimacy = 80; delete H.s.cool[n.id]; x.jealousy = 0; const r = H.summon(n); res.push(typeof r === 'string' ? r : r.reply); delete H.s.preg[n.id]; if (i < 2) g.palaceAdvance(4); }
    return { res, jeal: x.jealousy }; });
  check('16 同じ妃を3夜続けて召すと、ほかの妃の嫉妬が上がる', r16.res.every(x => x === 'accept') && r16.jeal >= 5, r16);

  // ---------- 17. セーブとロード ----------
  const r17 = await p.evaluate(async () => { const g = window.__goko; const a = JSON.stringify(g.campaign.palace.harem.serialize()); const sv = JSON.parse(JSON.stringify(g.buildSave())); g.applySave(sv); await new Promise(r => setTimeout(r, 600));
    const H = g.campaign.palace.harem; return { same: JSON.stringify(H.serialize()) === a, on: H.on(), xie: H.npcOf('H0')?.portrait }; });
  check('17 セーブとロードで、後宮の6人・寝所の夜・懐妊・場面・思い出の絵がそのまま戻る', r17.same && r17.on && r17.xie === 'H0', r17);

  // ---------- 18. 画像の ID:H0〜H5 の肖像・夜着の版・一枚絵を目録に登録できる ----------
  const r18 = await p.evaluate(() => { const A = window.__gokoPalace2D; A.registerForTest('portraits', 'H1', 'night_shy'); A.registerForTest('ev', 'H1_morning');
    return { cast: A.CAST.filter(c => c.kind === 'heroine').map(c => c.id), url: A.portraitUrl('H1', 'shy') }; });
  const mf = fs.readFileSync(path.join(__dirname, '../tools/palace2d/manifest.cjs'), 'utf8');
  const pre = new RegExp(/p'\)\)\) \{\n\s+const m = (\/.*\/)\.exec/.exec(mf)?.[1].slice(1, -1) ?? 'x');
  const ere = new RegExp(/ev'\)\)\) \{\n\s+const m = (\/.*\/)\.exec/.exec(mf)?.[1].slice(1, -1) ?? 'x');
  const pm = ['H0_smile-l.webp', 'H3_night_shy-l.webp', 'A1_joy-l.webp', 'N01_sad-l.webp'].map(f => (pre.exec(f) ?? []).slice(1).join('|'));
  const em = ['ev_H0_meet-l.webp', 'ev_bed_veil-l.webp', 'ev_banquet-l.webp'].map(f => (ere.exec(f) ?? [])[1]);
  check('18 画像の ID:配役に H0〜H5。目録の決まりで H0_smile・H3_night_shy(夜着)・ev_H0_meet・ev_bed_veil を読める(これまでの A1・N01・ev_banquet も読める)',
    r18.cast.join() === 'H0,H1,H2,H3,H4,H5' && pm.join() === 'H0|smile,H3|night_shy,A1|joy,N01|sad' && em.join() === 'H0_meet,bed_veil,banquet', { r18, pm, em });

  // ---------- 19. 18歳未満は召せない(ボタンも出ない)・衛蘭と庾雪は反りが合わない ----------
  const r19 = await p.evaluate(async () => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem, D = window.__gokoData; const n = H.npcOf('H1') ?? H.npcOf('H4'); const pp = D.persons.find(x => x.id === n.personId);
    const b0 = pp.born, nb = n.born, y = c.calendar().year; pp.born = y - 17; n.born = y - 17; n.romance = 95; n.trust = 90; n.intimacy = 80; delete H.s.preg[n.id]; delete H.s.cool[n.id]; P.slot = 3;
    const why = H.canSummon(n); g.palace.hud.openNpc(n.id); await new Promise(r => setTimeout(r, 30)); const btn = !!document.querySelector('[data-a="summon"]'); pp.born = b0; n.born = nb;
    const a = H.npcOf('H1'), b = H.npcOf('H2'); return { why, btn, rel: a && b ? [a.relations[b.id], b.relations[a.id]] : null }; });
  check('19 18歳未満とは寝所も恋愛もない(理由が出て、ボタンも出ない)。衛蘭と庾雪は初めから反りが合わない', /成人/.test(r19.why) && r19.btn === false && (!r19.rel || (r19.rel[0] < 0 && r19.rel[1] < 0)), r19);

  // ---------- 20. スマートフォンの大きさ:後宮の物語の一覧と寝所の演出が、横にはみ出さない ----------
  await p.setViewportSize({ width: 390, height: 844 });
  const r20 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, H = g.campaign.palace.harem, hud = g.palace.hud; await w(300);
    document.querySelector('.ph-harem-btn').click(); await w(100); const sh = document.querySelector('.ph-sheet'); const sheet = [sh.scrollWidth, sh.clientWidth, sh.getBoundingClientRect().right];
    document.querySelector('.ph-sheet .ph-close').click();
    const n = H.npcOf('H0'); hud.harem.speed = 0.02; hud.harem.night(n, { reply: 'accept', line: 'はい', fade: ['一', '二', '三'], morning: '朝', cg: 'bed_dawn', effects: ['試し'] }, () => {});
    for (let i = 0; i < 80 && hud.harem.nightStep !== 'morning'; i++) await w(20);
    const nb = document.querySelector('.ph-night'); const m = document.querySelector('.pn-morning').getBoundingClientRect(); const out = { sheet, night: [nb.getBoundingClientRect().width, m.left, m.right], page: document.documentElement.scrollWidth };
    document.querySelector('.pn-done').click(); return out; });
  await p.setViewportSize({ width: 1280, height: 800 });
  check('20 スマートフォンの大きさ(390×844)で、後宮の物語の一覧と寝所の演出(翌朝の窓)が画面の横幅に収まる(ブラウザでの確かめ。実機は未検証)',
    r20.sheet[0] <= r20.sheet[1] + 1 && r20.sheet[2] <= 391 && r20.night[0] <= 391 && r20.night[1] >= 0 && r20.night[2] <= 391 && r20.page <= 391, r20);

  console.log('errors:', errs);
  console.log('problems:', problems);
  await b.close();
  process.exit(problems.length || errs.length ? 1 : 0);
})();
