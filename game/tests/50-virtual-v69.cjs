// 時間の上限:2400秒
// 仮想シナリオ「炎漢再興」Version 69:君主の身の安全と首都への帰還、停滞の診断、皇帝の9つの型と旧セーブの置き換え、新しい固有特性と漢の正統の表示、
// 8分野の評価・9段階・廟号諡号・伝記、盛世(効果と上限)、宮廷の画面(歴代皇帝・漢朝実録・皇統譜・盛世)、肖像の場面(楚王の時代に冕冠を出さない)、
// 皇帝生活の王朝の知らせ、史実連動型の歴史事件(楚・漢の不介入・介入・人物の登用・天下統一のあと・完全仮想・旧セーブ・楚漢の領土の守り)。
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
      window.__fallJin = () => { const c = window.__goko.campaign; const r = c.rulerOf('jin'); if (r) c.fallFaction('jin', r, 'chu'); };
    });
    return p; };

  // ---------- 1. 君主の身の安全:首都でない都市にいて、危険が無ければ、30日たつと首都へ戻る ----------
  let p = await open('s=s304v&observe=1&seed=t50a');
  const r1 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData; c.speed = 0;
    const cap = c.capitalCityOf('chu'); const here = c.cities.find(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'chu' && k.id !== cap.id);
    for (const s of c.armies.filter(s => s.army.commanderId === 'vh_liu_hao')) s.army.commanderId = null;
    // 敵の軍団を遠ざけて(1000km以上)、安全な状態を作る
    for (const s of c.armies) if (c.atWar('chu', s.army.factionId)) { s.army.lon = 70; s.army.lat = 50; }
    c.placement.moveTo('vh_liu_hao', here.id, 'city', 'テスト:首都でない都市');
    c.strategy.capDefDay.chu = { rulerSafe: Math.floor(c.day) - 40 };
    c.strategy.rulerToSafety('chu', cap);
    const tr = c.placement.travels['vh_liu_hao'];
    return { here: here.name, cap: cap.name, to: tr ? c.cities.find(k => k.id === tr.to)?.name : null, danger: c.strategy.cityDanger('chu', here).level };
  });
  check('1 君主が首都でない都市にいて、そこも首都も安全なら、首都へ戻り始める(危険が去ったあとの帰還)', r1.to === r1.cap, r1);

  // ---------- 2. 停滞の診断:10年領土が増えていなければ、理由を記録し、国家戦略を見直す ----------
  const r2 = await p.evaluate(() => { const c = window.__goko.campaign, D = window.__gokoData;
    const n = c.cities.filter(k => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === 'chu').length;
    c.strategy.lastGrowth.chu = { day: Math.floor(c.day) - 4000, cities: n + 50 };
    window.__run(400);
    const log = c.strategy.stallLog.chu ?? [];
    const sv = JSON.parse(JSON.stringify(window.__goko.buildSave())); window.__goko.applySave(sv);
    return { n: log.length, reasons: log[0]?.reasons ?? [], rivals: (log[0]?.rivals ?? []).length, kept: (c.strategy.stallLog.chu ?? []).length };
  });
  check('2 停滞の診断:10年領土が増えていなければ、1年に1度、理由と相手ごとの事情を記録する(セーブに残る)', r2.n >= 1 && r2.reasons.length >= 1 && r2.kept === r2.n, r2);
  await p.context().close();

  // ---------- 3. 皇帝の型:9種類。前の版のセーブの型の名前(明君型=万能・仁君型=民生)は読み込みで置き換える ----------
  p = await open('s=s304v&observe=1&seed=t50b');
  const r3 = await p.evaluate(() => { const g = window.__goko, c = g.campaign;
    window.__fallJin(); window.__run(70);
    const sv = JSON.parse(JSON.stringify(g.buildSave()));
    delete sv.campaign.court.typeSchema; sv.campaign.court.emperorTypes = { ...sv.campaign.court.emperorTypes, test_old_a: "明君型", test_old_b: "仁君型" };
    g.applySave(sv);
    return { a: c.court.emperorTypes.test_old_a, b: c.court.emperorTypes.test_old_b, hao: c.court.emperorTypes.vh_liu_hao, hong: c.court.emperorTypes.vh_liu_hong ?? null, legitN: window.__gokoVirtual.factionTraitEffects('chu', Math.floor(c.day)).filter(e => /漢の皇帝/.test(e.label ?? '')).length };
  });
  check('3 前の版のセーブの「明君型」は「万能型」に、「仁君型」は「明君型」に置き換わる。劉皓は覇王型のまま。漢の正統は国に1つだけ', r3.a === '万能型' && r3.b === '明君型' && r3.hao === '覇王型' && r3.legitN === 1, r3);

  // ---------- 4. 新しい固有特性は実際の計算に効く。漢の正統は人物の画面に出る ----------
  const r4 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, V = window.__gokoVirtual, D = window.__gokoData;
    const T = V.TRAITS; const names = ['雄才大略', '文治天下', '万邦来朝', '知人善任', '与民休息', '開疆拓土', '盛世之主', '皇統守護', '武威四海', '神機妙算', '富国強兵', '経世済民'];
    const missing = names.filter(n => !T[n]); const labelOnly = names.filter(n => T[n] && Object.keys(T[n]).filter(k => !['scope', 'label', 'ai'].includes(k)).length === 0);
    // 皇統守護:継承の争いの起こりやすさが半分(国の効果の dynasty)
    const ru = c.rulerOf('chu'); const before = V.factionMult(V.factionTraitEffects('chu', Math.floor(c.day)), 'dynasty', 0.3, 1);
    ru.traits.push('皇統守護'); V.clearTraitCache(); const after = V.factionMult(V.factionTraitEffects('chu', Math.floor(c.day)), 'dynasty', 0.3, 1); ru.traits.pop(); V.clearTraitCache();
    g.changeSettings({ playerFactionId: 'chu' });
    document.querySelector('#persons-open')?.click();
    const btn = [...document.querySelectorAll('#persons button, #persons .person-row')].find(x => /劉皓/.test(x.textContent)); btn?.click();
    const traits = document.querySelector('.person-traits')?.textContent ?? '';
    return { missing, labelOnly, before, after, traits: traits.slice(0, 120) };
  });
  check('4 指示書の固有特性12(既存の3つを含む)がそろい、どれも効果を持つ。皇統守護で継承の争いが半分。漢の正統は人物の画面の特性に出る', !r4.missing.length && !r4.labelOnly.length && r4.before === 1 && r4.after === 0.5 && /漢の正統/.test(r4.traits), r4);

  // Version 72 で仕様を変更:初代の劉皓の廟号を「太祖」から「聖祖」に改めた(利用者の指示。「太祖」は前漢の高祖 劉邦の廟号と重なるため)。
  // 前の仕様:漢太祖宣武皇帝(廟号 太祖)/新しい仕様:漢聖祖宣武皇帝(廟号 聖祖)。諡号「宣武皇帝」・元号「建武」・そのほかの確かめる中身は同じ
  // ---------- 5. 治世の評価:8分野・評価の区分・廟号諡号・元号・伝記(劉皓は聖祖・宣武皇帝・建武) ----------
  // 【変更の理由】Version 70 の指示書で、評価の区分が「聖君・雄主・名君・賢君・中興の君・守成の君・凡君・暗君・暴君・亡国の君」の10区分に変わったため。
  // 【旧仕様】Version 69 の9段階(千古一帝・一代雄主・聖君・名君・賢君・守成の君・凡君・暗君・昏君。点だけで決める)のどれか。
  // 【新仕様】Version 70 の10区分のどれか(点に加えて、国の滅亡・反乱と民心・失地の回復・武功で決める)。8分野・廟号・諡号・元号・伝記・途中の評価の確かめは同じ(基準はゆるめていない)
  const r5 = await p.evaluate(() => { const c = window.__goko.campaign, ct = c.court;
    window.__run(360 * 3); ct.kill('vh_liu_hao', 'illness', 'テスト'); window.__run(70);
    const r = ct.emperors[0]; const G = ['聖君', '雄主', '名君', '賢君', '中興の君', '守成の君', '凡君', '暗君', '暴君', '亡国の君'];
    const open = ct.emperors.find(x => x.endYear === null); const interim = open ? ct.reignInterim(open) : null;
    return { temple: r.templeName, post: r.posthumous, era: r.era, keys: Object.keys(r.areas8 ?? {}), grade: r.grade, gradeOk: G.includes(r.grade), score: r.score, bio: (r.bio ?? '').slice(0, 80), policy: r.policy, interim: interim && Object.keys(interim.areas).length };
  });
  check('5 劉皓の治世は8分野で評価され、総合点と治世の中身から10区分の評価になる(Version 70)。廟号聖祖・諡号宣武皇帝・元号建武。伝記(本紀)が記録から作られる。在位中の皇帝には途中の評価がある', r5.temple === '聖祖' && r5.post === '宣武皇帝' && r5.era === '建武' && r5.keys.length === 8 && r5.gradeOk && /諱は/.test(r5.bio) && !!r5.policy && r5.interim === 8, r5);

  // ---------- 6. 盛世:効果は特性と同じ上限の中。条件を満たさない月が12続けば終わり、記録が残る ----------
  const r6 = await p.evaluate(() => { const c = window.__goko.campaign, ct = c.court, V = window.__gokoVirtual;
    const f = 'chu'; const rec = ct.openReign(f);
    const inc0 = V.incomeMult(V.factionTraitEffects(f, Math.floor(c.day))).gold;
    ct.goldenAges.push({ factionId: f, name: 'テストの治', emperor: rec?.name ?? '', startYear: ct.year(), startDate: c.dateText(), endYear: null, endDate: null, works: [] }); V.clearTraitCache();
    const list = V.factionTraitEffects(f, Math.floor(c.day)); const inc1 = V.incomeMult(list).gold; const has = list.some(e => e.label === '盛世');
    const st = (ct.ageState[f] ??= { good: 0, bad: 0 }); st.bad = 12; ct.goldenAgeCheck(f, Math.floor(c.day), list);
    const g = ct.goldenAges.find(x => x.name === 'テストの治');
    return { has, inc0, inc1, capped: inc1 <= 2, ended: g.endYear !== null, annal: (ct.annals[f] ?? []).some(e => /テストの治/.test(e.text)) };
  });
  check('6 盛世のあいだは収入などが上がるが、金の収入は上限(2倍)を超えない。条件を満たさない月が12続くと終わり、王朝年表に残る', r6.has && r6.capped && r6.ended && r6.annal, r6);

  // ---------- 7. 宮廷の画面:歴代皇帝・漢朝実録(絞り込み)・皇統譜(世代・家・40人ずつ)・盛世 ----------
  const r7 = await p.evaluate(() => { const g = window.__goko; g.changeSettings({ playerFactionId: 'chu' }); document.querySelector('#court-open').click();
    const tab = (t) => { [...document.querySelectorAll('#court .court-tab')].find(x => x.textContent === t)?.click(); };
    const heads = [...document.querySelectorAll('#court .court-emperors th')].map(x => x.textContent);
    tab('漢朝実録'); const filters = document.querySelectorAll('#court .court-filters select').length; const annals = document.querySelectorAll('#court .court-annals li').length;
    tab('皇統譜'); const royals = document.querySelectorAll('#court .court-royals tr').length; const royalHeads = [...document.querySelectorAll('#court .court-royals th')].map(x => x.textContent);
    tab('盛世'); const golden = document.querySelector('#court .court-dynasty')?.textContent ?? '';
    const world = [...document.querySelectorAll('#court .court-tab')].some(x => x.textContent === '天下の歴史');
    return { heads: heads.length, has: ['肖像', '代', '廟号・諡号', '元号', '即位の年齢', '型', '固有特性', '主な失政', '評価'].every(h => heads.includes(h)), filters, annals, royals, royalHeads, golden: /文化/.test(golden), world };
  });
  check('7 宮廷の画面に歴代皇帝(肖像・廟号・元号・即位の年齢・失政・評価など)・漢朝実録(皇帝・年代・事件の絞り込み)・皇統譜(世代・家・父母・継承順位・所在)・盛世・天下の歴史がある', r7.has && r7.filters === 3 && r7.annals >= 3 && r7.royals >= 3 && ['世代', '家', '父・母', '継承順位', '所在', '生死'].every(h => r7.royalHeads.includes(h)) && r7.golden && r7.world, r7);
  await p.context().close();

  // ---------- 8. 肖像:楚王の時代は冕冠の絵を使わない。宮廷は宮廷の姿、軍団は戦場の姿 ----------
  p = await open('s=s304v&observe=1&seed=t50c');
  const r8 = await p.evaluate(() => { const P = window.__gokoPortrait; const D = window.__gokoData; const hao = D.persons.find(x => x.id === 'vh_liu_hao');
    const ages = ['youth', 'prime', 'old'];
    // 肖像は公開版では埋め込みの絵(data:)になるため、ファイル名ではなく、皇帝の差分の絵そのものと比べる
    const emperorImgs = new Set(['prime', 'old'].map(a => P.portraitVariantOf('vh_liu_hao', a, 'emperor')));
    const king = ages.map(a => P.portraitVariantOf('vh_liu_hao', a, 'king'));
    const court = P.portraitFor(hao, 'court').src; const battle = P.portraitFor(hao, 'battle').src;
    return { kingEmperor: king.some(u => emperorImgs.has(u)), courtIsEmperor: emperorImgs.has(court), courtIsKing: court === P.portraitVariantOf('vh_liu_hao', 'youth', 'king'), battleOk: battle === P.portraitVariantOf('vh_liu_hao', 'youth', 'battle'), list: P.portraitVariantList('vh_liu_hao') };
  });
  check('8 劉皓の楚王の時代(王の姿)には、どの年代でも皇帝の冕冠の絵を使わない(無い差分は同じ人物の戦場の絵か基本の絵)。宮廷の画面は宮廷の姿、軍団の画面は戦場の姿', !r8.kingEmperor && !r8.courtIsEmperor && r8.courtIsKing && r8.battleOk, r8);

  // ---------- 9. 皇帝生活の王朝の知らせ ----------
  const r9 = await p.evaluate(() => { const c = window.__goko.campaign, ct = c.court, P = c.palace;
    window.__fallJin(); window.__run(70);
    P.factionId = 'chu'; P.annalDay = -1; ct.chronicle('chu', '皇族の誕生', 'テストの皇子が生まれる', 2); ct.chronicle('chu', '人材', 'テストの名将が世に出る', 1); ct.chronicle('chu', '盛世', 'テストの盛世', 3);
    P.collectReports();
    const t = P.reports.map(r => r.text);
    return { birth: t.some(x => /【皇族の誕生】/.test(x)), talent: t.some(x => /【名臣・名将の登場】/.test(x)), golden: t.some(x => /【盛世】/.test(x)), n: t.length };
  });
  check('9 皇帝生活のあいだにも、皇族の誕生・名臣名将の登場・盛世の到来などの王朝の知らせが届く', r9.birth && r9.talent && r9.golden, r9);
  await p.context().close();

  // ---------- 10. 史実の事件:データの事件(56件)・種類・出典・判定の区分 ----------
  p = await open('s=s304v&observe=1&seed=t50d');
  const r10 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history;
    const data = h.defs.filter(d => d.scenarios?.includes('s304v') && !d.virtual && d.sources.length);
    const kinds = new Set(h.defs.filter(d => !d.virtual).map(d => h.deviation(d).kind));
    const late = h.defs.filter(d => !d.virtual && d.year >= 420).length;
    return { total: h.defs.filter(d => !d.virtual).length, data: data.length, late, kinds: [...kinds], allSrc: h.defs.filter(d => !d.virtual).every(d => d.sources.length > 0) };
  });
  check('10 史実の事件は304〜589年(420年以降の事件を含む)。どの事件も出典を持ち、判定は6つの区分のどれか', r10.total >= 120 && r10.late >= 25 && r10.allSrc && r10.kinds.every(k => ['scheduled', 'historic', 'deferred', 'altered', 'cancelled', 'changed'].includes(k)), r10);

  // ---------- 11. 試験B・C:楚・漢が石勒・劉曜を従え、王猛・劉裕を登用していれば、その史実の事件は消滅する(強制的に移籍・独立させない) ----------
  const r11 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history, D = window.__gokoData;
    // 304年にまだいない人物(石勒・王猛)は、楚に仕えた人物として加える(史実の登場の代わり。試験のため)
    const add = (id, name) => { if (!D.persons.some(p => p.id === id)) D.persons.push({ id, name, reading: '', gender: 'male', born: 274, died: null, factionId: 'chu', role: 'general', traits: [], bio: '', title: '', leadership: 80, war: 80, intelligence: 80, politics: 80, charisma: 80, people: '漢' }); };
    add('shi_le', '石勒'); add('wang_meng', '王猛');
    const move = (id) => { const x = D.persons.find(p => p.id === id); if (x) { c.spoils.setFaction(id, 'chu'); if (x.role === 'ruler') x.role = 'general'; } return !!x; };
    const moved = ['shi_le', 'liu_yao', 'wang_meng'].map(move);
    const blocks = Object.fromEntries(['houzhao319', 'shile330', 'liuyao319', 'wangmeng358', 'fujian357'].map(id => [id, h.def(id) ? h.hanBlock(h.def(id)) : 'なし']));
    // 史実の合流(JOINS):楚・漢の国へは送らない
    const hanJoin = h.hanFaction('chu');
    return { moved, blocks, hanJoin, still: ['shi_le', 'liu_yao', 'wang_meng'].map(id => D.persons.find(p => p.id === id)?.factionId) };
  });
  check('11 石勒・劉曜・王猛が楚に仕えていれば、後趙の建国・石勒の即位・劉曜の国号変更・王猛の改革は「楚・漢による歴史改変」で消滅し、人物は楚に残る', r11.blocks.houzhao319 && r11.blocks.shile330 && r11.blocks.liuyao319 && r11.blocks.wangmeng358 && r11.still.every(f => f === 'chu'), r11);

  // ---------- 12. 楚・漢の領土と人物を守る:史実の事件の結果で、楚・漢の都市・人物は動かさない ----------
  const r12 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history, D = window.__gokoData;
    const g = h.hanAssets(); const city = Object.keys(g.cities)[0]; const pid = Object.keys(g.people).find(id => D.persons.find(p => p.id === id)?.role !== 'ruler');
    c.transferCity(city, 'jin'); c.spoils.setFaction(pid, 'jin');
    const kept = h.restoreHanAssets(g);
    return { kept, city: D.scenario.cityOwners[city], person: D.persons.find(p => p.id === pid)?.factionId };
  });
  check('12 史実の事件の結果で楚・漢の都市や人物が動いても、もとに戻す(楚・漢を史実のために負けさせない)', r12.city === 'chu' && r12.person === 'chu' && /都市/.test(r12.kept), r12);
  await p.context().close();

  // ---------- 13. 試験D:天下統一のあと、滅んだ国は史実の事件で生き返らない ----------
  p = await open('s=s304v&observe=1&seed=t50e');
  const r13 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history, D = window.__gokoData;
    // 中国本土の都市をすべて楚に移し、中国本土の国を滅ぼす(早い天下統一)
    const core = c.cities.filter(k => k.kind !== 'pass' && k.lon >= 100 && !['wandu', 'pyongyang', 'hanseong', 'geumseong', 'tuyuhunting'].includes(k.id));
    for (const k of core) if (D.scenario.cityOwners[k.id] !== 'chu') c.transferCity(k.id, 'chu');
    const gone = D.scenario.factions.filter(f => f.id !== 'chu' && !f.passive && !c.cities.some(k => D.scenario.cityOwners[k.id] === f.id)).map(f => f.id);
    for (const id of gone) { const r = c.rulerOf(id); if (r) c.fallFaction(id, r, 'chu'); }
    const fallen0 = D.scenario.factions.filter(f => c.isFallen(f.id)).map(f => f.id);
    window.__run(360 * 16);
    const revived = fallen0.filter(id => c.cities.some(k => D.scenario.cityOwners[k.id] === id));
    const ev = ['changan316', 'houzhao319', 'dongjin318'].map(id => ({ id, kind: h.deviation(h.def(id)).kind }));
    return { fallen: fallen0.length, revived, ev, periphery: ['goguryeo', 'baekje', 'silla'].filter(id => c.cities.some(k => D.scenario.cityOwners[k.id] === id)) };
  });
  check('13 天下統一のあと16年進めても、滅んだ中国本土の国は史実の事件で生き返らない。西晋の滅亡・後趙の建国・東晋の成立は史実どおりには起こらない(消滅・延期など)', r13.fallen >= 3 && !r13.revived.length && r13.ev.every(e => e.kind !== 'historic' && e.kind !== 'scheduled'), r13);
  await p.context().close();

  // ---------- 14. 完全仮想のモード・前の版のセーブ ----------
  p = await open('s=s304v&observe=1&seed=t50f');
  const r14 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, h = c.history;
    // 前の版のセーブ:新しい事件の記録が無ければ、時期を過ぎたものは消滅にする(あとから大量に起こさない)
    window.__run(360 * 8);
    const sv = JSON.parse(JSON.stringify(g.buildSave()));
    for (const id of ['lixiong306', 'liuyuan308', 'bawang306']) delete sv.campaign.history.records[id];
    g.applySave(sv);
    const old = ['lixiong306', 'liuyuan308', 'bawang306'].map(id => h.records[id].status);
    // 完全仮想:史実の事件(仮想シナリオの事件を除く)は起こさない
    g.changeSettings({ historyMode: 'virtual' });
    const pendBefore = h.defs.filter(d => !d.virtual && h.records[d.id].status === 'pending' && d.year <= 320).length;
    window.__run(360 * 10);
    const after = h.defs.filter(d => !d.virtual && d.year >= 313 && d.year <= 320).map(d => h.records[d.id].status);
    return { old, pendBefore, after, mode: c.historyMode };
  });
  check('14 前の版のセーブでは、時期を過ぎた新しい事件は「消滅」(途中から大量に起こらない)。完全仮想のモードでは、史実の事件は起こらず消滅になる', r14.old.every(s => s === 'cancelled') && r14.after.every(s => s !== 'occurred') && r14.mode === 'virtual', r14);
  await p.context().close();

  // ---------- 15. 史実のシナリオには影響しない ----------
  p = await open('s=s304');
  const r15 = await p.evaluate(() => { const c = window.__goko.campaign, h = c.history; return { data: h.defs.filter(d => ['lixiong306', 'sui589', 'nanqi479'].includes(d.id)).length, culture: Object.keys(c.court.culture).length, golden: c.court.goldenAges.length }; });
  check('15 史実のシナリオでは、Version 69 のデータの事件・文化・盛世は起こらない', r15.data === 0 && r15.culture === 0 && r15.golden === 0, r15);
  await p.context().close();

  console.log('errors:', errs.slice(0, 3));
  await b.close();
  if (problems.length || errs.length) { console.log('失敗:', problems.join(' / ')); process.exit(1); }
})();
