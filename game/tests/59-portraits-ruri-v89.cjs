// 時間の上限:600秒
// Version 89:孫若(H4)と秦瑠璃(H5)の肖像を取りこむ。秦瑠璃は、出会ったときから劉皓にぞっこん。
// 1 孫若の表情8種+夜着3種、秦瑠璃の表情8種+夜着の「照れ」1種が、目録に載る(秦瑠璃の夜着の2枚は、表現の決まりにより取りこまない)
// 2 画面が孫若・秦瑠璃の表情の絵を引ける。秦瑠璃の夜着の「ふつう」「微笑み」は、取りこんだ夜着の「照れ」へ(仮の絵にはならない)
// 3 秦瑠璃は1度目の「迎えたい」で受ける。入ったときの気持ちは、恋心78・信頼50・親しさ45・機嫌85、望みは「陛下に想われ、妃として仕えたい」
// 4 ほかの妃(孫若)の入ったときの値は、これまでどおり(恋心16・信頼28・親しさ22。機嫌は日ごとに動くので見ない)
// 5 前の版の記録で、もう後宮にいる秦瑠璃は、ロードのとき低い値だけを引き上げる(高い値は下げない)。2度目のロードでは何もしない
// 6 寝所に召すと、ぞっこんの秦瑠璃は受ける(恋心と信頼が高いため。嫉妬が無く機嫌が良いとき)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1500)); if (!ok) problems.push(label); };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });

  // ---------- 1. 目録 ----------
  const mf = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/palace2d/manifest.json'), 'utf8'));
  const h4 = Object.keys(mf.portraits.H4 ?? {}).sort(), h5 = Object.keys(mf.portraits.H5 ?? {}).sort();
  const eight = ['angry', 'joy', 'normal', 'puzzled', 'sad', 'shy', 'smile', 'surprised'];
  check('1 目録:孫若は8表情+夜着3種(11枚)、秦瑠璃は8表情+夜着の照れ(9枚)',
    h4.join() === [...eight, 'night_normal', 'night_shy', 'night_smile'].sort().join() && h5.join() === [...eight, 'night_shy'].sort().join(), { h4, h5 });

  // ---------- 2. 画面が絵を引ける ----------
  const r2 = await p.evaluate(() => { const A = window.__gokoPalace2D;
    return { h4: ['normal', 'joy', 'sad', 'shy'].map(e => A.portraitUrl('H4', e)?.url), h5: ['normal', 'angry', 'surprised'].map(e => A.portraitUrl('H5', e)?.url),
      n4: A.nightPortraitUrl ? A.nightPortraitUrl('H4', 'smile') : 'none', n5: A.nightPortraitUrl ? A.nightPortraitUrl('H5', 'smile') : 'none' }; });
  check('2 孫若・秦瑠璃の表情の絵を引ける(夜着の微笑み:孫若は自分の絵、秦瑠璃は取りこんだ夜着の照れへ)',
    r2.h4.every((u, i) => u && u.includes(`H4_${['normal', 'joy', 'sad', 'shy'][i]}`)) && r2.h5.every((u, i) => u && u.includes(`H5_${['normal', 'angry', 'surprised'][i]}`))
    && (r2.n4 === 'none' || /H4_night_smile/.test(r2.n4)) && (r2.n5 === 'none' || /H5_night_shy/.test(r2.n5)), r2);

  // ---------- 3・4. 後宮に入る ----------
  const r3 = await p.evaluate(() => { const g = window.__goko, c = g.campaign; c.speed = 0;
    // 劉皓の国(楚王のあいだも後宮に入れる。試験 56 の 1 と同じ設定)
    g.changeSettings({ palaceScope: 'han', playerFactionId: 'chu' }); const err = g.enterPalace(); const P = c.palace, H = P.harem; const out = { log: [], err, on: H.on() };
    for (let k = 0; k < 40; k++) {
      for (const sc of H.pending().filter(s => s.kind === 'meet')) { const r = H.meet(sc, 'ask'); out.log.push([sc.hero, typeof r === 'string' ? r : r.ok, H.s.heroes[sc.hero].tries]); }
      if (['H4', 'H5'].every(id => ['entered', 'gone'].includes(H.s.heroes[id].status))) break;
      g.palaceAdvance(4 * 10);
    }
    const v = (n) => n && [n.romance, n.trust, n.intimacy, n.mood, n.hope];
    out.h5 = v(H.npcOf('H5')); out.h5st = H.s.heroes.H5; out.h4 = v(H.npcOf('H4')); out.h4st = H.s.heroes.H4.status;
    out.h5first = out.log.filter(l => l[0] === 'H5'); return out; });
  check('3 秦瑠璃は1度目の「迎えたい」で受け、恋心78・信頼50・親しさ45・機嫌85・望みは favor で入る',
    r3.h5first.length === 1 && r3.h5first[0][1] === true && r3.h5st.tries === 1 && r3.h5?.join() === '78,50,45,85,favor', r3);
  // 機嫌は、入ったあと日ごとに動く(孫若は秦瑠璃より先に入り、日が進んでいる)ので、比べない。恋心・信頼・親しさ・望みで、これまでどおりかを見る
  check('4 孫若の入ったときの値は、これまでどおり(恋心16・信頼28・親しさ22・望み family)。断られて別の道を選んだときは見ない',
    r3.h4st !== 'entered' || [r3.h4[0], r3.h4[1], r3.h4[2], r3.h4[4]].join() === '16,28,22,family', { h4: r3.h4, st: r3.h4st });

  // ---------- 5. 前の版の記録 ----------
  const r5 = await p.evaluate(async () => { const g = window.__goko; const w = ms => new Promise(r => setTimeout(r, ms));
    const sv = JSON.parse(JSON.stringify(g.buildSave()));
    const pal = sv.campaign?.palace ?? sv.palace; const find = (o) => { if (!o || typeof o !== 'object') return null; if (Array.isArray(o.npcs) && o.harem) return o; for (const k of Object.keys(o)) { const r = find(o[k]); if (r) return r; } return null; };
    const ps = find(sv); if (!ps) return { err: 'palace save not found' };
    const n = ps.npcs.find(x => x.hero === 'H5'); n.romance = 30; n.trust = 90; n.intimacy = 20; n.hope = 'leave'; delete ps.harem.v89;
    g.applySave(sv); await w(600); const m = g.campaign.palace.harem.npcOf('H5'); const a = [m.romance, m.trust, m.intimacy, m.hope];
    m.romance = 40; const sv2 = JSON.parse(JSON.stringify(g.buildSave())); g.applySave(sv2); await w(600); const m2 = g.campaign.palace.harem.npcOf('H5');
    return { a, b: m2.romance, flag: g.campaign.palace.harem.s.v89 }; });
  check('5 前の版の記録:低い値だけ引き上げ(恋心30→78・親しさ20→45)、高い信頼90は下げず、望みは favor に。2度目のロードでは引き上げない(恋心40のまま)',
    r5.a?.join() === '78,90,45,favor' && r5.b === 40 && r5.flag === true, r5);

  // ---------- 6. 寝所に召す ----------
  const r6 = await p.evaluate(() => { const g = window.__goko, c = g.campaign, P = c.palace, H = P.harem; const n = H.npcOf('H5');
    n.romance = 78; n.trust = 50; n.mood = 85; n.jealousy = 0; delete H.s.cool[n.id]; delete H.s.preg[n.id]; H.s.nightLog = [];
    P.slot = 3; c.day = Math.floor(c.day) + 0.8; const r = H.summon(n); return typeof r === 'string' ? { why: r } : { reply: r.reply, line: r.line }; });
  check('6 ぞっこんの秦瑠璃は、寝所に召すと受ける(返事は本人の言葉)', r6.reply === 'accept' && /待っていました/.test(r6.line), r6);

  check('ページのエラーが無い', errs.length === 0, errs);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
  console.log(problems.length ? `NG ${problems.length}件` : 'すべてOK');
  process.exit(problems.length ? 1 : 0);
})();
