// 時間の上限:1800秒
// Version 72:関中の晋(史実):311年8月 長安の陥落と南陽王 司馬模の最期(劉粲に殺される)→ 312年4月 賈疋らの長安奪回
// → 312年9月 秦王 司馬鄴の長安入り → 313年4月 愍帝の即位。史実の311年のシナリオ(s311)と仮想シナリオ(s311v)で確かめる。
// 事件の選択は、テストの中で決める(AIの選び方は確率なので、決まった選択で事件の働きそのものを確かめる)。
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1400)); if (!ok) problems.push(label); };
  const open = async (hash, picks) => { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.on('pageerror', e => errs.push(hash + ' ' + String(e).slice(0, 300)));
    await p.goto('file://' + process.argv[2] + '#' + hash); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
    await p.evaluate((picks) => {
      const g = window.__goko, c = g.campaign, h = c.history; g.changeSettings({ historyMode: 'historic' });
      // 決まった選択(事件のID → 役 → 選択肢)。ほかは AI のまま
      const orig = h.aiPick.bind(h);
      h.aiPick = (d, roles, role) => picks[d.id]?.[role] ?? orig(d, roles, role);
      window.__run = (days) => { const d0 = c.day; let n = 0;
        while (c.day - d0 < days && n++ < 6e6) {
          const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find(k => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
          h.queue = h.queue.filter(q => q.mode === 'decide');
          for (const ev of c.events.filter(e => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); }
          for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping';
          if (c.spoils.pending) c.resolveCapture('preserve', true);
          c.speed = 8; c.update(0.25); } };
      window.__state = () => { const D = window.__gokoData; const P = (id) => D.persons.find(x => x.id === id); const fn = (f) => D.scenario.factions.find(x => x.id === f)?.name ?? null;
        const ye = P('sima_ye');
        return { date: c.dateText(), changan: fn(D.scenario.cityOwners.changan), mo: c.personStatus('sima_mo'), moCause: c.court.causes.sima_mo?.cause ?? null,
          guanRuler: c.rulerOf('sima_bao')?.name ?? null, guanName: fn('sima_bao'), guanCap: c.capitalCityOf('sima_bao')?.id ?? null, guanRank: c.court.rankOf('sima_bao'),
          ye: ye ? { st: c.personStatus('sima_ye'), f: ye.factionId, role: ye.role } : null, jinRuler: c.rulerOf('jin')?.name ?? null,
          rec: Object.fromEntries(['changan311', 'changan312', 'changan312b', 'changan313'].map(id => [id, h.records[id]?.status])) }; };
    }, picks);
    return p; };
  const HIST = { changan311: { guan: 'yield', han: 'send' }, changan312: { jin: 'retake' }, changan312b: { f: 'welcome' }, changan313: { f: 'crown' } };

  // ---------- 1〜3. 史実の311年(s311) ----------
  let p = await open('s=s311&observe=1&seed=t55a', HIST);
  const a1 = await p.evaluate(() => { window.__run(45); return window.__state(); });
  check('1 s311:311年8月に長安が漢に落ち、司馬模は処刑(劉粲に殺される)。子の司馬保が上邽を都に国を継ぎ、国号は「南陽王 司馬保(秦州)」',
    a1.rec.changan311 === 'occurred' && /漢/.test(a1.changan) && a1.mo === 'dead' && a1.moCause === 'execution' && a1.guanRuler === '司馬保' && a1.guanName === '南陽王 司馬保(秦州)' && a1.guanCap === 'shanggui', a1);
  const a2 = await p.evaluate(() => { window.__run(360 * 1.2); return window.__state(); });
  check('2 s311:312年4月に賈疋らが長安を取り戻し、9月に秦王 司馬鄴が(晋の諸州から)長安の国へ移る。晋の諸州の君主(荀藩)はそのまま',
    a2.rec.changan312 === 'occurred' && a2.rec.changan312b === 'occurred' && a2.changan === a2.guanName && a2.ye?.f === 'sima_bao' && a2.ye.role === 'general' && !!a2.jinRuler, a2);
  const a3 = await p.evaluate(() => { window.__run(360 * 0.6); return window.__state(); });
  check('3 s311:313年4月に司馬鄴が長安で皇帝に即位(愍帝)。国号は「晋(長安)」、皇帝の国',
    a3.rec.changan313 === 'occurred' && a3.guanRuler === '司馬鄴' && a3.guanName === '晋(長安)' && a3.guanRank === 'emperor' && a3.changan === '晋(長安)', a3);
  await p.context().close();

  // ---------- 4. 仮想の311年(s311v):司馬鄴が「晋の諸州」の君主から移っても、もとの国の君主が空にならず、西晋は続く ----------
  // 仮想シナリオは楚が各地で戦うため、長い進行では長安の持ち主が回ごとに変わる。ここでは、311年の事件のあと、
  // 長安を関中の晋に戻した状態を作り、「秦王 司馬鄴の長安入り」を一覧から発動して、移ったあとの状態を確かめる
  p = await open('s=s311v&observe=1&seed=t55b', HIST);
  const a4 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history; window.__run(45); const s0 = window.__state();
    // 一覧からの発動は年月・年齢の条件で止まるので、事件の結果の処理(apply)を直接呼んで、移ったあとの状態を確かめる
    c.transferCity('changan', 'sima_bao'); const d = h.def('changan312b'); const x = h.ctx(); const roles = d.roles(x);
    const fired = { roles, ready: d.ready(x, roles), result: d.apply(x, roles, { f: 'welcome' }) }; window.__run(5);
    const s = window.__state(); return { s0: { rec: s0.rec.changan311, mo: s0.moCause }, fired, ...s, edict: h.listState(h.def('vh_edict')).reasons.join('') }; });
  check('4 s311v:司馬模の最期のあと、司馬鄴が長安の国に移ると、晋の諸州では次の人が君主になる(空にならない)。愍帝の即位の前でも「西晋がまだ続いている」で漢室再興の詔は出せない',
    a4.s0.rec === 'occurred' && a4.s0.mo === 'execution' && a4.fired.roles.f === 'sima_bao' && a4.fired.ready === true && a4.ye?.f === 'sima_bao' && a4.ye.role === 'general' && !!a4.jinRuler && a4.jinRuler !== '司馬鄴' && /西晋がまだ続いている/.test(a4.edict), a4);
  await p.context().close();

  // ---------- 5. 別の選択:長安を捨てて上邽へ退けば、司馬模は生きのびる ----------
  p = await open('s=s311&observe=1&seed=t55c', { changan311: { guan: 'flee', han: 'send' } });
  const a5 = await p.evaluate(() => { window.__run(45); return window.__state(); });
  // 史実でない選択を選んだ事件は「分岐」(branched)と記録される
  check('5 別の選択(上邽へ退く):長安は漢に落ちるが、司馬模は生きていて君主のまま、都は上邽',
    ['occurred', 'branched'].includes(a5.rec.changan311) && /漢/.test(a5.changan) && a5.mo === 'active' && a5.guanRuler === '司馬模' && a5.guanCap === 'shanggui', a5);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
