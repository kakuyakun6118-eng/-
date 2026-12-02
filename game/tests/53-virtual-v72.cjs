// 時間の上限:1800秒
// Version 72:劉皓の廟号「聖祖」と、後継の皇帝の廟号・諡号(漢の歴代皇帝と重ねない)、楚の宮廷での皇帝僭称の防止、
// 地図の上で都市・関所を選んで攻撃、劉淵の漢を304年に強く、史実重視での史実どおりの建国・即位、捕らわれた人を取り戻す外交、
// 地図の北への拡大(モンゴル高原・漠北の牧地)。
const { chromium } = require('playwright');
// 漢(前漢・後漢・蜀漢・劉淵の漢)の歴代皇帝の廟号・諡号(src/sim/court.ts の HAN_RESERVED と同じ。テストの側でも独立に持つ)
const HAN_TEMPLES = ['太祖', '高祖', '太宗', '世宗', '中宗', '高宗', '統宗', '元宗', '世祖', '顕宗', '粛宗', '穆宗', '恭宗', '敬宗', '威宗', '烈祖', '烈宗'];
const HAN_POSTS = ['高皇帝', '孝恵皇帝', '孝文皇帝', '孝景皇帝', '孝武皇帝', '孝昭皇帝', '孝宣皇帝', '孝元皇帝', '孝成皇帝', '孝哀皇帝', '孝平皇帝', '光武皇帝', '孝明皇帝', '孝章皇帝', '孝和皇帝', '孝殤皇帝', '孝安皇帝', '孝順皇帝', '孝沖皇帝', '孝質皇帝', '孝桓皇帝', '孝霊皇帝', '孝献皇帝', '昭烈皇帝', '孝懐皇帝', '光文皇帝', '昭武皇帝'];
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1600)); if (!ok) problems.push(label); };
  const open = async (hash) => { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.on('pageerror', e => errs.push(hash + ' ' + String(e).slice(0, 300)));
    await p.goto('file://' + process.argv[2] + '#' + hash); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
    await p.evaluate(() => {
      window.__run = (days) => { const g = window.__goko, c = g.campaign, h = c.history; const d0 = c.day; let n = 0;
        while (c.day - d0 < days && n++ < 6e6) {
          const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find(k => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
          h.queue = h.queue.filter(q => q.mode === 'decide');
          for (const ev of c.events.filter(e => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); }
          for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping';
          if (c.spoils.pending) c.resolveCapture('preserve', true);
          c.speed = 8; c.update(0.25); } };
    });
    return p; };

  // ---------- 1. 皇帝になる条件:西晋があるうちは、楚は宮廷の画面からも皇帝を称せない ----------
  let p = await open('s=s304v&observe=1&seed=t53a');
  const r1 = await p.evaluate(() => { const c = window.__goko.campaign; c.speed = 0; const k = c.court.crownCheck('chu'); return { next: k.next, ok: k.ok, why: k.missing.join(''), rank: c.court.rankOf('chu'), crown: c.court.crown('chu'), after: c.court.rankOf('chu') }; });
  check('1 劉皓の国(宣帝の血統)は、宮廷の画面の「皇帝を称する」では即位できず、理由(漢皇帝即位の事件で即位する)が示される(楚の皇帝にならない)',
    r1.next === null && !r1.ok && /漢皇帝即位/.test(r1.why) && r1.after === r1.rank && r1.after !== 'emperor', r1);

  // ---------- 2. 廟号・諡号:劉皓は聖祖・宣武皇帝。後継は崩御のあと功績で決め、漢の歴代皇帝の廟号・諡号と重ねない ----------
  const r2 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData;
    g.changeSettings({ historyMode: 'historic' });
    const r = c.rulerOf('jin'); if (r) c.fallFaction('jin', r, 'chu');
    window.__run(70);
    const crowned = c.court.rankOf('chu') === 'emperor';
    const inReign = c.court.emperors.map(e => [e.templeName, e.posthumous]);
    // 歴代の皇帝を6代まで崩御させ、廟号・諡号を見る
    for (let i = 0; i < 7; i++) { const ru = c.rulerOf('chu'); if (!ru) break; c.court.kill(ru.id, 'illness', 'テスト:崩御'); window.__run(45); }
    const recs = c.court.emperors.map(e => ({ name: e.name, gen: e.gen, temple: e.templeName, post: e.posthumous, end: e.endYear }));
    return { crowned, inReign, recs, haoTitle: D.persons.find(x => x.id === 'vh_liu_hao').title }; });
  const closed = r2.recs.filter(x => x.end !== null);
  const later = closed.filter(x => x.gen > 1);
  const temples = closed.map(x => x.temple).filter(Boolean); const posts = closed.map(x => x.post).filter(Boolean);
  check('2 劉皓は崩御のあと「聖祖・宣武皇帝」(称号 漢聖祖宣武皇帝)。在位中は廟号・諡号がない。2代目からは崩御のあとに決まり、漢(前漢・後漢・蜀漢・劉淵の漢)の歴代皇帝の廟号・諡号を使わず、王朝の中でも重ならない',
    r2.crowned && r2.inReign.every(x => !x[0] && !x[1]) && closed[0]?.name === '劉皓' && closed[0].temple === '聖祖' && closed[0].post === '宣武皇帝' && r2.haoTitle === '漢聖祖宣武皇帝'
    && later.length >= 3 && later.every(x => !!x.post && !HAN_POSTS.includes(x.post) && (!x.temple || !HAN_TEMPLES.includes(x.temple)))
    && new Set(temples).size === temples.length && new Set(posts).size === posts.length, r2);
  await p.context().close();

  // ---------- 3. 地図の上で都市・関所を選んで攻撃 ----------
  p = await open('s=s304v&observe=1&seed=t53b');
  const r3 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData; c.speed = 0;
    const s = c.armies.find(a => a.army.factionId === 'chu' && a.status !== 'fighting');
    const jinCity = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'jin').sort((a, b) => Math.hypot(a.lon - s.army.lon, a.lat - s.army.lat) - Math.hypot(b.lon - s.army.lon, b.lat - s.army.lat))[0];
    const jinPass = c.cities.filter(k => k.kind === 'pass' && D.scenario.cityOwners[k.id] === 'jin').sort((a, b) => Math.hypot(a.lon - s.army.lon, a.lat - s.army.lat) - Math.hypot(b.lon - s.army.lon, b.lat - s.army.lat))[0];
    const own = c.cities.find(k => D.scenario.cityOwners[k.id] === 'chu');
    const atWar = c.atWar('chu', 'jin');
    if (!atWar) c.setRelation('chu', 'jin', 'war');
    const a = c.planAttack(s.army.id, jinCity.id);
    c.orderMove(s.army.id, a.route);
    const tgtCity = s.targetCityId;
    const pp = c.planAttack(s.army.id, jinPass.id);
    if (pp.route) c.orderMove(s.army.id, pp.route);
    const tgtPass = s.targetCityId;
    const mine = c.planAttack(s.army.id, own.id);
    // 戦争をしていない相手の都市:攻撃せず近くまで進むだけ
    const other = c.cities.find(k => k.kind !== 'pass' && !c.atWar('chu', D.scenario.cityOwners[k.id]) && D.scenario.cityOwners[k.id] !== 'chu' && D.scenario.factions.some(f => f.id === D.scenario.cityOwners[k.id] && !f.passive) && c.planAttack(s.army.id, k.id).route);
    const peace = other ? c.planAttack(s.army.id, other.id) : null;
    if (peace?.route) c.orderMove(s.army.id, peace.route);
    return { city: jinCity.name, hostile: a.hostile, why: a.why, routeAttack: a.route?.attackCityId === jinCity.id, tgtCity: tgtCity === jinCity.id, pass: jinPass?.name, passRoute: !!pp.route, tgtPass: !pp.route || tgtPass === jinPass.id,
      mineRoute: mine.route, mineWhy: mine.why, peaceHostile: peace?.hostile, peaceWhy: peace?.why, peaceTarget: peace ? s.targetCityId : 'none' }; });
  check('3 軍団の移動先に敵の都市・関所を選ぶと、その拠点を攻める経路になり(着けば攻城戦)、目標の拠点として記録される。自国の都市は攻撃の目標にならない。戦争をしていない国の都市は、攻撃せず近くまで進むだけ(理由を示す)',
    r3.hostile && r3.routeAttack && r3.tgtCity && r3.tgtPass && r3.mineRoute === null && /自国/.test(r3.mineWhy) && (r3.peaceHostile === undefined || (r3.peaceHostile === false && /宣戦/.test(r3.peaceWhy) && r3.peaceTarget === null)), r3);
  // 画面:移動の案内に、敵の都市・関所をタップすると攻撃することを示す
  const r3b = await p.evaluate(() => { const g = window.__goko, c = g.campaign; const s = c.armies.find(a => a.army.factionId === g.campaign.playerFactionId) ?? c.armies.find(a => a.army.factionId === 'chu');
    g.changeSettings({ playerFactionId: s.army.factionId }); g.selectArmy(g.armies.markerOf(s.army.id)); document.querySelector('.army-move').click(); return document.querySelector('.army-message').textContent; });
  check('3b 移動を押すと「敵の都市・関所をタップすると、そこを攻撃します」と案内が出る', /敵の都市・関所をタップすると、そこを攻撃/.test(r3b), r3b);
  await p.context().close();

  // ---------- 4. 劉淵の漢を304年に強く(仮想シナリオ・史実の304年のシナリオ) ----------
  const r4 = [];
  for (const sc of ['s304v', 's304']) {
    p = await open(`s=${sc}&observe=1&seed=t53c`);
    r4.push(await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData; c.speed = 0;
      const own = c.cities.filter(k => D.scenario.cityOwners[k.id] === 'han_zhao').map(k => k.id).sort();
      const armies = c.armies.filter(a => a.army.factionId === 'han_zhao').reduce((n, a) => n + a.army.troops.infantry + a.army.troops.cavalry + a.army.troops.archer, 0);
      return { own, armies, lishi: c.cityState(c.cities.find(k => k.id === 'lishi')).garrison, pingyang: c.cityState(c.cities.find(k => k.id === 'pingyang')).garrison, gold: Math.round(c.factionStates.han_zhao.gold) }; }));
    await p.context().close();
  }
  check('4 劉淵の漢は304年の開始で、離石・平陽・高奴の3都市、軍団の兵は約5万(劉曜軍・鹿蠡王軍)、離石の守備兵1万5千・平陽1万2千、金12万を持つ(仮想シナリオと史実の304年のシナリオ)',
    r4.every(x => ['gaonu', 'lishi', 'pingyang'].every(id => x.own.includes(id)) && x.armies >= 50000 && x.lishi >= 15000 && x.pingyang >= 12000 && x.gold >= 100000), r4);

  // ---------- 5. 史実重視:史実の建国者は、建国の年に必ず国を建てる(楚・漢の都市は奪わない) ----------
  p = await open('s=s304v&observe=1&seed=t53d');
  const r5 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, A = c.history.agents; c.speed = 0; g.changeSettings({ historyMode: 'historic' });
    const day = Math.floor(c.day);
    A.status.shi_le = { state: 'active', why: '' };
    // 石勒(まだゲームにいない):活動地域の、楚・漢でもプレイヤーでもない国の都市で建国する
    const d1 = { person: 'shi_le', goal: '後趙の建国', from: 304, to: 333, region: ['xiangguo', 'ye', 'xindu', 'zhongshan', 'ji'], targets: '晋', found: { after: 304, state: '趙(後趙)', title: '趙王' } };
    const ok1 = A.forceFound(d1, day);
    const shi = D.persons.find(x => x.id === 'shi_le'); const nf = D.scenario.factions.find(f => f.id === shi?.factionId);
    const base = c.cities.find(k => D.scenario.cityOwners[k.id] === nf?.id);
    // 劉曜(漢に仕える):coup で漢の君主の位を継ぎ、国号を趙(前趙)に改める
    A.status.liu_yao = { state: 'active', why: '' };
    const d2 = { person: 'liu_yao', goal: '前趙', from: 304, to: 329, region: ['changan'], targets: '晋', found: { after: 304, state: '趙(前趙)', title: '皇帝', coup: '漢\\(|趙' } };
    const ok2 = A.forceFound(d2, day);
    const hz = D.scenario.factions.find(f => f.id === 'han_zhao');
    // 活動地域がすべて楚のもの:建てない(楚・漢の都市は奪わない)
    A.status.ran_min = { state: 'active', why: '' };
    const d3 = { person: 'ran_min', goal: 'テスト', from: 304, to: 400, region: ['xiangyang', 'jiangling'], targets: '晋', found: { after: 304, state: '魏(冉魏)', title: '皇帝' } };
    const before = D.scenario.factions.length; const ok3 = A.forceFound(d3, day);
    return { ok1, shiRole: shi?.role, state: nf?.name, title: nf?.title, base: base?.id, baseOwnerWasChu: false, garrison: base ? c.cityState(base).garrison : 0,
      ok2, yaoRole: D.persons.find(x => x.id === 'liu_yao')?.role, hzName: hz.name, hzRuler: c.rulerOf('han_zhao')?.name,
      ok3, added: D.scenario.factions.length - before, why3: A.status.ran_min.why, chuCities: c.cities.filter(k => ['xiangyang', 'jiangling'].includes(k.id)).map(k => D.scenario.cityOwners[k.id]) }; });
  check('5 史実重視のモードでは、史実の建国者は建国の年に必ず国を建てる(石勒が趙〔後趙〕の趙王に。拠点の守備兵は1万2千)。劉曜は漢の君主の位を継いで国号を趙〔前趙〕に改める。活動地域がすべて楚・漢の都市なら建てず、楚・漢の都市は奪わない',
    r5.ok1 && r5.shiRole === 'ruler' && r5.state === '趙(後趙)' && r5.title === '趙王' && ['xiangguo', 'ye', 'xindu', 'zhongshan', 'ji'].includes(r5.base) && r5.garrison >= 12000
    && r5.ok2 && r5.yaoRole === 'ruler' && r5.hzName === '趙(前趙)' && r5.hzRuler === '劉曜'
    && !r5.ok3 && r5.added === 0 && /楚・漢/.test(r5.why3) && r5.chuCities.every(o => o === 'chu'), r5);
  const r5b = await p.evaluate(() => { const D = window.__gokoData; const raw = window.__gokoData.scenario; const c = window.__goko.campaign;
    return { normal: (() => { window.__goko.changeSettings({ historyMode: 'normal' }); return c.historyMode; })() }; });
  check('5b 歴史の進め方は切り替えられる(歴史改変では、必ずの建国はしない。これまでの自立の判断だけ)', r5b.normal === 'normal', r5b);
  await p.context().close();

  // ---------- 6. 捕らわれた人を取り戻す外交(身代金・捕虜の交換・AI) ----------
  p = await open('s=s304v&observe=1&seed=t53e');
  const r6 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0;
    const day = Math.floor(c.day);
    const jinP = D.persons.filter(x => x.factionId === 'jin' && x.role !== 'ruler' && c.personStatus(x.id) === 'active').slice(0, 6);
    const yueP = D.persons.find(x => x.factionId === 'yue' && x.role !== 'ruler' && c.personStatus(x.id) === 'active');
    const hold = (id, holder, from) => { c.spoils.custody.push({ personId: id, kind: 'captive', holder, from, cityId: null, day }); c.personStates[id] = 'captured'; };
    for (const x of jinP) hold(x.id, 'yue', 'jin');
    hold(yueP.id, 'jin', 'yue');
    c.factionStates.jin.gold = 500000;
    // 応じる場合を確かめるため、西晋と東海王を和平にし、東海王の金を少なくする(戦争中は応じにくい。下の warOdds で確かめる)
    c.setRelation('jin', 'yue', 'peace'); c.factionStates.yue.gold = 100;
    const out = [];
    const g0 = c.factionStates.jin.gold;
    for (const x of jinP.slice(0, 4)) out.push({ id: x.id, r: c.requestCaptive('jin', x.id, 'ransom'), back: !c.spoils.custodyOf(x.id) && D.persons.find(q => q.id === x.id).factionId === 'jin' });
    const again = c.requestCaptive('jin', jinP[0].id, 'ransom');
    const badSwap = c.requestCaptive('jin', jinP[4].id, 'exchange', jinP[5].id);
    const swap = c.requestCaptive('jin', jinP[4].id, 'exchange', yueP.id);
    const swapped = swap.ok ? (!c.spoils.custodyOf(yueP.id) && D.persons.find(q => q.id === yueP.id).factionId === 'yue' && !c.spoils.custodyOf(jinP[4].id)) : !!c.spoils.custodyOf(yueP.id);
    // プレイヤーが捕らえている人:申し入れの知らせだけ(プレイヤーが決める)
    g.changeSettings({ playerFactionId: 'yue' });
    const toPlayer = c.requestCaptive('jin', jinP[5].id, 'ransom');
    const news = c.news.slice(-5).map(x => x.text).join(' / ');
    g.changeSettings({ playerFactionId: 'chu' });
    // 戦争中は応じにくい(見込みが和平のときより低い)
    c.setRelation('jin', 'yue', 'war');
    const extra = D.persons.find(x => x.factionId === 'jin' && x.role !== 'ruler' && c.personStatus(x.id) === 'active' && !c.spoils.custodyOf(x.id));
    hold(extra.id, 'yue', 'jin');
    const warTry = c.requestCaptive('jin', extra.id, 'ransom');
    const warOdds = Number((/見込み(\d+)%/.exec(warTry.text) ?? [])[1] ?? -1);
    const peaceOdds = Number((/見込み(\d+)%/.exec(out[0].r.text) ?? [])[1] ?? -1);
    // AI:季節に1度、取り戻しを試みる(そのまま呼んでもエラーにならない)
    c.aiRecoverCaptives();
    return { out: out.map(o => ({ ok: o.r.ok, back: o.back, text: o.r.text })), paid: g0 - c.factionStates.jin.gold, again: again.text, badSwap: badSwap.text, swap: swap.text, swapped, toPlayer, stillHeld: !!c.spoils.custodyOf(jinP[5].id), news, warOdds, peaceOdds }; });
  const okOnes = r6.out.filter(x => x.ok);
  check('6 捕らわれた自国の人を、身代金か捕虜の交換で取り戻す外交ができる。応じれば元の国に戻り、身代金が払われる。断られることもある(見込みを示す)。同じ人は90日に1度まで。交換に出せるのは相手の国の捕虜だけ。相手がプレイヤーなら、知らせを出してプレイヤーが決める',
    r6.out.every(o => o.ok === o.back) && r6.out.every(o => /見込み\d+%/.test(o.text)) && (okOnes.length === 0 || r6.paid > 0) && /90日|最近/.test(r6.again) && /相手の国の人物だけ/.test(r6.badSwap) && r6.swapped
    && r6.toPlayer.ok && r6.stillHeld && /返還を求めています/.test(r6.news) && okOnes.length >= 1 && r6.warOdds >= 0 && r6.warOdds < r6.peaceOdds, r6);
  // 画面:外交の画面に「捕らわれた人を取り戻す」が出る
  const r6b = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData;
    g.changeSettings({ playerFactionId: 'jin' });
    const x = D.persons.find(q => q.factionId === 'jin' && q.role !== 'ruler' && c.personStatus(q.id) === 'active');
    c.spoils.custody.push({ personId: x.id, kind: 'captive', holder: 'yue', from: 'jin', cityId: null, day: Math.floor(c.day) }); c.personStates[x.id] = 'captured';
    document.querySelector('#diplomacy-open').click(); document.querySelector('.diplomacy-row[data-faction="yue"]').click(); const el = document.querySelector('.dd-captives');
    return { shown: !!el, text: el?.textContent?.slice(0, 120) ?? null }; });
  check('6b 外交の画面で、相手の国に捕らわれた自国の人と「身代金で取り戻す」「捕虜と交換する」が示される', r6b.shown && /身代金で取り戻す/.test(r6b.text), r6b);
  await p.context().close();

  // ---------- 7. 地図の北への拡大(モンゴル高原) ----------
  p = await open('s=s304v&observe=1&seed=t53f');
  const r7 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData; c.speed = 0;
    const north = c.cities.filter(k => k.lat > 46.5);
    const cost = north.map(k => isFinite(c.grid.costAt(k.lon, k.lat + 0.15)) || isFinite(c.grid.costAt(k.lon + 0.15, k.lat)));
    const s = c.armies.find(a => a.army.factionId !== 'chu');
    const core0 = c.court.coreShare('rouran');
    return { n: north.length, ids: north.map(k => k.id).sort(), nomad: north.every(k => k.nomad), owners: north.map(k => D.scenario.cityOwners[k.id]), cost, gridNorth: c.grid.north, core0 }; });
  check('7 地図を北緯51度まで広げ、モンゴル高原(漠北)に牧地5つ(龍城・独洛水・狼居胥=柔然、高車・呼倫湖=諸部族)を置く。遊牧の拠点で中国本土には数えない。地形は通れる',
    r7.n === 5 && r7.nomad && r7.gridNorth >= 50.9 && r7.cost.every(Boolean) && r7.owners.filter(o => o === 'rouran').length === 3 && r7.owners.filter(o => o === 'tribes').length === 2 && r7.core0 === 0, r7);
  await p.context().close();

  // ---------- 8. 史実のシナリオ:漠北の牧地は置かない・東海王の混乱は働かない ----------
  p = await open('s=s317');
  const r8 = await p.evaluate(() => { const c = window.__goko.campaign; c.speed = 0; return { north: c.cities.filter(k => k.lat > 46.5).length, strain: c.strategy.histStrain('yue'), gridNorth: c.grid.north }; });
  check('8 史実のシナリオでは、漠北の牧地は置かず(地図の地形だけ北へ広がる)、東海王の朝廷の混乱(史実重視の仮想シナリオだけ)も働かない', r8.north === 0 && r8.strain === null && r8.gridNorth >= 50.9, r8);
  await p.context().close();

  // ---------- 9. 武将の不足を架空の武将で補う(開始と同じくらいの数を保つ・絵は使い回す) ----------
  p = await open('s=s304v&observe=1&seed=t53g');
  const r9 = await p.evaluate(() => { const c = window.__goko.campaign, ct = c.court, D = window.__gokoData; c.speed = 0;
    window.__run(40); // はじめの月に、開始のときの数を控える
    const f = 'jin';
    const base = ct.officerBase[f];
    const officers = () => D.persons.filter(p => p.factionId === f && c.personStatus(p.id) === 'active' && !ct.isMinor(p) && p.gender !== 'female');
    // 西晋の武将を多く亡くす(君主は残す)
    const victims = officers().filter(p => p.role !== 'ruler').slice(0, Math.max(0, officers().length - 3));
    for (const v of victims) ct.kill(v.id, 'illness', 'テスト:武将の減少');
    const after = officers().length;
    // 7月まで進めて、年に1度の補いを待つ(足りない数の半分・少なくとも3人)
    const before = D.persons.length; window.__run(360 * 2);
    const added = D.persons.slice(before).filter(p => p.factionId === f && p.fictional && /武将の不足を補う/.test(p.bio));
    const P = window.__gokoPortrait;
    return { base, after, now: officers().length, added: added.length, alias: added.filter(p => !!p.portraitAlias && !!P.portraitOf(p.portraitAlias)).length, names: added.slice(0, 4).map(p => p.name), save: !!c.court.serialize().officerBase }; });
  check('9 時代が下り武将が減った国には、年に1度(足りない数の半分・少なくとも3人)、架空の武将が仕えて、開始のときの数に近づく。絵は史実の人物の肖像を使い回す。目安はセーブに残る',
    r9.base > 5 && r9.after < r9.base && r9.added >= 3 && r9.now >= r9.base - 4 && r9.alias === r9.added && r9.save, r9);
  await p.context().close();

  // ---------- 10. 史実で皇帝に即位した人物は、その時代の王朝に謀叛して即位する ----------
  p = await open('s=s304v&observe=1&seed=t53h');
  const r10b = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, A = c.history.agents; c.speed = 0; g.changeSettings({ historyMode: 'historic', playerFactionId: 'chu' });
    const day = Math.floor(c.day);
    A.status.liu_yu_song = { state: 'active', why: '' };
    const jinName0 = D.scenario.factions.find(x => x.id === 'jin').name;
    const d = { person: 'liu_yu_song', goal: '宋の建国', from: 304, to: 600, region: ['jiankang'], targets: '魏', found: { after: 304, state: '宋', title: '皇帝', coup: '晋' } };
    const ok = A.forceFound(d, day);
    const p = D.persons.find(x => x.id === 'liu_yu_song');
    const fac = D.scenario.factions.find(x => x.id === p?.factionId);
    const news = c.news.slice(-6).map(x => x.text).join(' / ');
    return { ok, inGame: !!p, faction: p?.factionId, name: fac?.name, title: fac?.title, rank: c.court.rankOf(p?.factionId), ruler: c.rulerOf(p?.factionId)?.name, jinName0, news: /謀叛/.test(news), cities: c.cities.filter(k => D.scenario.cityOwners[k.id] === p?.factionId).length }; });
  check('10 史実で皇帝に即位した人物(劉裕など)は、史実の年に、その時代の王朝(晋)に謀叛して位を奪い、国号を改めて皇帝に即位する(国の都市はそのまま)',
    r10b.ok && r10b.inGame && r10b.faction === 'jin' && r10b.name === '宋' && r10b.title === '皇帝' && r10b.rank === 'emperor' && r10b.ruler === '劉裕' && r10b.news && r10b.cities > 0, r10b);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
