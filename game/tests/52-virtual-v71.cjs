// 時間の上限:1800秒
// 仮想シナリオ「炎漢再興」Version 71:劉皓の南方統一戦略(江南統一・北伐の好機・二都回復・優先度・軍団の役割・親征の判断・退く先)、
// 君主の捕縛のときの皇族の継承(捕縛は無効にしない)、楚漢専用の事件(荊州平定・長江制覇・江南統一・北伐の好機・二都回復)、
// 史実重視の発生できる期間(時期変更で発生)、西晋の朝廷の混乱と属国の保護、建鄴→建康の改称、肖像の年代の差分の切り替え、戦略の比べる試験の切り替え。
const { chromium } = require('playwright');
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

  // ---------- 1. 江南統一の対象・段階・優先度・戦略の切り替え ----------
  let p = await open('s=s304v&observe=1&seed=t52a');
  const r1 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, S = c.strategy, D = window.__gokoData; g.changeSettings({ historyMode: 'historic' });
    const js = S.jiangnanCities().map(k => k.id);
    const city = (id) => c.cities.find(k => k.id === id);
    const pr = (id, km) => S.hanPriority('chu', city(id), km);
    const out = { n: js.length, uniq: new Set(js).size, jiankang: js.includes('jiankang'), chengdu: js.includes('chengdu'), mode: S.hanMode,
      pJn: pr('jiankang', 300), pFar: pr('ji', 900), pNorth: pr('pingyang', 300) };
    S.hanMode = 'A'; out.aLabel = S.hanPriority('chu', city('jiankang'), 300).label; out.aWar = S.hanAllowsWar('chu', 'dai');
    S.hanMode = 'C'; out.cWar = S.hanAllowsWar('chu', 'dai');
    return out; });
  check('1 江南の対象は23都市(建鄴〔建康〕・成都を含み、重なりなし)、正式の戦略はC。優先度は江南90・遠方20(表のとおり)、戦略Aでは優先度を使わない。段階1・2の戦略Cは、江南にも二都にも関わらない国(拓跋部)へは宣戦しない',
    r1.n === 23 && r1.uniq === 23 && r1.jiankang && r1.chengdu && r1.mode === 'C' && r1.pJn.value === 90 && r1.pFar.value === 20 && r1.aLabel === '' && r1.aWar === true && r1.cWar === false, r1);

  // ---------- 2. 北伐の好機の評価:点と、必ずそろえる条件 ----------
  const r2 = await p.evaluate(() => { const c = window.__goko.campaign, S = c.strategy;
    window.__run(40);
    const o = S.hanState.chu?.opp;
    return { has: !!o, keys: o ? Object.keys(o) : [], gatesArr: Array.isArray(o?.gates), factorsArr: Array.isArray(o?.factors), ok: o?.ok, okRule: o ? (o.ok === (o.score >= o.need && o.gates.length === 0)) : false, prio: o?.priority }; });
  check('2 北伐の好機を月に1度見積もり、点(西晋の内乱など)と必ずそろえる条件(兵力・補給路・南の守り・維持)を記録する。好機は「点が足り、条件がすべてそろう」ときだけ。優先度は80〜100',
    r2.has && r2.gatesArr && r2.factorsArr && r2.okRule && r2.prio >= 80 && r2.prio <= 100, r2);
  await p.context().close();

  // ---------- 3. 君主の捕縛:皇族が国を継ぐ(捕縛は無効にしない)。継ぐ皇族がいなければ滅びる ----------
  p = await open('s=s304v&observe=1&seed=t52b');
  const r3 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData;
    const hao = D.persons.find(x => x.id === 'vh_liu_hao');
    c.spoils.custody.push({ personId: hao.id, kind: 'captive', holder: 'jin', from: 'chu', cityId: null, day: Math.floor(c.day) }); c.personStates[hao.id] = 'captured';
    c.checkRulers();
    const r = c.rulerOf('chu');
    return { fallen: c.isFallen('chu'), ruler: r?.name, blood: r?.bloodline, haoStatus: c.personStatus(hao.id), haoRole: hao.role, haoFaction: hao.factionId, log: c.captiveLog().length, cities: c.cities.filter(k => D.scenario.cityOwners[k.id] === 'chu').length }; });
  check('3 劉皓が捕らわれても、都市と宣帝の血統の皇族が残れば、皇族が国を継ぐ(国はすぐに滅びない)。劉皓は捕虜のまま(強制の解放はしない)',
    !r3.fallen && r3.blood === 'xuandi' && r3.ruler !== '劉皓' && r3.haoStatus === 'captured' && r3.haoRole === 'general' && r3.log === 1 && r3.cities > 0, r3);
  const r3b = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData;
    // 宣帝の血統の者をすべて捕らえる → 継げる皇族がいないので、これまでどおり滅びる
    for (const x of D.persons.filter(x => x.bloodline === 'xuandi' && x.factionId === 'chu' && c.personStatus(x.id) === 'active')) { c.spoils.custody.push({ personId: x.id, kind: 'captive', holder: 'jin', from: 'chu', cityId: null, day: Math.floor(c.day) }); c.personStates[x.id] = 'captured'; }
    c.checkRulers();
    return { fallen: c.isFallen('chu') }; });
  check('3b 継げる皇族が一人もいなければ、君主の捕縛で国は滅びる(王朝が絶対に滅びない仕組みにはしない)', r3b.fallen, r3b);
  await p.context().close();

  // ---------- 4. 楚漢専用の事件:5件があり、条件で起こる(年月ではない) ----------
  p = await open('s=s304v&observe=1&seed=t52c');
  const r4 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history;
    const ids = ['vh_jingzhou', 'vh_yangtze', 'vh_jiangnan', 'vh_beifa', 'vh_erdu'];
    const st = Object.fromEntries(ids.map(id => { const d = h.def(id); const x = h.ctx(); return [id, d ? { cond: !!d.conditional, ready: d.ready(x, d.roles(x)) } : null]; }));
    // 江南の都市をすべて楚に → 江南統一の条件がそろう(都市の持ち主だけを変えて、条件の判定を確かめる)
    const D = window.__gokoData; const keep = {}; for (const k of c.strategy.jiangnanCities()) { keep[k.id] = D.scenario.cityOwners[k.id]; D.scenario.cityOwners[k.id] = 'chu'; }
    const d = h.def('vh_jiangnan'), x = h.ctx(); const ready = d.ready(x, d.roles(x));
    const dj = h.def('vh_jingzhou'); const readyJ = dj.ready(x, dj.roles(x));
    for (const [id, o] of Object.entries(keep)) D.scenario.cityOwners[id] = o;
    return { st, ready, readyJ, luo: !!h.def('vh_luoyang'), chang: !!h.def('vh_changan') }; });
  check('4 荊州平定・長江制覇・江南統一・北伐の好機・二都回復の5件が条件で起こる(開始のときは理由つきで条件未達)。江南23都市を持てば江南統一・荊州平定の条件がそろう。洛陽回復・長安回復は既存の洛陽奪還・長安入城が受け持つ',
    Object.values(r4.st).every(v => v && v.cond && v.ready !== true && typeof v.ready === 'string') && r4.ready === true && r4.readyJ === true && r4.luo && r4.chang, r4);
  await p.context().close();

  // ---------- 5. 史実重視の発生できる期間:史実の年に条件がそろわなくても、最遅の年までは待つ ----------
  p = await open('s=s304v&observe=1&seed=t52d');
  const r5 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, h = c.history; g.changeSettings({ historyMode: 'historic' });
    const d = h.def('liuyuan308'); const w = h.windowOf(d);
    const d2 = h.def('shile312'); const w2 = h.windowOf(d2);
    g.changeSettings({ historyMode: 'normal' }); const wn = h.windowOf(d);
    g.changeSettings({ historyMode: 'historic' });
    return { w, w2, wn, label: Object.keys(h.records).length > 0 }; });
  // 劉淵の皇帝即位は、設定では312年までだが、劉淵の史実の没年(310年)を超えて待たない
  check('5 事件ごとに最早・推奨・最遅の年がある(劉淵の皇帝即位は308年から、最遅は劉淵の没年の310年。既定は史実の年+8年で、主要人物の没年を超えない。歴史改変のモードは待つ年数が半分)',
    r5.w.earliest === 308 && r5.w.latest === 310 && r5.w.byDeath === '劉淵' && r5.w2.latest === 320 && r5.wn.latest <= r5.w.latest && r5.wn.latest >= 308, r5);
  await p.context().close();

  // ---------- 6. 西晋の朝廷の混乱(史実重視だけ)と、民の違う属国を平和のうちに併合しない ----------
  p = await open('s=s304v&observe=1&seed=t52e');
  const r6 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, S = c.strategy; g.changeSettings({ historyMode: 'historic' });
    const a = S.histStrain('jin'); const chu = S.histStrain('chu');
    const pv = S.protectsVassal('jin', 'murong'); const pv2 = S.protectsVassal('jin', 'wang_jun');
    g.changeSettings({ historyMode: 'normal' }); const b = S.histStrain('jin'); const pv3 = S.protectsVassal('jin', 'murong');
    return { a, chu, pv, pv2, b, pv3 }; });
  check('6 史実重視では、八王の乱・永嘉の乱のあいだ西晋の攻め(勝算1.6倍が要る・宣戦の見込み0.35倍)を控え、鮮卑の属国(慕容部)を平和のうちに併合しない(同じ漢人の王浚の国は対象外)。歴史改変のモードでは働かない',
    !!r6.a && r6.a.attack === 1.6 && r6.chu === null && r6.pv === true && r6.pv2 === false && r6.b === null && r6.pv3 === false, r6);
  await p.context().close();

  // ---------- 7. 建鄴は313年に建康と改まる(同じ都市。二重に登録しない) ----------
  p = await open('s=s304v&observe=1&seed=t52f');
  const r7 = await p.evaluate(() => { const c = window.__goko.campaign; const k = () => c.cities.find(x => x.id === 'jiankang');
    const before = k().name; const n0 = c.cities.filter(x => /建康|建鄴|建業/.test(x.name)).length;
    c.day += (313 - c.calendar().year) * 360 + 30; c.eraCityNames();
    return { before, after: k().name, n0, n1: c.cities.filter(x => /建康|建鄴|建業/.test(x.name)).length }; });
  check('7 建鄴は313年から建康の名になる(同じ都市 jiankang の名前だけが変わり、都市は1つのまま)', r7.before === '建鄴' && r7.after === '建康' && r7.n0 === 1 && r7.n1 === 1, r7);
  await p.context().close();

  // ---------- 8. 肖像の年代の差分:ゲームの進んだ年で選ぶ。皇帝に即位した人物は即位のあとの絵 ----------
  // (拓跋珪は仮想シナリオでは386年に世に出るので、拓跋珪のいる383年のシナリオで確かめる。年代の差分の選び方はどのシナリオでも同じ)
  p = await open('s=s383&observe=1&seed=t52g');
  const r8 = await p.evaluate(() => { const c = window.__goko.campaign, P = window.__gokoPortrait, D = window.__gokoData;
    const tg = D.persons.find(x => x.id === 'tuoba_gui');
    const a = P.portraitOf('tuoba_gui');
    const keep = { role: tg?.role, f: tg?.factionId, rank: tg ? c.court.ranks[tg.factionId] : undefined };
    if (tg) { tg.role = 'ruler'; c.court.ranks[tg.factionId] = 'emperor'; }
    const b2 = P.portraitOf('tuoba_gui');
    if (tg) { tg.role = keep.role; if (keep.rank === undefined) delete c.court.ranks[tg.factionId]; else c.court.ranks[tg.factionId] = keep.rank; }
    return { a: String(a).slice(-30), b: String(b2).slice(-30), has: !!tg, f: tg?.factionId }; });
  check('8 拓跋珪は、即位の前は基本の絵、皇帝に即位すると皇帝の姿(@409)の絵になる(同じ人物の絵だけ)', r8.has && !!r8.a && !!r8.b && r8.a !== r8.b, r8);
  await p.context().close();

  // ---------- 9. セーブ・ロード:国家戦略の新しい記録(好機・役割・達成の日)と君主の捕縛の記録が残る ----------
  p = await open('s=s304v&observe=1&seed=t52h');
  const r9 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, S = c.strategy; g.changeSettings({ historyMode: 'historic' });
    window.__run(70);
    const st = S.hanState.chu; st.marks = { ...(st.marks ?? {}), test: 123 };
    const save = JSON.parse(JSON.stringify(c.serialize()));
    const s2 = save.strategy?.hanState?.chu;
    return { marks: s2?.marks?.test, opp: s2 ? 'opp' in s2 : false, roles: !!s2?.roles }; });
  check('9 セーブに、国家戦略の新しい記録(北伐の好機・軍団の役割・達成の日)が残る', r9.marks === 123 && r9.opp && r9.roles, r9);
  await p.context().close();

  // ---------- 10. 史実のシナリオには影響しない ----------
  p = await open('s=s304');
  const r10 = await p.evaluate(() => { const c = window.__goko.campaign, S = c.strategy; c.speed = 0;
    const w = c.history.def('liuyuan308') ? c.history.windowOf(c.history.def('liuyuan308')) : null;
    return { strain: S.histStrain('jin'), pv: S.protectsVassal('jin', 'murong'), name: c.cities.find(x => x.id === 'jiankang')?.name, wait: w ? true : false, vh: !!c.history.def('vh_jiangnan') }; });
  check('10 史実のシナリオでは、西晋の朝廷の混乱・属国の保護・楚漢の事件は働かない', r10.strain === null && r10.pv === false && !r10.vh, r10);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
