// 時間の上限:1800秒
// Version 72:仮想シナリオ「炎漢再興 ― 洛陽炎上」(s311v・311年7月)。
// 史実の311年のシナリオに、架空の楚(劉皓・31歳)を加えたもの。開始の状態・開始前の事件・漢皇帝即位の条件・進行・セーブとロードを確かめる。
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1400)); if (!ok) problems.push(label); };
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

  // ---------- 1. 開始の状態 ----------
  let p = await open('s=s311v&observe=1&seed=t54a');
  const r1 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, h = c.history; c.speed = 0;
    const own = (f) => c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === f).map(k => k.id).sort();
    const hao = D.persons.find(x => x.id === 'vh_liu_hao');
    return { date: c.dateText(), virtual: !!D.scenario.virtual, name: D.scenario.name, chu: own('chu'), ruler: c.rulerOf('chu')?.name, age: c.court.age(hao), title: hao.title, rank: c.court.rankOf('chu'),
      royals: ['vh_liu_cheng', 'vh_liu_wei', 'vh_liu_rui', 'vh_liu_ying'].map(id => D.persons.find(x => x.id === id)?.factionId ?? null),
      armies: c.armies.filter(a => a.army.factionId === 'chu').length, troops: Math.round(c.strengthOf('chu')),
      luoyang: D.scenario.cityOwners.luoyang, changsha: D.scenario.cityOwners.changsha, jinRuler: c.rulerOf('jin')?.name, jinName: D.scenario.factions.find(f => f.id === 'jin').name,
      north: c.cities.filter(k => k.lat > 46.5).length, catalog: D.scenarioCatalog ? D.scenarioCatalog.some?.(x => x.id === 's311v') : null }; });
  check('1 311年7月に始まる仮想シナリオ。楚王 劉皓(31歳)が荊州の6都市(襄陽・江陵・宛・武昌・新野・上庸)と軍団8つを持ち、皇族(劉承・劉威・劉睿・劉瑛)がいる。洛陽は漢(劉聡)、長沙は杜弢、晋の君主は秦王 司馬鄴。漠北の牧地も置く',
    r1.date.startsWith('311年7月') && r1.virtual && /洛陽炎上/.test(r1.name) && ['jiangling', 'shangyong', 'wan', 'wuchang', 'xiangyang', 'xinye'].every(id => r1.chu.includes(id)) && r1.ruler === '劉皓' && r1.age === 31 && r1.rank === 'king'
    && r1.royals.every(f => f === 'chu') && r1.armies === 8 && r1.troops > 100000 && r1.luoyang === 'han_zhao' && r1.changsha === 'du_tao' && r1.jinRuler === '司馬鄴' && r1.north === 5, r1);

  // ---------- 2. 開始前の事件と、漢皇帝即位の条件 ----------
  const r2 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history;
    return { sandai: h.records.vh_sandai.status, chuwang: h.records.vh_chuwang.status, flag: h.flags.vh_chuwang, edict: h.listState(h.def('vh_edict')), yingjie: h.listState(h.def('vh_yingjie')).reasons,
      past: h.timeline.filter(t => t.kind === 'past' && /楚王の挙兵|劉氏三代/.test(t.text)).length }; });
  check('2 劉氏三代の集結と楚王の挙兵は、開始の前に起きたことになっている(年表に残る)。西晋の皇統(司馬鄴)が続くので、漢室再興の詔はまだ出せない。天下英傑の集結は、楚王の挙兵を待たない',
    r2.sandai === 'occurred' && r2.chuwang === 'occurred' && r2.flag === 'chu' && r2.past === 2 && !r2.edict.can && /西晋がまだ続いている/.test(r2.edict.reasons.join('')) && !r2.yingjie.some(x => /楚王の挙兵が、まだ/.test(x)), r2);

  // ---------- 3. 進行(5年)とセーブ・ロード ----------
  const r3 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData; g.changeSettings({ historyMode: 'historic' });
    window.__run(360 * 5);
    const n = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'chu').length;
    const sv = JSON.stringify(g.buildSave()); g.applySave(JSON.parse(sv));
    const n2 = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'chu').length;
    return { date: c.dateText(), alive: !c.isFallen('chu'), n, n2, scen: JSON.parse(sv).scenarioId ?? JSON.parse(sv).scenario }; });
  check('3 5年進めても楚(または漢)は続き、セーブとロードで都市が変わらない', r3.alive && r3.n > 0 && r3.n === r3.n2, r3);
  await p.context().close();

  // ---------- 4. 304年の仮想シナリオは、これまでどおり(開始前の事件の印がない) ----------
  p = await open('s=s304v&observe=1&seed=t54b');
  const r4 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history; c.speed = 0; return { sandai: h.records.vh_sandai.status, chuwang: h.records.vh_chuwang.status, year: c.calendar().year }; });
  check('4 304年の「炎漢再興」は、これまでどおり劉氏三代の集結・楚王の挙兵から始まる', r4.year === 304 && r4.sandai === 'pending' && r4.chuwang === 'pending', r4);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
