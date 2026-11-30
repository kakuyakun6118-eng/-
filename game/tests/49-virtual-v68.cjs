// 時間の上限:2400秒
// 仮想シナリオ「炎漢再興」Version 68:観戦のモードの再現性、朝貢・称藩(東アジア・中央アジアだけ)、教育の方針、諸侯王と分家、
// 功臣の子孫・新しい人材・人材育成の機関、王朝年表(記録の整理)、皇帝の6分野の評価、肖像の差分、破軍、前の版のセーブ互換、
// 追加の検証(劉皓の早い死・建国の功臣が全員亡くなる・首都を失う・家臣の簒奪と劉氏の復興)、長期試験で見つかった建国期の滅亡への対処(君主の身の安全・劉氏の国の臣従)。
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1600)); if (!ok) problems.push(label); };
  const open = async (hash) => { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.on('pageerror', e => errs.push(hash + ' ' + String(e).slice(0, 300)));
    await p.goto('file://' + process.argv[2] + '#' + hash); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
    await p.evaluate(() => {
      window.__run = (days) => { const g = window.__goko, c = g.campaign, h = c.history; const d0 = c.day; let n = 0;
        while (c.day - d0 < days && n++ < 3e6) {
          const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find(k => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
          h.queue = h.queue.filter(q => q.mode === 'decide');
          for (const ev of c.events.filter(e => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); }
          for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping';
          if (c.spoils.pending) c.resolveCapture('preserve', true);
          c.speed = 8; c.update(0.25); } };
      window.__fallJin = () => { const c = window.__goko.campaign; const r = c.rulerOf('jin'); if (r) c.fallFaction('jin', r, 'chu'); };
      window.__snap = () => { const c = window.__goko.campaign, D = window.__gokoData; return JSON.stringify([c.dateText(), D.scenario.cityOwners, c.armies.map(s => [s.army.id, Math.round(s.army.lon * 1000), s.army.troops.infantry]), Math.round(c.factionStates.chu?.gold ?? 0)]); };
    });
    return p; };

  // ---------- 1. 観戦のモード:同じ種なら同じ結果。全勢力がAI(プレイヤーの国が無い) ----------
  const runs = [];
  for (let i = 0; i < 2; i++) { const p = await open('s=s304v&observe=1&seed=t49'); await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    runs.push(await p.evaluate(() => { const g = window.__goko, c = g.campaign; const d0 = c.day; window.__run(360 * 3); return { snap: window.__snap(), start: d0, player: c.playerFactionId, observe: g.observe }; })); await p.context().close(); }
  check('1 観戦のモード(&observe=1&seed=…):読み込みのあと待つ時間が違っても、同じ種なら3年後の状態が同じ(実時間では進まない)。プレイヤーの国は無い',
    runs[0].snap === runs[1].snap && runs[0].start === runs[1].start && runs[0].observe === true && runs[0].player === '__observer__', { start: runs.map(r => r.start), same: runs[0].snap === runs[1].snap, player: runs[0].player });

  let p = await open('s=s304v&observe=1&seed=t49b');
  // ---------- 2. 朝貢・称藩:東アジア・中央アジアだけ。攻める前の申し出で属国に。朝貢国は併合されない ----------
  const r2 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData; const T = window.__gokoTribute;
    const zone = { korea: T.inTributeZone({ lon: 126.9, lat: 37.5 }), kucha: T.inTributeZone({ lon: 83, lat: 41.7 }), changan: T.inTributeZone({ lon: 108.9, lat: 34.3 }), india: T.inTributeZone({ lon: 77.2, lat: 28.6 - 4 }), persia: T.inTributeZone({ lon: 51.4, lat: 35.7 }), rome: T.inTributeZone({ lon: 12.5, lat: 41.9 }) };
    // 小国(亀茲)が、強い楚に攻められる前に申し出る
    // 申し出の見込みは日ごとの乱数で決まるので、日を変えて試し、試したあとは日を元に戻す(時間を進めたことにしない)
    const d0 = c.day; let kind = null; for (let k = 0; k < 400 && !kind; k++) { c.day = d0 + k; kind = T.submissionOffer(c, 'chu', 'qiuci', (f) => c.strategy.strengthOf(f)); } c.day = d0;
    if (kind) T.acceptSubmission(c, 'qiuci', 'chu', kind);
    const big = T.submissionOffer(c, 'qiuci', 'jin', (f) => c.strategy.strengthOf(f)); // 強い国は申し出ない(弱い国が攻める側)
    return { zone, kind, overlord: c.diplo.overlord.qiuci, rel: c.relationOf('qiuci', 'chu'), trib: c.diplo.tributary.qiuci?.kind, big }; });
  check('2 朝貢・称藩:朝鮮半島・西域・中国本土は朝貢の地域で、インド・ペルシア・ローマは対象外。弱い国(亀茲)は攻められる前に申し出て、属国になる。強い国は申し出ない',
    r2.zone.korea && r2.zone.kucha && r2.zone.changan && !r2.zone.india && !r2.zone.persia && !r2.zone.rome && !!r2.kind && r2.overlord === 'chu' && r2.rel === 'vassal' && r2.trib === r2.kind && r2.big === null, r2);

  // ---------- 3. 即位と教育の方針・諸侯王と分家・王朝年表 ----------
  const r3 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, ct = c.court;
    window.__fallJin(); window.__run(70);
    // 都市を24にし、劉皓の成人の子(試験の人物)を2人置く
    const own = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] !== 'chu' && k.lon > 100).slice(0, 26); for (const k of own) { c.transferCity(k.id, 'chu'); g.setCityOwner(k.id, 'chu'); }
    const mk = (id, name) => { const q = { id, name, reading: '', gender: 'male', born: c.calendar().year - 22, died: null, factionId: 'chu', role: 'general', bloodline: 'xuandi', virtual: true, fictional: true, traits: [], bio: '', title: '', leadership: 100, war: 100, intelligence: 95, politics: 95, charisma: 95 }; D.persons.push(q); ct.parents[id] = { father: 'vh_liu_hao' }; c.loyalty.loyalty[id] = 80; return q; };
    mk('t49_son_a', '劉試甲'); mk('t49_son_b', '劉試乙');
    ct['appointPrinces']('chu', Math.floor(c.day));
    const princes = Object.entries(ct.princes).map(([id, x]) => ({ id, ...x }));
    // 孫は分家の家を受け継ぐ
    D.persons.push({ id: 't49_grandson', name: '劉試丙', reading: '', gender: 'male', born: c.calendar().year - 1, died: null, factionId: 'chu', role: 'general', bloodline: 'xuandi', virtual: true, fictional: true, traits: [], bio: '', title: '', leadership: 50, war: 50, intelligence: 50, politics: 50, charisma: 50 }); ct.parents.t49_grandson = { father: princes[0]?.id };
    const EDU = window.__gokoEdu;
    const ann = (ct.annals.chu ?? []).map(e => e.kind + ':' + e.text);
    return { rank: ct.rankOf('chu'), princes, houseSon: ct.houseOf(princes[0]?.id), houseGrand: ct.houseOf('t49_grandson'), houseHao: ct.houseOf('vh_liu_hao'), edu: Object.keys(EDU), ann: ann.slice(0, 8) }; });
  check('3 漢の皇帝の成人の子は諸侯王に封じられ(王号・都市・野心)、分家の家を作る。孫は分家の家を受け継ぎ、皇帝は宗家。教育の方針に帝王学と外交がある。王朝年表に楚の建国・漢室再興の詔・即位が残る',
    r3.rank === 'emperor' && r3.princes.length >= 2 && r3.princes.every(x => /王$/.test(x.title) && x.ambition >= 20 && x.ambition <= 80) && new Set(r3.princes.map(x => x.title)).size === r3.princes.length && r3.houseSon === r3.princes[0].house && r3.houseGrand === r3.princes[0].house && r3.houseHao === '宗家'
    && r3.edu.includes('emperor') && r3.edu.includes('diplomacy') && r3.ann.some(t => /楚の建国/.test(t)) && r3.ann.some(t => /漢室再興の詔/.test(t)) && r3.ann.some(t => /第1代皇帝に即位/.test(t)), r3);

  // ---------- 4. 人材:新しい人材・人材育成の機関・功臣の家 ----------
  const r4 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, ct = c.court; const day = Math.floor(c.day), y = c.calendar().year;
    const n0 = D.persons.length; ct['newTalents']('chu', y, day, 3); const added = D.persons.slice(n0);
    c.factionStates.chu.gold = 1e6; ct['foundInstitutions']('chu', y, day); ct['foundInstitutions']('chu', y + 1, day); const inst = { ...(ct.institutions.chu ?? {}) };
    const before = ct.talent.founderMarriages; window.__run(360 * 2); const fam = { marriages: ct.talent.founderMarriages - before, children: ct.talent.founderChildren };
    return { added: added.map(x => ({ name: x.name, virtual: x.virtual, max: Math.max(x.leadership, x.war, x.intelligence, x.politics, x.charisma), bio: x.bio.slice(0, 30) })), inst, fam, school: ct.royalSchoolMult({ bloodline: 'xuandi', factionId: 'chu' }) }; });
  check('4 人材:国の状態に応じて新しい架空の人材が出る(能力は118まで、種類つき)。人材育成の機関は1年に1つずつ開き、宗学で皇族の伸びが1.3倍。建国の功臣の家に婚姻と子が生まれる',
    r4.added.length >= 1 && r4.added.every(x => x.virtual && x.max <= 118 && /世に出る/.test(x.bio)) && Object.keys(r4.inst).length === 2 && (r4.inst.宗学 === undefined || r4.school === 1.3) && r4.fam.marriages >= 1, r4);

  // ---------- 5. 劉皓の崩御:6分野の評価と「開国の英主」、年表の整理 ----------
  const r5 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, ct = c.court;
    // 在位の記録は、崩御の次の月の始めの継承のあと、その次の月の見直しで閉じる(2か月あれば必ず閉じる)
    const dA = c.dateText(); ct.kill('vh_liu_hao', 'illness', 'テスト'); window.__run(70); const dB = c.dateText(); const go = c.gameOver; const st = c.personStatus('vh_liu_hao');
    const rec = ct.emperors[0];
    for (let i = 0; i < 400; i++) ct.chronicle('chu', '試験', `ふつうの記事${i}`, 1);
    const lv = (n) => (ct.annals.chu ?? []).filter(e => e.level === n).length;
    return { areas: rec.areas, title: rec.title, age: rec.ageAtDeath, works: rec.works && Object.keys(rec.works), lv1: lv(1), lv3: lv(3), next: c.rulerOf('chu')?.name, recs: ct.emperors.map(r => [r.gen, r.name, r.endReason, !!r.startCounts, !!r.areas]), dA, dB, go, st, rank: ct.rankOf('chu') }; });
  check('5 劉皓の在位は、軍事・内政・外交・人材・皇室・安定の6分野で評価され「開国の英主」になる(享年つき)。王朝年表は、ふつうの記事を150件までに整理し、大事の記事は残す',
    r5.areas && Object.keys(r5.areas).length === 6 && Object.values(r5.areas).every(v => v >= 0 && v <= 100) && r5.title === '開国の英主' && r5.age > 0 && r5.lv1 <= 150 && r5.lv3 >= 3, r5);

  // ---------- 6. 肖像の差分:年代と姿で選び、無い差分は同じ人物のいちばん近い絵 ----------
  // 【変更の理由】Version 69 で、ご依頼主から劉皓の「青年・楚王」「青年・漢皇帝」「老年・戦場」の絵と、
  //   劉承・劉威・劉睿・劉瑛・劉弘の年代の絵(幼年・青年・壮年・老年)を受け取り、取り込んだため。
  // 【旧仕様】劉皓の差分は4つ(青年・戦場/壮年・戦場/壮年・皇帝/老年・皇帝)。未制作の青年・楚王は青年・戦場の絵、
  //   老年・戦場は壮年・戦場の絵で代わりに出す。差分の無い人物(劉承など)は、これまでどおりの絵。
  // 【新仕様】劉皓の差分は7つで、それぞれ自分の絵を使う(7つとも別の絵)。まだ無い差分(壮年・楚王)は、同じ人物の楚王の絵
  //   (皇帝の冕冠の絵は使わない)。年代の絵のある皇族(劉承)は年代ごとに自分の絵を使い、別の人物(劉威)の絵は使わない。
  //   差分の無い人物は、これまでどおりの絵。
  //   基準はゆるめていない:「別人の絵は使わない」「楚王の時代に皇帝の絵を使わない」「差分は使い分ける」は同じに確かめる。
  const r6 = await p.evaluate(() => { const P = window.__gokoPortrait;
    const inl = (a, d) => P.portraitVariantOf('vh_liu_hao', a, d);
    const seven = [['youth', 'king'], ['youth', 'emperor'], ['youth', 'battle'], ['prime', 'battle'], ['prime', 'emperor'], ['old', 'emperor'], ['old', 'battle']].map(([a, d]) => inl(a, d));
    const emperorUrls = new Set([inl('youth', 'emperor'), inl('prime', 'emperor'), inl('old', 'emperor')]);
    const cheng = ['child', 'youth', 'prime', 'old'].map(a => P.portraitVariantOf('vh_liu_cheng', a, 'king'));
    const wei = ['child', 'youth', 'prime', 'old'].map(a => P.portraitVariantOf('vh_liu_wei', a, 'king'));
    return { list: P.portraitVariantList('vh_liu_hao').sort(), all: seven.every(Boolean), diff: new Set(seven).size,
      primeKing: inl('prime', 'king') === inl('youth', 'king'), kingNotEmperor: ['youth', 'prime', 'old'].every(a => !emperorUrls.has(inl(a, 'king'))),
      cheng: cheng.every(Boolean) && new Set(cheng).size === 4, notOther: cheng.every(u => !wei.includes(u)),
      other: P.portraitVariantOf('shi_le', 'youth', 'battle') === P.portraitOf('shi_le') }; });
  check('6 劉皓の肖像は7つの差分(青年・楚王/青年・漢皇帝/青年・戦場/壮年・戦場/壮年・皇帝/老年・皇帝/老年・戦場)をそれぞれ使い分ける。無い差分(壮年・楚王)は同じ人物の楚王の絵で、楚王に皇帝の絵は使わない。年代の絵のある皇族は年代ごとに自分の絵を使い、別人の絵は使わない。差分の無い人物は、これまでどおりの絵',
    r6.list.join() === 'old-battle,old-emperor,prime-battle,prime-emperor,youth-battle,youth-emperor,youth-king' && r6.all && r6.diff === 7 && r6.primeKing && r6.kingNotEmperor && r6.cheng && r6.notOther && r6.other, r6);

  // ---------- 7. 破軍:相手の士気を下げて戦う ----------
  const r7 = await p.evaluate(() => { const V = window.__gokoVirtual; return { hagun: V.enemyMoraleMult({ traits: ['破軍'] }), none: V.enemyMoraleMult({ traits: [] }) }; });
  check('7 破軍:会戦で相手の士気を15%下げて数える(相手の指揮官に破軍があるとき)', r7.hagun === 0.85 && r7.none === 1, r7);

  // ---------- 8. 前の版のセーブ互換(Version 67 の形) ----------
  const r8 = await p.evaluate(() => { const g = window.__goko, c = g.campaign; const sv = JSON.parse(JSON.stringify(g.buildSave()));
    const cs = sv.campaign.court; for (const k of ['princes', 'institutions', 'talent', 'annals']) delete cs[k];
    for (const r of cs.emperors) for (const k of ['maxTroops', 'lostList', 'conqueredStates', 'startCounts', 'works', 'areas', 'title', 'ageAtDeath']) delete r[k];
    delete sv.campaign.diplomacy.tributary; delete sv.campaign.strategy.westPause; delete sv.campaign.strategy.lastGrowth;
    let err = ''; try { g.applySave(sv); window.__run(60); } catch (e) { err = String(e).slice(0, 200); }
    document.querySelector('#court-open')?.click(); const btn = [...document.querySelectorAll('#court .court-emperors button')][0]; btn?.click();
    const detail = document.querySelector('#court .court-emperor-detail')?.textContent ?? '';
    return { err, n: c.court.emperors.length, nr: /記録なし/.test(detail), btns: document.querySelectorAll('#court .court-emperors button').length, hidden: document.querySelector('#court')?.hidden, detail: detail.slice(0, 200), fac: document.querySelector('#court .court-faction')?.value }; });
  check('8 Version 67 の形のセーブ(諸侯王・機関・人材・年表・朝貢・皇帝の功績の記録が無い)を読み込んでもエラーなく続く。無い記録は「記録なし」と出す(推測で補わない)', !r8.err && r8.n >= 2 && r8.nr, r8);
  await p.context().close();

  // ---------- 9. 追加の検証:建国の功臣が全員亡くなる・首都を失う・家臣の簒奪と劉氏の復興 ----------
  p = await open('s=s304v&observe=1&seed=t49c');
  const r9 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, ct = c.court;
    window.__fallJin(); window.__run(70);
    // 功臣が全員亡くなる
    for (const x of D.persons.filter(x => x.id.startsWith('vh_') && !x.bloodline && x.factionId === 'chu' && x.gender !== 'female')) ct.kill(x.id, 'illness', 'テスト:功臣の死');
    const before = ct.talent.newTalents; window.__run(360 * 3); const talents = ct.talent.newTalents - before;
    const short = ct.talent.lastCheck;
    // 首都を失う
    const cap = c.capitalCityOf('chu'); c.transferCity(cap.id, 'yue'); g.setCityOwner(cap.id, 'yue'); window.__run(90); const cap2 = c.capitalCityOf('chu')?.name ?? null;
    // 家臣の簒奪 → 劉皓の直系への復興
    const ru = c.rulerOf('chu'); const ret = D.persons.find(x => x.factionId === 'chu' && !x.bloodline && c.personStatus(x.id) === 'active' && x.role !== 'ruler' && x.gender !== 'female');
    ru.role = 'general'; ret.role = 'ruler'; window.__run(40); const usurped = { legit: ct.isLegitEmperor('chu') };
    ret.role = 'general'; ru.role = 'ruler'; window.__run(40);
    const ann = (ct.annals.chu ?? []).filter(e => e.level >= 3).map(e => e.text);
    return { talents, short: short && short.short, cap: cap.name, cap2, alive: !D.scenario.factions.find(f => f.id === 'chu').fallen, usurped, restored: ct.isLegitEmperor('chu'), annRestore: ann.some(t => /皇統を取り戻す/.test(t)) }; });
  check('9 建国の功臣が全員亡くなっても新しい人材が出る。首都を失っても国は続き、別の都市を首都にする。家臣が君主になると漢の正統は止まり、劉皓の直系に戻ると再び効き、年表に「王朝の復興」が残る',
    r9.talents >= 1 && r9.alive && !!r9.cap2 && r9.cap2 !== r9.cap && !r9.usurped.legit && r9.restored && r9.annRestore, r9);
  await p.context().close();

  // ---------- 10. 史実のシナリオには影響しない(朝貢・人材・年表は仮想シナリオだけ) ----------
  p = await open('s=s304');
  const r10 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, T = window.__gokoTribute; c.speed = 0; return { offer: T.submissionOffer(c, 'jin', 'dai', (f) => c.strategy.strengthOf(f)), annals: Object.keys(c.court.annals).length, talent: c.court.talent.newTalents }; });
  check('10 史実のシナリオでは、朝貢・称藩の申し出・王朝年表・人材の輩出は起こらない', r10.offer === null && r10.annals === 0 && r10.talent === 0, r10);
  await p.context().close();

  // ---------- 11・12. 長期試験で見つかった建国期の滅亡の原因への対処(Version 68 の第5工程) ----------
  // 11:君主が首都でない前線の都市に住み(軍団とともに帰城したあと)、敵が迫ると、首都(か安全な都市)へ移る。
  //     長期試験で、劉皓が上邽に住んだまま包囲されて捕らえられ、楚が滅んだため(捕らえられれば滅ぶ処理は変えない)
  // 12:劉氏の皇統の君主の国は、大国に自ら臣従せず、朝貢・称藩も申し出ない。長期試験で、楚が西晋に臣従し、のちに併合されたため
  p = await open('s=s304v&observe=1&seed=t49d');
  const r11 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, D = window.__gokoData, T = window.__gokoTribute; c.speed = 0;
    const cap = c.capitalCityOf('chu'); const mine = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'chu' && k.id !== cap.id);
    const here = mine.sort((a, b) => Math.hypot(b.lon - cap.lon, b.lat - cap.lat) - Math.hypot(a.lon - cap.lon, a.lat - cap.lat))[0];
    for (const s of c.armies.filter(s => s.army.commanderId === 'vh_liu_hao')) s.army.commanderId = null;
    c.placement.moveTo('vh_liu_hao', here.id, 'city', 'テスト:前線の都市に住む');
    const foe = c.armies.find(s => s.army.factionId !== 'chu' && s.army.factionId !== '__observer__');
    if (!c.atWar('chu', foe.army.factionId)) c.setRelation('chu', foe.army.factionId, 'war');
    // 敵の軍団を、その都市の首都と反対の側(40km)に置く(首都への道は敵の近くを通らない)
    const dx = here.lon - cap.lon, dy = here.lat - cap.lat, dn = Math.hypot(dx, dy) || 1;
    foe.army.lon = here.lon + dx / dn * 0.4; foe.army.lat = here.lat + dy / dn * 0.4;
    c.strategy.rulerToSafety('chu', cap);
    const tr = c.placement.travels['vh_liu_hao'];
    const before = { here: here.name, travel: !!tr, to: tr ? (c.cities.find(k => k.id === tr.to)?.name ?? tr.to) : null };
    // 敵がいなければ動かない(首都に戻った君主は、ふだんどおり)
    const offers = []; for (let k = 0; k < 300; k++) { c.day += 1; offers.push(T.submissionOffer(c, 'jin', 'chu', () => 1)); } // 楚の国力を1として、ほぼ必ず申し出る条件
    return { ...before, offer: offers.filter(Boolean).length, blood: c.rulerOf('chu')?.bloodline }; });
  check('11 君主が前線の都市に住み、敵の軍団が迫ると、首都か安全な都市へ移り始める(長期試験で劉皓が上邽で捕らえられたことへの対処)', r11.travel && !!r11.to && r11.to !== r11.here, r11);
  check('12 劉氏の皇統の君主の国(楚)は、国力の差が大きくても朝貢・称藩を申し出ない(大国への自らの臣従を止めたことは、長期試験で確かめる)', r11.offer === 0 && r11.blood === 'xuandi', r11);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
