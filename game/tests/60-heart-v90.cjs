// 時間の上限:900秒
// Version 90(恋愛没入型システム 計画の第1段):12の感情・6種類の記憶・Claude への文脈と返事の確かめ・数値を見せる設定・セーブ。
// 1 12の感情がそろう(恋愛感情・信頼・親密度・尊敬・安心感・幸福度・嫉妬・寂しさ・不安・不満・怒り・正体への疑い)
// 2 性格で感じ方が変わる(同じ心ない言葉で、気位の高い人は怒りが大きく、穏やかな人は小さい)
// 3 会わない日が続くと寂しさが増え、再会すると喜び、寂しさが減る
// 4 約束:「また会いに来る」を覚え、会いに来ると果たされて信頼が上がる。期限(30日)を過ぎると破られ、信頼が下がる
// 5 「桃の花が好き」を覚え、翌年の春の会話で、自分から思い出して触れる
// 6 記憶は女性ごとに分かれる(ほかの女性は、その話を知らない)
// 7 セーブとロードで、心と記憶が残る
// 8 街の女性が宮に入っても、同じ心と記憶のまま(鍵は街の ID)
// 9 情報の制限:正体を知らない女性に渡す文脈には、皇帝の名が出ない(偽名に置きかわる)
// 10 Claude の返事の確かめ:許すのは言葉・表情・覚えること。ほかの項目は捨て、知らない表情は使わない。壊れた返事は台本の返事へ
// 11 Claude が使えないときは、台本の返事(ゲームは止まらない)
// 12 設定「数値も見る」:切ると数値は言葉になり、入れると12の数値が画面に出る
// 13 好意が高くても、信頼が低い・怒っているときは、告白を受けない(本人の気持ち)
// 14 前の版のセーブ(心と記憶が無い)も読める
// 15 絵の受け口:街の女性8人(T1〜T8)が配役にあり、宮に入っても自分の顔(T1)のまま(ほかの人に配られない)。街の背景の絵が届けば、街の画面の背景になる
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1500)); if (!ok) problems.push(label); };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  await p.evaluate(async () => { const g = window.__goko; g.campaign.speed = 0; g.changeSettings({ playerFactionId: 'chu' }); g.enterPalace(); await new Promise(r => setTimeout(r, 800)); window.__gokoRomance.setChatSampleForTest(null); });

  // 共通:街の女性と出会った形にする
  const setup = `const g = window.__goko, c = g.campaign, P = c.palace, T = P.town, R = P.romance; const meet = (id) => { const st = T.st(id); st.met = true; R.heart.meet(R.mind(id), R.link(id)); return st; };`;

  // ---------- 1・2 ----------
  const r1 = await p.evaluate(`(() => { ${setup}
    meet('T1'); const v = R.values('T1'); const keys = Object.keys(v);
    const L = { get: () => undefined, set: () => false, close: () => true, knows: () => true };
    const a = R.heart.mind('X_proud', '甲', 'proud'), b = R.heart.mind('X_gentle', '乙', 'gentle');
    R.heart.feel(a, L, 'harsh'); R.heart.feel(b, L, 'harsh');
    const out = { n: keys.length, keys, labels: window.__gokoRomance.FEELS.length, proud: R.heart.get(a, L, 'anger'), gentle: R.heart.get(b, L, 'anger') };
    delete R.heart.s.minds.X_proud; delete R.heart.s.minds.X_gentle; return out; })()`);
  check('1 12の感情がそろう', r1.n === 12 && r1.labels === 12 && ['love', 'trust', 'intimacy', 'respect', 'security', 'happiness', 'jealousy', 'loneliness', 'anxiety', 'discontent', 'anger', 'suspicion'].every(k => r1.keys.includes(k)), r1);
  check('2 性格で感じ方が変わる(心ない言葉の怒り:気位の高い人 16.8、穏やかな人 7.2)', Math.abs(r1.proud - 16.8) < 0.01 && Math.abs(r1.gentle - 7.2) < 0.01, r1);

  // ---------- 3・4 ----------
  const r3 = await p.evaluate(`(() => { ${setup}
    const st = meet('T2'); st.lover = true; st.aff = 70;
    const m = R.mind('T2'), L = R.link('T2'); const lone0 = R.heart.get(m, L, 'loneliness');
    for (let i = 0; i < 25; i++) { c.day += 1; R.daily(); }
    const lone25 = R.heart.get(m, L, 'loneliness');
    const t = R.talk('T2', 'こんにちは'); const lone1 = R.heart.get(m, L, 'loneliness');
    // 約束(果たす)
    const t2 = R.talk('T2', 'また必ず会いに来る'); const tr0 = st.trust;
    for (let i = 0; i < 5; i++) { c.day += 1; R.daily(); }
    const t3 = R.talk('T2', '来たよ'); const tr1 = st.trust; const kept = m.mem.find(x => x.promise)?.promise.status;
    // 約束(破る):別の女性
    const s4 = meet('T3'); s4.lover = true; s4.aff = 70; s4.trust = 50;
    R.talk('T3', '明日また会いに来る'); const m4 = R.mind('T3');
    for (let i = 0; i < 32; i++) { c.day += 1; R.daily(); }
    return { lone0, lone25, reunion: t.reunion, lone1, got: t2.got, kept, tr0, tr1, keptList: t3.kept.length, broken: m4.mem.find(x => x.promise)?.promise.status, tr4: s4.trust }; })()`);
  check('3 会わない日が続くと寂しさが増え(25日)、再会すると減る', r3.lone25 > r3.lone0 + 10 && r3.reunion >= 25 && r3.lone1 < r3.lone25 - 20, r3);
  check('4 約束:覚え、会いに来ると果たされて信頼が上がる。30日を過ぎると破られ、信頼が下がる(50→38)',
    r3.got.includes('約束') && r3.kept === 'kept' && r3.keptList === 1 && r3.tr1 > r3.tr0 && r3.broken === 'broken' && r3.tr4 < 50, r3);

  // ---------- 5・6 ----------
  const r5 = await p.evaluate(`(() => { ${setup}
    const season = () => c.calendar().season;
    for (let i = 0; i < 400 && season() !== '春'; i++) c.day += 1;
    meet('T4'); const said = R.talk('T4', '俺は桃の花が好きだ');
    const k = R.mind('T4').mem.find(x => x.kind === 'knowledge');
    const soon = R.talk('T4', 'いい日和だ');
    // 翌年の春まで
    let i = 0; for (; i < 800 && !(season() === '春' && c.day - k.day >= 300); i++) c.day += 1;
    const later = R.talk('T4', 'いい日和だ');
    const ctx = R.context('T4', '花');
    meet('T5'); const other = R.mind('T5').mem.some(x => /桃/.test(x.text)); const ctx5 = R.context('T5', '桃の花');
    return { got: said.got, k: k && { text: k.text, season: k.season }, soon: soon.recall ?? null, later: later.recall ?? null, ctxHasPeach: ctx.memories.some(x => /桃/.test(x)), other, ctx5: ctx5.memories.some(x => /桃/.test(x)) }; })()`);
  check('5 「桃の花が好き」を春に覚え、すぐには思い出さず、翌年の春に自分から触れる', r5.got.includes('桃の花が好き') && r5.k?.season === 0 && r5.soon === null && /桃の花/.test(r5.later ?? '') && /年前の春/.test(r5.later ?? '') && r5.ctxHasPeach, r5);
  check('6 記憶は女性ごとに分かれる(ほかの女性は桃の話を知らない)', !r5.other && !r5.ctx5, r5);

  // ---------- 7 ----------
  const r7 = await p.evaluate(async () => { const g = window.__goko; const w = ms => new Promise(r => setTimeout(r, ms));
    const before = JSON.stringify(g.campaign.palace.romance.serialize());
    const sv = JSON.parse(JSON.stringify(g.buildSave())); g.campaign.palace.romance.restore(undefined);
    g.applySave(sv); await w(600); const after = JSON.stringify(g.campaign.palace.romance.serialize());
    return { same: before === after, n: Object.keys(JSON.parse(after).minds).length, len: after.length }; });
  check('7 セーブとロードで、心と記憶がそのまま残る', r7.same && r7.n >= 5, r7);

  // ---------- 8・9 ----------
  const r8 = await p.evaluate(`(() => { ${setup}
    const ruler = P.ruler().name;
    // 9:正体を知らない女性(T6)
    const s6 = meet('T6'); s6.known = false; R.heart.remember(R.mind('T6'), 'long', ruler + 'の噂を市で聞いた', { tags: ['噂'] });
    const ctx6 = R.context('T6', '噂'); const leak = JSON.stringify(ctx6).includes(ruler); const alias = JSON.stringify(ctx6).includes(T.s.alias);
    // 8:T1 が宮に入る
    const s1 = T.st('T1'); s1.lover = true; s1.known = true; s1.aff = 80; s1.trust = 60;
    const nMem = R.mind('T1').mem.length; const g1 = window.__gokoTown.TOWN_GIRLS.find(x => x.id === 'T1');
    const n = T.enterPalace(g1); if (typeof n === 'string') return { err: n };
    const m = R.mind(R.keyOf(n)); const ctxP = R.context(R.keyOf(n), 'こんにちは');
    return { leak, alias, key: R.keyOf(n), same: m === R.heart.s.minds.T1, kept: m.mem.length >= nMem, palace: m.firsts.palace !== undefined, meetFirst: m.firsts.meet !== undefined, npcId: n.id, ctxOk: !!ctxP && ctxP.memories.length > 0 }; })()`);
  check('8 街の女性が宮に入っても、同じ心と記憶(鍵 T1。出会いの記憶が残り、「宮に入った」が加わる)', r8.key === 'T1' && r8.same && r8.kept && r8.palace && r8.meetFirst && r8.ctxOk, r8);
  check('9 正体を知らない女性に渡す文脈には、皇帝の名が出ず、偽名になる', r8.leak === false && r8.alias === true, r8);

  // ---------- 10・11 ----------
  const r10 = await p.evaluate(async () => { const X = window.__gokoRomance;
    const ok = X.validateAi({ reply: 'まあ、うれしい。', expr: 'joy', remember: '桃が好き', love: 100, enterPalace: true, money: 9999 });
    const bad = X.validateAi({ reply: 'はい', expr: 'naked' }); const none = X.validateAi({ text: 'x' }); const str = X.validateAi('前置き {"reply":"ええ","expr":"smile"} 後ろ'); const broken = X.validateAi('{reply: ');
    const P = { name: '阿蓮', ruler: '楊玄', sire: '楊玄さま', temper: 'gentle', bio: '', title: '' };
    const mind = { feel: '恋愛感情は少しある', memories: [], recent: [] };
    X.setChatSampleForTest(null); const fb = await X.chatReply(P, [], 'こんにちは', '台本の返事', undefined, mind);
    const fake = Object.assign(async () => ({ text: '' }), { json: async () => ({ reply: 'こんにちは、楊玄さま。', expr: 'smile', trust: 100 }) });
    X.setChatSampleForTest(fake); const ai = await X.chatReply(P, [], 'こんにちは', '台本の返事', undefined, mind);
    const junk = Object.assign(async () => ({ text: '' }), { json: async () => ({ answer: 1 }) });
    X.setChatSampleForTest(junk); const jb = await X.chatReply(P, [], 'こんにちは', '台本の返事', undefined, mind);
    const thrower = Object.assign(async () => { throw { code: 'rate_limited' }; }, { json: async () => { throw { code: 'rate_limited' }; } });
    X.setChatSampleForTest(thrower); const th = await X.chatReply(P, [], 'こんにちは', '台本の返事', undefined, mind);
    X.setChatSampleForTest(null);
    return { okKeys: Object.keys(ok).filter(k => ok[k] !== undefined).sort(), ok, bad, none, str, broken, fb, ai, jb, th }; });
  check('10 返事の確かめ:言葉・表情・覚えることだけを通す(恋心・入宮・金は捨てる)。知らない表情は使わない。壊れた返事は使わない',
    r10.okKeys.join() === 'expr,remember,reply' && r10.ok.expr === 'joy' && r10.bad?.reply === 'はい' && r10.bad.expr === undefined && r10.none === null && r10.str?.expr === 'smile' && r10.broken === null
    && r10.ai.byClaude && r10.ai.expr === 'smile' && r10.ai.trust === undefined && !r10.jb.byClaude && r10.jb.text === '台本の返事', r10);
  check('11 Claude が使えない・断られた・回数の制限のときは、台本の返事(止まらない)', !r10.fb.byClaude && r10.fb.text === '台本の返事' && !r10.th.byClaude && r10.th.text === '台本の返事', r10);

  // ---------- 12 ----------
  const r12 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, X = window.__gokoRomance, hud = g.palace.hud;
    const n = P.npcs.find(x => x.town === 'T1');
    g.changeSettings({ romanceNumbers: false }); const off = { view: X.romanceView.numbers, soft: X.softEffect('阿蓮の好意+4・信頼-12・金-30', false), set: g.settings().romanceNumbers };
    hud.openNpc(n.id); await w(80); off.feels = !!document.querySelector('.ph-panel .ph-feels'); off.looks = document.querySelector('.ph-panel .ph-looks')?.textContent ?? '';
    g.changeSettings({ romanceNumbers: true }); hud.openNpc(n.id); await w(80);
    const on = { view: X.romanceView.numbers, soft: X.softEffect('阿蓮の好意+4', true), set: g.settings().romanceNumbers, feels: document.querySelector('.ph-panel .ph-feels')?.textContent ?? '' };
    g.changeSettings({ romanceNumbers: false }); return { off, on }; });
  check('12 設定「数値も見る」:切ると数値は言葉に(金はそのまま)、態度の言葉が出る。入れると12の数値が出る',
    !r12.off.view && r12.off.soft === '阿蓮の好意が少し上がった・信頼が大きく下がった・金-30' && !r12.off.feels && r12.off.looks.length > 0
    && r12.on.view && r12.on.set && r12.on.soft === '阿蓮の好意+4' && (r12.on.feels.match(/・/g) ?? []).length === 11, r12);

  // ---------- 13 ----------
  const r13 = await p.evaluate(`(() => { ${setup}
    const st = meet('T7'); st.aff = 95; st.ep = 3; st.trust = 20; st.tries = 0; delete st.coolUntil;
    const out = [];
    for (let i = 0; i < 6; i++) { delete st.coolUntil; const r = T.confess('T7'); out.push(typeof r === 'string' ? r : r.ok); }
    // 信頼は戻したが、怒っている
    st.trust = 80; R.mind('T7').extra.anger = 70; const angry = [];
    for (let i = 0; i < 6; i++) { delete st.coolUntil; const r = T.confess('T7'); angry.push(typeof r === 'string' ? r : r.ok); }
    const mem = R.mind('T7').mem.filter(x => /想いを告げられた/.test(x.text)).length;
    return { out, angry, lover: st.lover, mem }; })()`);
  check('13 好意95でも、信頼20・怒り70のときは告白を受けない(6回とも)。その出来事は覚えている', r13.out.every(x => x === false) && r13.angry.every(x => x === false) && !r13.lover && r13.mem >= 12, r13);

  // ---------- 14 ----------
  const r14 = await p.evaluate(async () => { const g = window.__goko; const w = ms => new Promise(r => setTimeout(r, ms));
    const sv = JSON.parse(JSON.stringify(g.buildSave()));
    const find = (o) => { if (!o || typeof o !== 'object') return null; if (Array.isArray(o.npcs) && 'town' in o) return o; for (const k of Object.keys(o)) { const r = find(o[k]); if (r) return r; } return null; };
    const ps = find(sv); if (!ps) return { err: 'palace save not found' }; const had = 'romance' in ps; delete ps.romance;
    g.applySave(sv); await w(600); const R = g.campaign.palace.romance;
    const n = Object.keys(R.heart.s.minds).length; const t = R.talk('T2', 'こんにちは');
    return { had, n, talked: !!t, v: R.values('T2') && Object.keys(R.values('T2')).length }; });
  check('14 前の版のセーブ(心と記憶が無い)も読め、空の心から始まり、会話できる', r14.had && r14.n === 0 && r14.talked && r14.v === 12, r14);

  // ---------- 15 ----------
  const r15 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, A = window.__gokoPalace2D, hud = g.palace.hud;
    const ids = A.CAST.filter(c => c.kind === 'town').map(c => c.id);
    const n = P.npcs.find(x => x.town === 'T1'); const keep = n?.portrait;
    const others = P.npcs.filter(x => !x.town && /^T\d$/.test(x.portrait ?? '')).map(x => x.name);
    A.registerForTest('bg', 'townMarket', 'day'); P.slot = 1; P.town.s.spot = 'market'; hud.town.open(); await w(80);
    const bg = document.querySelector('.tw')?.style.background ?? ''; hud.town.close?.();
    return { ids, keep, others, bg: bg.slice(0, 160) }; });
  check('15 街の女性8人が配役にあり、宮に入っても自分の顔(T1)。ほかの人に配られない。街の背景の絵が届けば、街の画面に使う',
    r15.ids.join() === 'T1,T2,T3,T4,T5,T6,T7,T8' && r15.keep === 'T1' && r15.others.length === 0 && /townMarket_day/.test(r15.bg), r15);

  check('ページのエラーが無い', errs.length === 0, errs);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
  console.log(problems.length ? `NG ${problems.length}件` : 'すべてOK');
  process.exit(problems.length ? 1 : 0);
})();
