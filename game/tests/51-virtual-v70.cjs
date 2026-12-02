// 時間の上限:2400秒
// 仮想シナリオ「炎漢再興」Version 70:実際の戦いの力の見積もり(双方を同じ式で)・国家戦略の段階と経路・西晋との条約の禁止・停滞の検知(休戦は除く)、
// 史実の重要人物の歴史的目標(歴史の進め方ごとの補助・完全仮想は補助なし)・事件の7つの状態と原因、柔然の興り(402年)・冬営・草原の兵站・西域の国、
// 新しい固有特性と実績による獲得・評価の10区分、帝国の運営(13の指標・時代にある制度だけの改革・災害と救済・宮廷政治の退位)、歴史年表と任意の年の世界情勢、
// セーブ・ロード(新しい記録)と前の版のセーブ、史実のシナリオへの影響のなさ、事件の一枚絵の「未制作」の表示、長期試験で見つけた不具合の修正(12)。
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
      // 年をとばす(シミュレーションはしない。日付だけ動かす)
      window.__toYear = (y, m = 1) => { const c = window.__goko.campaign; const cur = c.calendar(); c.day += ((y - cur.year) * 12 + (m - cur.month)) * 30; };
    });
    return p; };

  // ---------- 1. 宣戦の見積もり:実際の戦いの力は、指揮官の能力と特性の倍率を、双方とも同じ式で数える ----------
  let p = await open('s=s304v&observe=1&seed=t51a');
  const r1 = await p.evaluate(() => { const c = window.__goko.campaign, S = c.strategy;
    const a = c.armies.find(s => s.army.factionId === 'chu'); const t0 = a ? a.army.troops.infantry : 0;
    const before = S.warPower('chu'); const cmd = a.army.commanderId; a.army.commanderId = ''; const noCmd = S.warPower('chu'); a.army.commanderId = cmd;
    return { chu: Math.round(before), noCmd: Math.round(noCmd), raw: S.strengthOf('chu'), jin: Math.round(S.warPower('jin')), jinRaw: S.strengthOf('jin'), t0 }; });
  check('1 実際の戦いの力:指揮官(能力120)のいる楚の軍団は、指揮官がいないときより強く数える。西晋も同じ式で数える(兵の数より大きい・小さいは双方の指揮官しだい)', r1.chu > r1.noCmd && r1.jin > 0 && r1.chu !== r1.raw, r1);

  // ---------- 2. 国家戦略の段階と経路・西晋との条約の禁止 ----------
  const r2 = await p.evaluate(() => { const c = window.__goko.campaign, S = c.strategy, D = window.__gokoData;
    const ph0 = S.hanPhase('chu'); const label = S.hanPhaseLabel('chu');
    // 荊州の都市を5つ持たせて段階2にする
    for (const id of ['xiangyang', 'jiangling', 'wan', 'wuchang', 'xinye', 'changsha']) D.scenario.cityOwners[id] = 'chu';
    const ph1 = S.hanPhase('chu'); const route = S.hanRoute('chu')?.name;
    c.setRelation('chu', 'jin', 'neutral'); const tr = c.diplo.act('chu', 'jin', 'nonaggression');
    return { ph0, label, ph1, route, forbid: S.hanForbidsTreaty('chu', 'jin'), treaty: tr.ok, text: tr.text }; });
  check('2 国家戦略の段階(1 荊州の完全掌握→2 中原進出)と攻略経路があり、段階2では西晋と条約を結ばない(漢室再興の使命)', r2.ph0 === 1 && r2.ph1 === 2 && !!r2.route && r2.forbid && !r2.treaty && /漢室再興/.test(r2.text), r2);

  // ---------- 3. 停滞の検知:国家目標の3年の停滞を見つけて見直す。休戦の直後は停滞に数えない ----------
  const r3 = await p.evaluate(() => { const c = window.__goko.campaign, S = c.strategy;
    window.__run(40);
    const st = S.hanState.chu; const day = Math.floor(c.day);
    st.progressDay = day - 360 * 4; st.lastCheck = day - 400; st.lastWarEnd = -99999; st.militaryDay = day; st.devDay = day;
    window.__run(40); const a = (S.hanStallLog.chu ?? []).slice(-1)[0];
    st.progressDay = Math.floor(c.day) - 360 * 4; st.lastCheck = Math.floor(c.day) - 400; st.lastWarEnd = Math.floor(c.day) - 100;
    window.__run(40); const b2 = (S.hanStallLog.chu ?? []).slice(-1)[0];
    return { a: a && { kinds: a.kinds, rest: a.rest, actions: a.actions }, b: b2 && { kinds: b2.kinds, rest: b2.rest } }; });
  check('3 停滞の検知:3年進展がなければ見直す(経路・軍備など)。戦争が終わって間もない(休戦・戦後の復興)ときは停滞に数えない', !!r3.a && r3.a.kinds.some(k => /3年進展/.test(k)) && r3.a.rest === null && r3.a.actions.length >= 1 && !!r3.b && /休戦|戦後/.test(r3.b.rest ?? ''), r3);
  await p.context().close();

  // ---------- 4. 史実の重要人物の歴史的目標:史実重視では補助あり、完全仮想では補助なし ----------
  p = await open('s=s304v&observe=1&seed=t51b');
  const r4 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, h = c.history;
    g.changeSettings({ historyMode: 'historic' }); h.agents.monthly(); const a = h.agents.status.liu_yuan; const goalH = h.agents.goalCity('han_zhao', 'luoyang') || h.agents.goalCity('han_zhao', 'pingyang') || h.agents.goalCity('han_zhao', 'jinyang'); const bu = h.agents.buildUp('han_zhao');
    g.changeSettings({ historyMode: 'virtual' }); h.agents.monthly(); const goalV = h.agents.goalCity('han_zhao', 'jinyang'); const buV = h.agents.buildUp('han_zhao');
    g.changeSettings({ historyMode: 'normal' }); h.agents.monthly(); const buN = h.agents.buildUp('han_zhao');
    return { a: a && a.state, why: a && a.why, goalH, bu, goalV, buV, buN }; });
  check('4 史実の重要人物(劉淵)は、史実重視で目標に向けて動く(活動地域の攻略目標・軍備の増強)。歴史改変は弱め(軍備の補助なし)、完全仮想では補助なし', r4.a === 'active' && r4.bu === true && r4.goalV === false && r4.buV === false && r4.buN === false, r4);

  // ---------- 5. 事件の7つの状態と原因:楚・漢に仕える人物の事件は「歴史改変により消滅」(楚・漢の介入) ----------
  const r5 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history, D = window.__gokoData;
    const sl = D.persons.find(x => x.id === 'shi_le') ?? null;
    const d = h.defs.find(x => x.id === 'houzhao319');
    const rec = h.records[d.id]; rec.status = 'cancelled'; rec.cause = 'han'; rec.why = '石勒が楚に仕えているため';
    const s1 = h.state7(d);
    const d2 = h.defs.find(x => x.id === 'qianyan337'); const r2 = h.records[d2.id]; r2.status = 'cancelled'; r2.why = '慕容皝はこの時点でゲームにいない';
    const s2 = h.state7(d2);
    const before = h.state7(h.defs.find(x => x.id === 'sui589'));
    const labels = ['before', 'ready', 'onTime', 'shifted', 'contentChanged', 'erased', 'unmet'];
    return { s1, s2, before: before.state, all: h.defs.filter(x => !x.virtual).every(x => labels.includes(h.state7(x).state)) }; });
  check('5 事件の7つの状態(発生前・発生条件成立・史実通り・時期変更・内容変更・歴史改変により消滅・発生条件不足)と原因(楚・漢の介入/ほかの国のAI/実装の不足)を分けて数える', r5.s1.state === 'erased' && r5.s1.cause === 'han' && r5.s2.state === 'unmet' && r5.s2.cause === 'impl' && r5.before === 'before' && r5.all, r5);
  await p.context().close();

  // ---------- 6. 柔然:402年に可汗が立って国になる(牧地があるときだけ)。冬は攻めに出ない・草原では兵糧の消費が少ない ----------
  p = await open('s=s304v&observe=1&seed=t51c');
  const r6 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData;
    const f = D.scenario.factions.find(x => x.id === 'rouran'); const passive0 = f.passive;
    window.__toYear(402, 3); c.nomads.monthly();
    const ruler = c.rulerOf('rouran');
    const camps = c.cities.filter(k => D.scenario.cityOwners[k.id] === 'rouran').length;
    // 草原の兵站:柔然の軍団は北緯38度より北で兵糧の消費が少ない
    const base = c.cities.find(k => D.scenario.cityOwners[k.id] === 'rouran');
    const army = c.raiseArmy(base.id, 1500, ruler?.id, 1000);
    // 草原の兵站:補給の届かない草原(北緯43度)で、柔然の軍団と楚の軍団の1日の兵糧の消費を比べる
    const use = (s) => { s.army.lon = 101.5; s.army.lat = 43.2; s.army.food = 60; s.status = 'marching'; const f0 = s.army.food; c['dailyUpkeep'](s); return +(f0 - s.army.food).toFixed(3); };
    let food = null, other = null;
    if (typeof army !== 'string') food = use(army);
    const hanBase = c.cities.find(k => D.scenario.cityOwners[k.id] === 'chu');
    const ha = c.raiseArmy(hanBase.id, 1500, undefined, 1000); if (typeof ha !== 'string') other = use(ha);
    return { passive0, passive1: f.passive, ruler: ruler?.name, title: f.title, camps, food, other }; });
  check('6 柔然は402年まで動かない部族で、402年に可汗(社崙)が立って国になる。牧地3か所・騎兵の多い軍団・草原の兵站', r6.passive0 === true && r6.passive1 === false && /社崙/.test(r6.ruler ?? '') && r6.title === '可汗' && r6.camps >= 1 && r6.food !== null && r6.other !== null && r6.food < r6.other, r6);
  await p.context().close();

  // ---------- 7. 固有特性:指示書の12がそろい、実績で特性を得る。評価の10区分(亡国の君・中興の君など) ----------
  p = await open('s=s304v&observe=1&seed=t51d');
  const r7 = await p.evaluate(() => { const c = window.__goko.campaign, ct = c.court, V = window.__gokoVirtual;
    const need = ['天命之君', '武略雄才', '文治天下', '中興之主', '威震四夷', '経世済民', '知人善任', '開疆拓土', '盛世之治', '帝国守護', '万邦来朝', '神武英断'];
    const missing = need.filter(t => !V.TRAITS[t]); const noEffect = need.filter(t => V.TRAITS[t] && Object.keys(V.TRAITS[t]).filter(k => !['scope', 'label', 'ai'].includes(k)).length === 0);
    const mk = (o) => ({ factionId: 'chu', gen: 3, citiesStart: 40, citiesEnd: 40, wins: 0, losses: 0, score: 60, areas8: {}, works: { rebellions: 0 }, m1: { support: 60, order: 60 }, ...o });
    const g1 = ct.gradeFor(mk({ citiesEnd: 0, endReason: '国の滅亡' }));
    const g2 = ct.gradeFor(mk({ score: 40, works: { rebellions: 3 } }));
    const g3 = ct.gradeFor(mk({ score: 88 }));
    const g4 = ct.gradeFor(mk({ score: 75, wins: 12, areas8: { '軍事・国防': 85 } }));
    return { missing, noEffect, g1, g2, g3, g4 }; });
  check('7 固有特性は指示書の12がそろい、どれも実際の効果を持つ。評価の区分:国を失えば亡国の君、点が低く反乱が続けば暴君、85以上は聖君、武功で国を広げれば雄主', !r7.missing.length && !r7.noEffect.length && r7.g1 === '亡国の君' && r7.g2 === '暴君' && r7.g3 === '聖君' && r7.g4 === '雄主', r7);

  // ---------- 8. 帝国の運営:13の指標・時代にある制度だけの改革(均田制は485年から)・災害と救済・退位と太上皇 ----------
  const r8 = await p.evaluate(() => { const c = window.__goko.campaign, em = c.empire, D = window.__gokoData;
    const ix = em.indices('chu'); const keys = Object.keys(ix);
    c.factionStates.chu.gold = 1e6;
    const agri0 = c.cityState(c.cities.find(k => k.id === 'xiangyang')).agri ?? 50;
    const r1 = em.doReform('chu', 'land'); const a1 = (c.court.annals.chu ?? []).slice(-1)[0]?.text ?? '';
    const agri1 = c.cityState(c.cities.find(k => k.id === 'xiangyang')).agri;
    window.__toYear(490); em.st.chu.reforms.land = 300; const r2 = em.doReform('chu', 'land'); const a2 = (c.court.annals.chu ?? []).slice(-1)[0]?.text ?? '';
    // 災害:救済すると、放置より人口が減らない
    const k = c.cities.find(x => x.id === 'jiangling'); const mk = (id) => ({ id, y: 490, date: '', day: Math.floor(c.day), f: 'chu', kind: 'yangtzeFlood', label: '長江の洪水', cities: [k.id], severity: 1, choice: null, popLost: 0, cost: 0 });
    c.cityStates[k.id] = { ...c.cityState(k), pop: 100000 }; em.disasters.push(mk(9001)); em.resolve(9001, 'relief'); const reliefLost = em.disasters.find(d => d.id === 9001).popLost;
    c.cityStates[k.id] = { ...c.cityState(k), pop: 100000 }; em.disasters.push(mk(9002)); em.resolve(9002, 'none'); const noneLost = em.disasters.find(d => d.id === 9002).popLost;
    return { keys, r1, a1, r2, a2, agri0, agri1, reliefLost, noneLost }; });
  check('8 国家発展の指標は13。改革は時代にある制度の名前になり(485年より前は占田・課田、あとは均田制)、実際に都市の農業が上がる。災害は救済すると放置より人口が減らない', r8.keys.length === 13 && r8.r1 === null && /占田/.test(r8.a1) && r8.agri1 > r8.agri0 && r8.r2 === null && /均田制/.test(r8.a2) && r8.reliefLost < r8.noneLost, r8);
  await p.context().close();

  // ---------- 9. 歴史年表と任意の年の世界情勢、セーブ・ロード ----------
  p = await open('s=s304v&observe=1&seed=t51e');
  const r9 = await p.evaluate(() => { const g = window.__goko, c = g.campaign;
    window.__run(360 * 2 + 60);
    const n = c.chronicle.entries.length; const kinds = [...new Set(c.chronicle.entries.map(e => e.kind))];
    const y = c.calendar().year; const w = c.chronicle.worldAt(y); const w0 = c.chronicle.worldAt(305);
    const save = c.serialize(); const json = JSON.stringify(save);
    const n0 = c.chronicle.entries.length, d0 = c.chronicle.diffs.length, ag = JSON.stringify(c.history.agents.status).length, hs = JSON.stringify(c.strategy.hanState).length;
    c.restore(JSON.parse(json));
    return { n, kinds, facs: w.facs.length, facs0: w0.facs.length, n0, n1: c.chronicle.entries.length, d0, d1: c.chronicle.diffs.length, emp: !!save.empire, ag, ag1: JSON.stringify(c.history.agents.status).length, hs, hs1: JSON.stringify(c.strategy.hanState).length, kb: Math.round(json.length / 1024) }; });
  check('9 歴史年表に出来事が記され、任意の年の世界情勢を差分から作り直せる。セーブ・ロードで年表・差分・人物の目標・国家戦略・帝国の運営が保たれる', r9.n > 0 && r9.facs > 0 && r9.n1 === r9.n0 && r9.d1 === r9.d0 && r9.emp && r9.ag1 === r9.ag && r9.hs1 === r9.hs, r9);
  // 前の版のセーブ(Version 69:新しい記録が無い)を読んでもエラーなく続く
  const r9b = await p.evaluate(() => { const c = window.__goko.campaign; const s = c.serialize(); delete s.empire; delete s.chronicle; delete s.nomads; if (s.history) delete s.history.agents; if (s.strategy) { delete s.strategy.hanState; delete s.strategy.hanStallLog; }
    let err = ''; try { c.restore(JSON.parse(JSON.stringify(s))); window.__run(60); } catch (e) { err = String(e); } return { err, phase: c.strategy.hanPhase('chu') }; });
  check('9b 前の版のセーブ(Version 70 の記録が無い)を読み込んでもエラーなく続く', r9b.err === '' && r9b.phase >= 1, r9b);
  await p.context().close();

  // ---------- 10. 事件の一枚絵:絵の無い事件は「未制作」と出す(ほかの絵で代用しない) ----------
  p = await open('s=s304v&observe=1&seed=t51f');
  // Version 72 で前提を変更:永嘉の乱(yongjia311)の一枚絵を受け取って取り込んだので、「絵の無い事件」の例を、まだ絵の無い
  // 隋による陳の攻略(sui589)に替えた(前の前提:永嘉の乱は絵が無い)。確かめる中身(絵の無い事件は「未制作」と出し、ほかの絵で代用しない)は同じ。
  // あわせて、絵のある永嘉の乱では、その絵が出ることを確かめる
  const r10 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history;
    const show = (id) => { const d = h.defs.find(x => x.id === id); if (!d) return { missing: id };
      const box = document.querySelector('#history-event'); if (box && !box.hidden) { box.hidden = true; }
      h.queue.unshift({ id: d.id, mode: 'news' }); h.onPrompt?.();
      const t = box?.querySelector('.hist-inner')?.textContent ?? ''; const img = box?.querySelector('.hist-art');
      const out = { shown: !!box && !box.hidden, none: /一枚絵:未制作/.test(t), img: !!img, alt: img?.alt ?? '' }; h.queue.shift(); return out; };
    return { noArt: show('sui589'), withArt: show('yongjia311') }; });
  check('10 事件の一枚絵の登録:絵の無い事件は「一枚絵:未制作」と出し、ほかの絵で代用しない。絵のある事件は、その事件の絵を出す',
    r10.noArt.shown && r10.noArt.none && !r10.noArt.img && r10.withArt.shown && r10.withArt.img && !r10.withArt.none && /永嘉の乱/.test(r10.withArt.alt), r10);
  await p.context().close();

  // ---------- 12. 長期試験で見つけた不具合の修正(Version 70 の第8工程) ----------
  // X4:生年も没年も分からない人が亡くならず、皇族でない家臣が皇太子に書き込まれて帝位を継いだ/X8:即位の礼が行えなかったのに「起きた」と記録され、二度と即位できなかった
  p = await open('s=s304v&observe=1&seed=t51g');
  const r12 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData, h = c.history, ct = c.court;
    // a 生没年の分からない人(宇文莫圭)は、開始で35歳とみなし、78歳までには亡くなる
    const y = D.persons.find(x => x.id === 'yuwen_mogui'); const a0 = c.personStatus(y.id);
    window.__toYear(352, 1); ct['deaths'](352, 1); const a1 = c.personStatus(y.id);
    // b 皇統の順位:宣帝の血統でない家臣を後継者に指名しても、劉氏の皇族が先に継ぐ
    const gen = D.persons.find(x => x.factionId === 'chu' && !x.bloodline && x.gender !== 'female' && c.personStatus(x.id) === 'active' && x.role === 'general');
    ct.heirs.chu = gen.id; const top = ct.successionOrder('chu')[0];
    delete ct.heirs.chu;
    // c 漢皇帝即位:君主が負傷していれば待つ。行えなかったら、1年後にまた起こせる(延期と同じ)
    const d = h.def('vh_emperor'), x = h.ctx(), hao = c.rulerOf('chu'); const st0 = c.personStatus(hao.id);
    c.personStates[hao.id] = 'wounded'; h.flag('vh_edict', '312'); D.scenario.factions.find(f => f.id === 'jin').fallen = true;
    const why = d.ready(x, { f: 'chu' });
    c.personStates[hao.id] = st0;
    const rearmFail = d.rearm({ f: 'crown' }, x, { f: 'chu' }), rearmWait = d.rearm({ f: 'wait' }, x, { f: 'chu' });
    return { a0, a1, gen: gen.name, top: top && [top.p.name, top.p.bloodline, top.reason], why, rearmFail, rearmWait }; });
  check('12 長期試験の不具合の修正:生没年の分からない人も寿命で亡くなる/皇族でない家臣を後継に指名しても劉氏の皇族が先に継ぐ/即位の礼が行えなければ待ち、行えなかったら1年後にまた起こせる',
    r12.a0 === 'active' && r12.a1 === 'dead' && r12.top && r12.top[1] === 'xuandi' && typeof r12.why === 'string' && /負傷/.test(r12.why) && r12.rearmFail === true && r12.rearmWait === true, r12);
  // d 劉氏の皇族がいなくなって家臣が継いだときも、次の皇太子に別の家臣(有力な武将)をじかに書き込まない
  const r12d = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData, ct = c.court;
    ct.ranks.chu = 'emperor'; const hao = c.rulerOf('chu'); ct.startReign('chu', hao, true);
    for (const x of D.persons) if (x.bloodline === 'xuandi' && x.id !== hao.id) c.personStates[x.id] = 'dead';
    delete ct.heirs.chu; c.personStates[hao.id] = 'dead'; c['succeedRuler']('chu', hao);
    const nr = c.rulerOf('chu'); ct['dynastyWatch']();
    const hr = ct.heirOf('chu'); const ord = hr ? ct.successionOrder('chu').find(o => o.p.id === hr.id) : null;
    return { ruler: nr?.name, blood: nr?.bloodline ?? null, heir: hr?.name ?? null, reason: ord?.reason ?? null }; });
  check('12d 皇族がいなくなって家臣が継いでも、次の皇太子に「有力な武将」をじかに立てない', r12d.ruler && r12d.blood !== 'xuandi' && (r12d.heir === null || !/有力な武将/.test(r12d.reason ?? '')), r12d);
  await p.context().close();

  // ---------- 11. 史実のシナリオには影響しない ----------
  p = await open('s=s304');
  const r11 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData; c.speed = 0;
    window.__run(360 * 4);
    return { rouran: !!D.scenario.factions.find(x => x.id === 'rouran'), agents: Object.keys(c.history.agents.status).length, empire: Object.keys(c.empire.st).length, disasters: c.empire.disasters.length, shile: !!D.persons.find(x => x.id === 'shi_le' && x.factionId === 'han_zhao') || 'n/a', debutS304v: c.court.counts.debuts ?? 0, hanState: Object.keys(c.strategy.hanState).length }; });
  check('11 史実のシナリオでは、Version 70 の国家戦略・史実の人物の目標・柔然・帝国の運営・災害は働かない', !r11.rouran && r11.agents === 0 && r11.empire === 0 && r11.disasters === 0 && r11.hanState === 0, r11);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
