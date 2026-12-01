// 仮想シナリオ「炎漢再興」の長期の進行を1回走らせ、王朝の記録をJSONに書く(Version 67 の比較試験の道具)。
// どの版(Version 64・65・67)の公開版の index.html でも動くように、無い項目は飛ばす。
// 進め方:AIだけ。プレイヤーの国は新羅にし、プレイヤーの国が滅んだら、漢(楚)以外の生きている国へ移す
// (テスト45のように楚がプレイヤーの国になると、楚のAIが止まるため。Version 67 の第1工程の調査を参照)。
// node dynasty-batch.cjs <index.html> <years> <seed> <out.json>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [html, years, seed, outp, mode] = process.argv.slice(2); // mode:killHao(2年目に劉皓が亡くなる)・killFounders(5年目に建国の功臣が全員亡くなる)・noHan(Version 69:楚を初期の領土にとどめる=楚のAIを止める。史実の再現の試験A)
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
  // Version 68:観戦のモード(全勢力がAI・実時間では進まない)と、URLの乱数の種。古い版はこの指定を読まないので、下で種を入れ直す
  await p.goto('file://' + html + '#s=s304v&observe=1' + (seed ? '&seed=' + encodeURIComponent(seed) : '')); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  const t0 = Date.now();
  const hmode = process.env.HMODE || '';
  const hstrat = process.env.HSTRAT || '';
  const res = await p.evaluate(({ years, seed, mode, hmode, hstrat }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData, V = window.__gokoVirtual; c.speed = 0;
    const observe = !!g.observe;
    if (!observe) { if (seed && window.__gokoSeed) window.__gokoSeed(seed); g.changeSettings({ playerFactionId: 'silla', historyMode: hmode || 'normal' }); }
    else g.changeSettings({ historyMode: hmode || 'normal' });
    const F = 'chu', K = ['leadership', 'war', 'intelligence', 'politics', 'charisma'];
    if (mode === 'noHan') { const cf = D.scenario.factions.find((f) => f.id === F); cf.passive = true; }
    // Version 71:国家戦略の比べる試験(A Version 70 の従来の戦略/B 江南統一のあとで北伐/C 江南統一を優先しつつ好機に二都回復。既定は C)
    if (hstrat && c.strategy.hanMode !== undefined) c.strategy.hanMode = hstrat;
    const haoLog = []; let haoSt = c.personStatus('vh_liu_hao'); let haoDeadDay = null;
    // Version 70 の史実の再現の試験:B 楚・漢は荊州の周辺だけで動く/E 楚・漢がいない(楚の都市は西晋に戻し、楚の人物は世にいない)
    if (mode === 'jingzhou') c.strategy.testOnlyCities = new Set(['xiangyang', 'jiangling', 'wan', 'wuchang', 'xinye', 'changsha', 'shangyong', 'yongan', 'runan']);
    if (mode === 'noChu') { for (const k of c.cities) if (D.scenario.cityOwners[k.id] === F) D.scenario.cityOwners[k.id] = 'jin'; for (const x of D.persons.filter((x) => x.factionId === F)) { x.factionId = ''; if (c.personStatus(x.id) !== 'dead') c.court.kill(x.id, 'illness', '試験:楚・漢のいない世界'); } const cf = D.scenario.factions.find((f) => f.id === F); cf.fallen = true; cf.passive = true; }
    const heapTrace = [];
    const fn = (f) => D.scenario.factions.find((x) => x.id === f)?.name ?? f;
    const cityN = () => c.cities.filter((k) => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === F).length;
    const power = () => { let pop = 0, troops = 0; for (const k of c.cities) { if (D.scenario.cityOwners[k.id] !== F) continue; const st = c.cityStates[k.id]; pop += st?.pop ?? k.population ?? 0; troops += st?.garrison ?? 0; } for (const s of c.armies) if (s.army.factionId === F) troops += s.army.troops.infantry + s.army.troops.cavalry + s.army.troops.archer; return { cities: cityN(), pop: Math.round(pop), troops: Math.round(troops), gold: Math.round(c.factionStates[F]?.gold ?? 0) }; };
    const core = () => { const ex = new Set(['wandu', 'pyongyang', 'hanseong', 'geumseong', 'tuyuhunting']); const cc = c.cities.filter((k) => k.kind !== 'pass' && k.lon >= 96 && !ex.has(k.id) && !k.nomad); return cc.filter((k) => D.scenario.cityOwners[k.id] === F).length / cc.length; };
    const out = { observe, trace: [], decades: [], rulers: [], succession: [], fell: null, maxCities: 0, maxCore: 0, anomalies: [], switches: [] };
    const deadSet = new Set(), revived = new Set();
    let lastRuler = null; const pendingSucc = []; let lm = -1; const h = c.history; const d0 = c.day; let n = 0; let ly = c.calendar().year;
    out.decades.push({ y: c.calendar().year, ...power() });
    while (c.day - d0 < years * 360 && n++ < 2e7) {
      if (c.gameOver) { const nx = D.scenario.factions.filter((f) => !f.fallen && f.id !== F && c.cities.some((k) => D.scenario.cityOwners[k.id] === f.id))[0]; if (!nx) break; out.switches.push([c.dateText(), c.playerFactionId, nx.id]); c.gameOver = false; g.changeSettings({ playerFactionId: nx.id }); }
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const m = Math.floor(c.day / 30); if (m === lm) continue; lm = m;
      // 追加の検証:劉皓の早い死・建国の功臣が全員亡くなる
      if (mode === 'killHao' && c.day - d0 >= 720 && c.personStatus('vh_liu_hao') !== 'dead') c.court.kill('vh_liu_hao', 'illness', '試験:劉皓が早く亡くなる');
      if (mode === 'killFounders' && c.day - d0 >= 1800 && !out.foundersKilled) { out.foundersKilled = true; for (const x of D.persons.filter((x) => x.id.startsWith('vh_') && !x.bloodline && c.personStatus(x.id) !== 'dead')) c.court.kill(x.id, 'illness', '試験:功臣が全員亡くなる'); }
      // 毎月:君主の交代と、その前後の国力(交代の月と12か月後)
      { const hs = c.personStatus('vh_liu_hao'); if (hs !== haoSt) { haoLog.push([c.dateText(), haoSt, hs, hs === 'dead' ? (c.court.causeOf?.('vh_liu_hao')?.cause ?? '') : '']); if (hs === 'dead' && haoDeadDay === null) haoDeadDay = Math.floor(c.day); haoSt = hs; } }
      const r = c.rulerOf(F); const rn = r ? r.id : null;
      if (rn !== lastRuler) { const pw = power(); out.rulers.push([c.dateText(), r?.name ?? null, r ? K.map((k) => r[k]).join('/') : '', r?.bloodline ?? '', r ? (r.traits ?? []).join('・') : '']); if (lastRuler) pendingSucc.push({ at: m, date: c.dateText(), to: r?.name ?? null, before: pw }); lastRuler = rn; }
      for (const ps of pendingSucc) if (!ps.after && m - ps.at >= 12) { ps.after = power(); out.succession.push(ps); }
      const cn = cityN(); out.maxCities = Math.max(out.maxCities, cn); out.maxCore = Math.max(out.maxCore, core());
      if (!out.fell && (D.scenario.factions.find((f) => f.id === F).fallen || c.isFallen?.(F))) out.fell = c.dateText();
      const y = c.calendar().year; if (y !== ly) { ly = y; { for (const x of D.persons) { const ps = c.personStatus(x.id); if (ps === 'dead') deadSet.add(x.id); else if (deadSet.has(x.id) && ps === 'active') revived.add(x.id); } } if ((y - 304) % 10 === 0) out.decades.push({ y, ...power() }); if ((y - 304) % 100 === 0 && performance.memory) heapTrace.push([y, Math.round(performance.memory.usedJSHeapSize / 1048576)]);
        // 年ごとの判断の記録(方針・戦争の相手・最後の判断の記録)
        const post = c.strategy.posture?.[F]; const wars = D.scenario.factions.filter((x) => x.id !== F && !x.fallen && c.atWar(F, x.id)).map((x) => x.name);
        out.trace.push({ y, phase: c.strategy.hanPhase ? c.strategy.hanPhase(F) : null, cities: cityN(), troops: power().troops, gold: power().gold, ruler: c.rulerOf(F)?.name ?? null, posture: post?.posture ?? null, why: (post?.reason ?? '').slice(0, 80), wars, log: (c.strategy.log ?? []).filter((l) => l.factionId === F).slice(-4).map((l) => l.date + ' ' + l.text.slice(0, 100)) }); }
    }
    // 異常の点検:能力値の範囲・国の補正の上限・漢の正統の数
    for (const x of D.persons) for (const k of K) if (!(x[k] >= 1 && x[k] <= (x.virtual ? 120 : 100))) out.anomalies.push(`${x.name}:${k}=${x[k]}`);
    if (V?.factionMult) { V.clearTraitCache(); const list = V.factionTraitEffects(F, Math.floor(c.day)); const fm = (k, a, z) => V.factionMult(list, k, a, z); const inc = V.incomeMult(list);
      out.effects = { legitCount: list.filter((e) => /漢の皇帝/.test(e.label ?? '')).length, armyBattle: fm('armyBattle', 1, 2), conscript: fm('conscript', 1, 1.6), armyFood: fm('armyFood', 0.5, 1), rebellion: fm('rebellion', 0.2, 1), income: inc };
      const raw = list.reduce((s2, e) => s2 * (e.armyBattle ?? 1), 1); if (out.effects.legitCount > 1) out.anomalies.push('漢の正統が2つ以上'); out.effects.rawArmyBattle = raw; }
    const ct = c.court;
    out.emperors = (ct.emperors ?? []).filter((r) => r.factionId === F).map((r) => ({ gen: r.gen, name: r.name, type: r.type ?? null, traits: r.traits ?? null, legit: r.legit ?? null, goals: r.goals ?? null, acc: r.accYear, end: r.endYear, reason: r.endReason, cities: [r.citiesStart, r.citiesEnd], pop: [r.popStart ?? null, r.popEnd ?? null], gold: [r.goldStart ?? null, r.goldEnd ?? null], troops: [r.troopsStart ?? null, r.troopsEnd ?? null], conquered: (r.conquered ?? []).length, expeditions: r.expeditions ?? null, vassalized: r.vassalized ?? null, temple: r.templeName, post: r.posthumous, score: r.score ?? null, grade: r.grade ?? null, areas8: r.areas8 ?? null, policy: r.policy ?? null, failures: r.failures ?? null, bio: r.bio ?? null, ageAcc: r.ageAtAccession ?? null }));
    // Version 69:盛世・文化・威信
    out.golden = (ct.goldenAges ?? []).filter((g) => g.factionId === F); out.culture = Math.round(ct.culture?.[F] ?? 0); out.prestige = Math.round(ct.prestige?.[F] ?? 0);
    const blood = D.persons.filter((x) => x.bloodline === 'xuandi');
    out.blood = { total: blood.length, bornInGame: blood.filter((x) => x.id.startsWith('born_')).length, prodigies: blood.filter((x) => /天賦の才/.test(x.bio ?? '')).length, alive: blood.filter((x) => c.personStatus(x.id) !== 'dead').length };
    // Version 68:人材(功臣の子孫・新しい人材)・諸侯王・人材育成の機関・才能の段階
    out.talent = ct.talent ?? null; out.princes = Object.entries(ct.princes ?? {}).map(([id, pr]) => ({ name: D.persons.find((x) => x.id === id)?.name, ...pr, alive: c.personStatus(id) !== 'dead' })); out.institutions = ct.institutions?.[F] ?? null;
    out.tiers = blood.reduce((m, x) => { const t = (x.bio ?? '').match(/宣帝の血統\([^・]*・([^)]*)\)/)?.[1]; if (t) m[t] = (m[t] ?? 0) + 1; return m; }, {});
    out.tributary = Object.entries(c.diplo.tributary ?? {}).map(([v, t]) => ({ v: fn(v), kind: t.kind, overlord: fn(t.overlord), mine: t.overlord === F }));
    out.annals = (ct.annals?.[F] ?? []).length; out.annalsTop = (ct.annals?.[F] ?? []).filter((e) => e.level >= 3).slice(0, 12).map((e) => e.date + ' ' + e.text);
    out.virtualOfficers = D.persons.filter((x) => x.factionId === F && x.virtual && !x.bloodline && c.personStatus(x.id) === 'active').length;
    const st = c.strategy.st?.(F) ?? {};
    // Version 69:停滞の診断の記録と、君主の退避・首都への帰還の数
    out.stall = (c.strategy.stallLog?.[F] ?? []).slice(-6).map((e) => ({ date: e.date, cities: e.cities, reasons: e.reasons, actions: e.actions }));
    out.stallCount = (c.strategy.stallLog?.[F] ?? []).length;
    // Version 70:段階的な国家戦略(段階・経路)と停滞の検知の記録、皇帝の即位の年
    out.hanPhase = c.strategy.hanPhase ? c.strategy.hanPhase(F) : null;
    // Version 71:江南統一・二都回復の記録(達成の日)・北伐の好機・親征・劉皓の捕縛と死・君主の捕縛による継承
    { const hst = c.strategy.hanState?.[F] ?? {}; out.v71 = { mode: c.strategy.hanMode ?? 'A', d0, marks: hst.marks ?? {}, oppCount: hst.oppCount ?? 0, oppFirst: hst.oppFirst ?? null, royalCampaigns: hst.royalCampaigns ?? 0, captive: c.captiveLog ? c.captiveLog() : [], hao: haoLog, haoDeadDay, jiangnanShare: c.strategy.jiangnanShare ? c.strategy.jiangnanShare(F) : null, roles: Object.values(hst.roles ?? {}) }; }
    out.hanStall = (c.strategy.hanStallLog?.[F] ?? []).map((e) => ({ date: e.date, phase: e.phase, kinds: e.kinds, rest: e.rest, actions: e.actions, cities: e.cities }));
    out.phaseLog = (c.strategy.log ?? []).filter((l) => l.factionId === F && /国家戦略の段階|漢室再興の使命:西晋に宣戦/.test(l.text)).map((l) => l.date + ' ' + l.text.slice(0, 120));
    // Version 70:歴史の事件の7つの状態と原因、史実の重要人物の目標の状態
    if (c.history.state7) { out.state7 = c.history.defs.filter((d) => !d.virtual).map((d) => { const x = c.history.state7(d); return [d.id, d.year, x.state, x.cause, x.why.slice(0, 60)]; }); }
    if (c.history.agents) out.agents = Object.fromEntries(Object.entries(c.history.agents.status).map(([k, v]) => [k, [v.state, v.why.slice(0, 60)]]));
    out.histMode = c.historyMode;
    // Version 70:人物の重複・復活、皇帝の固有特性の適用(効果表にある・3〜6個)
    { const ids = D.persons.map((x) => x.id); out.dupPersons = ids.filter((x, i) => ids.indexOf(x) !== i).slice(0, 10); out.revived = [...revived].slice(0, 10);
      const T = V?.TRAITS ?? {}; const emps = (ct.emperors ?? []).filter((r) => r.factionId === F);
      out.traitCheck = { n: emps.length, ok: emps.filter((r) => (r.traits ?? []).length >= 3 && (r.traits ?? []).length <= (r.personId === 'vh_liu_hao' ? 99 : 6) && (r.traits ?? []).every((t) => !!T[t])).length, unknown: [...new Set(emps.flatMap((r) => (r.traits ?? []).filter((t) => !T[t])))].slice(0, 10) }; }
    out.hanStallCount = (c.strategy.hanStallLog?.[F] ?? []).length;
    // Version 70:帝国の運営(指標・改革・災害・宮廷政治)
    if (c.empire) { out.empire = { indices: c.empire.indices(F), reforms: c.empire.st[F]?.reforms ?? {}, disasters: c.empire.disasters.filter((d) => d.f === F).map((d) => [d.y, d.label, d.choice, d.popLost]), allDisasters: c.empire.disasters.length, politics: c.empire.politics.filter((p) => p.f === F).map((p) => [p.y, p.kind]) }; }
    out.emperorYear = (ct.emperors ?? []).filter((r) => r.factionId === F).map((r) => r.accYear)[0] ?? null;
    out.ruler = { evac: st.rulerEvacuations ?? 0, returns: st.rulerReturns ?? 0, caught: st.rulerCaught ?? 0 };
    out.west = { plans: st.westPlans ?? 0, dispatched: st.westDispatched ?? 0, arrived: st.westArrived ?? 0, won: st.westWon ?? 0, failed: st.westFailed ?? 0, vassals: st.westVassals ?? 0, diplomatic: st.westDiplomatic ?? 0, annexed: st.annexed ?? 0, wars: st.wars ?? 0 };
    out.unrest = { rebellions: c.loyalty.counts?.rebellions ?? null, defections: c.loyalty.counts?.defections ?? null, disputes: ct.counts?.disputes ?? null, civilWars: ct.counts?.civilWars ?? null, usurpations: ct.counts?.usurpations ?? null, successions: ct.counts?.successions ?? null };
    out.final = { date: c.dateText(), name: fn(F), rank: ct.rankOf?.(F), ...power(), core: core(), unifiedFlag: c.history?.flags?.vh_unified === F, ruler: c.rulerOf(F)?.name ?? null, survived: !out.fell && cityN() > 0 };
    out.unified = out.final.unifiedFlag || out.maxCore >= 0.8;
    // セーブ互換:書き出して読み直し、皇帝の型・特性・称号が変わらないか
    try {
      const before = JSON.stringify([(ct.emperors ?? []).map((r) => [r.name, r.type, (r.traits ?? []).join()]), ct.emperorTraits ?? null, D.persons.filter((x) => x.bloodline).map((x) => x.id + ':' + (x.traits ?? []).join() + ':' + (x.title ?? ''))]);
      const sv = JSON.parse(JSON.stringify(g.buildSave())); const kb = Math.round(JSON.stringify(sv).length / 1024); g.applySave(sv);
      const after = JSON.stringify([(c.court.emperors ?? []).map((r) => [r.name, r.type, (r.traits ?? []).join()]), c.court.emperorTraits ?? null, D.persons.filter((x) => x.bloodline).map((x) => x.id + ':' + (x.traits ?? []).join() + ':' + (x.title ?? ''))]);
      out.save = { ok: before === after, kb };
    } catch (e) { out.save = { ok: false, err: String(e).slice(0, 200) }; }
    out.heapMB = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    out.heapTrace = heapTrace;
    // Version 69:史実の事件の判定(6つの区分)・楚漢による消滅・データの事件の状態、皇統の世代・家の数
    const H = c.history; const hd = H.defs.filter((d) => !d.virtual);
    out.history = hd.reduce((m, d) => { const k = H.deviation(d).kind; m[k] = (m[k] ?? 0) + 1; return m; }, {});
    out.hanCancelled = hd.filter((d) => H.records[d.id].status === 'cancelled' && /楚・漢|楚に|漢に|皇統の国/.test(H.records[d.id].why ?? '')).length;
    out.histEvents = hd.map((d) => [d.id, d.year, H.deviation(d).kind, (H.deviation(d).why ?? '').slice(0, 60)]);
    const genOf = (id, n = 0) => { if (id === 'vh_liu_hao') return n + 1; const f = ct.fatherOf?.(id) ?? ct.motherOf?.(id); return f && n < 40 ? genOf(f, n + 1) : 0; };
    out.generations = Math.max(0, ...blood.map((x) => genOf(x.id)));
    out.houses = new Set(blood.map((x) => ct.houseOf?.(x.id) ?? '宗家')).size;
    out.types9 = (ct.emperors ?? []).filter((r) => r.factionId === F).map((r) => r.type);
    return out;
  }, { hmode, hstrat, years: +years, seed, mode });
  res.seed = seed; res.years = +years; res.mode = mode ?? null; res.sec = Math.round((Date.now() - t0) / 1000); res.errs = errs;
  fs.writeFileSync(outp, JSON.stringify(res));
  console.log(JSON.stringify({ seed, years, sec: res.sec, survived: res.final.survived, cities: res.final.cities, max: res.maxCities, emperors: res.emperors.length, errs: errs.length }));
  await b.close();
})();
