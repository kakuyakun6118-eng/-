// 時間の上限:600秒
// Version 91:遊ぶ人の指示「会話機能を自然にしてください」。
// 1 話しかけた言葉の種類を読む(あいさつ・質問・ほめ言葉・話題・悩み・誘い・約束・別れ・乱暴な言葉 など)
// 2 Claude が使えないときも、言葉の中身に応じた返事になる(好きなもの・生まれを聞くと、その人の答え。話題には、その話題の返事)
// 3 14の違う言葉に、14の違う返事(前の版は、間柄ごとに決まった一言のくり返しだった)。同じ書き出しの返事を続けない
// 4 間柄で話し方が変わる(初対面は丁寧、恋人は親しい言葉)
// 5 喧嘩のときは、そっけない返事。謝ると和らぐ
// 6 不具合の直し:喧嘩をしていないのに、毎回「仲直りした」と出ていた(Version 90)。今は出ない
// 7 画面:しぐさ「(…)」は、かぎかっこの外に出る。ふだんの小さな変化(好意が少し上がった)は、相手の様子の言葉になる。口のすべりなどは、そのまま出る
// 8 公開版(Claude):返事を少しずつ出す(書きかけの JSON から言葉だけ取り出す)。頼む文に「中身に応じる」「くり返さない」が入る。JSON でなく言葉だけが返っても使う
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = []; const problems = [];
  const check = (label, ok, info) => { console.log((ok ? 'OK ' : 'NG ') + label, info === undefined ? '' : JSON.stringify(info).slice(0, 1800)); if (!ok) problems.push(label); };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  await p.goto('file://' + process.argv[2] + '#s=s304v'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  await p.evaluate(async () => { const g = window.__goko; g.campaign.speed = 0; g.changeSettings({ playerFactionId: 'chu', romanceNumbers: false }); g.enterPalace(); await new Promise(r => setTimeout(r, 800)); window.__gokoRomance.setChatSampleForTest(null); });

  // ---------- 1 ----------
  const r1 = await p.evaluate(() => { const I = window.__gokoRomance.intentOf;
    const cases = { 'こんにちは': 'greet', '君の好きなものは何?': 'askLike', 'どこの生まれなんだ?': 'askHome', '君は綺麗だね': 'praise', 'この茶はうまいな': 'topic', '最近、疲れていてね': 'tired', '一緒に歩かないか': 'invite',
      'また必ず会いに来る': 'promise', 'そろそろ帰るよ': 'bye', '黙れ': 'rude', 'ごめん、言いすぎた': 'apology', '俺は桃の花が好きだ': 'myLike', 'ありがとう': 'thanks', 'なるほど': 'agree', '愛している': 'love', '元気にしていたか?': 'askHow' };
    const got = Object.fromEntries(Object.keys(cases).map(k => [k, I(k)])); return { got, bad: Object.keys(cases).filter(k => got[k] !== cases[k]) }; });
  check('1 話しかけた言葉の種類を読む(16通り)', r1.bad.length === 0, r1);

  // ---------- 2・3・6 ----------
  const r2 = await p.evaluate(() => { const g = window.__goko, P = g.campaign.palace, T = P.town, R = P.romance; const st = T.st('T1'); st.met = true; st.aff = 30; st.known = false;
    const said = ['こんにちは', '今日は何をしていたの?', '君の好きなものは何?', '俺は桃の花が好きだ', 'どこの生まれなんだ?', 'なるほど', '最近、仕事で疲れていてね', 'この茶はうまいな', '君は綺麗だね', '一緒に川辺を歩かないか', '戦が近いかもしれない', 'そうか', 'また必ず会いに来る', 'じゃあ、そろそろ帰るよ'];
    const res = said.map(s => { const r = T.talk('T1', s); R.herTurn('T1', r.gist); return { s, g: r.gist, e: r.effect, x: r.expr }; });
    const words = res.map(r => window.__gokoRomance.splitAct(r.g).words);
    const heads = words.map(w => w.slice(0, 8)); let consecutive = 0; for (let i = 1; i < heads.length; i++) if (heads[i] === heads[i - 1]) consecutive++;
    return { res, distinct: new Set(words).size, consecutive, fakeMakeup: res.filter(r => /仲直り/.test(r.e)).length, quarrel: !!R.mind('T1').quarrel }; });
  const g2 = (i) => r2.res[i].g;
  check('2 言葉の中身に応じた返事(好きなもの→菓子、生まれ→襄陽、お茶→お茶の話、疲れ→休んでいって、桃の花が好き→覚えておきます)',
    /菓子/.test(g2(2)) && /襄陽/.test(g2(4)) && /茶/.test(g2(7)) && /休んで|聞きますよ/.test(g2(6)) && /桃の花/.test(g2(3)) && /覚えて|好き/.test(g2(3)) && /約束|待って/.test(g2(12)), r2.res.map(r => r.s + '→' + r.g));
  check('3 14の違う言葉に14の違う返事。同じ書き出しの返事を続けない', r2.distinct === 14 && r2.consecutive === 0, { distinct: r2.distinct, consecutive: r2.consecutive });
  check('6 喧嘩をしていないのに「仲直りした」と出ない(Version 90 の不具合の直し)', r2.fakeMakeup === 0 && !r2.quarrel, { fake: r2.fakeMakeup });

  // ---------- 4・5 ----------
  const r4 = await p.evaluate(() => { const L = window.__gokoRomance.localReply;
    const base = { name: '柳青娥', temper: 'cheerful', sire: '楊玄さま', likes: ['菓子'], art: '琴と笛', job: '茶館の看板娘', origin: '襄陽', slot: 1, season: 0, turn: 0 };
    const far = L({ ...base, stage: 0, said: '君は綺麗だね' }).text, near = L({ ...base, stage: 4, said: '君は綺麗だね' }).text;
    const angry = L({ ...base, stage: 4, said: '君は綺麗だね', quarrel: true }); const sorry = L({ ...base, stage: 4, said: 'ごめん、言いすぎた', quarrel: true });
    return { far, near, angry, sorry }; });
  check('4 間柄で話し方が変わる(初対面は「お上手ですね」など丁寧、恋人は親しい言葉)', r4.far !== r4.near && /ですね|ません|でしょう/.test(r4.far), r4);
  check('5 喧嘩のときは、ほめてもそっけない(怒りの表情)。謝ると和らぐ', r4.angry.expr === 'angry' && r4.sorry.expr !== 'angry', r4);

  // ---------- 7 ----------
  const r7 = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const g = window.__goko, P = g.campaign.palace, T = P.town, hud = g.palace.hud;
    P.slot = 1; T.s.lastOut = -1; hud.town.open(); const gg = window.__gokoTown.TOWN_GIRLS.find(x => x.id === 'T2'); const st = T.st('T2'); st.met = true; st.aff = 20; st.known = false;
    hud.town.showChat(gg); await hud.town.chat(gg, 'こんにちは'); await w(50);
    const her = [...document.querySelectorAll('.tw-panel .ph-her')].pop(); const act = her?.querySelector('.ph-act')?.textContent ?? ''; const text = her?.textContent ?? '';
    const mood = [...document.querySelectorAll('.tw-panel .ph-effect')].pop()?.textContent ?? '';
    await hud.town.chat(gg, '朕は後宮が嫌いだ'); await w(50); const slip = [...document.querySelectorAll('.tw-panel .ph-effect')].pop()?.textContent ?? '';
    document.querySelector('.tw-back')?.click();
    return { act, text, mood, slip }; });
  check('7 しぐさはかぎかっこの外。ふだんの小さな変化は相手の様子の言葉に(数値を見せない設定)。口のすべりは、そのまま出る',
    /^\(.+\)$/.test(r7.act) && r7.text.startsWith(r7.act + '沈月娘「') && /^\(沈月娘は/.test(r7.mood) && !/好意/.test(r7.mood) && /口がすべった/.test(r7.slip), r7);

  // ---------- 8 ----------
  const r8 = await p.evaluate(async () => { const X = window.__gokoRomance;
    const part = [X.partialReply('{"reply":"(目を伏せて)まあ、うれ'), X.partialReply('{"reply":"はい。\\"ふふ\\"","expr":"smile"}'), X.partialReply('{"expr":"smile"')];
    const prompts = []; const shown = [];
    const chunks = ['{"reply":"(微笑んで)', '{"reply":"(微笑んで)お帰りなさい', '{"reply":"(微笑んで)お帰りなさいませ。","expr":"joy","remember":""}'];
    const stream = Object.assign(async (input, o) => { prompts.push(String(input)); for (const c of chunks) o?.onText?.({ text: c, delta: '' }); return { text: chunks[2] }; }, { json: async () => ({ reply: 'json', expr: 'smile' }) });
    X.setChatSampleForTest(stream);
    const P = { name: '阿蓮', age: 20, title: '女官', about: '', bond: '', ruler: '劉皓', sire: '陛下', style: '' };
    const mind = { feel: '恋愛感情は少しある', memories: [], recent: [] };
    const r = await X.chatReply(P, [], 'ただいま', '台本', (t) => shown.push(t), mind);
    const plain = Object.assign(async () => ({ text: 'ええ、存じております。' }), {});
    X.setChatSampleForTest(plain); const r2 = await X.chatReply(P, [], 'ただいま', '台本', () => {}, mind);
    X.setChatSampleForTest(null);
    const t = prompts[0] ?? '';
    return { part, shown, r, r2, rules: /具体的に応じる/.test(t) && /くり返さない/.test(t) }; });
  check('8 返事を少しずつ出す(書きかけの JSON から言葉だけ)。頼む文に「中身に応じる」「くり返さない」。言葉だけの返事も使う',
    r8.part[0] === '(目を伏せて)まあ、うれ' && r8.part[1] === 'はい。"ふふ"' && r8.part[2] === '' && r8.shown.length >= 2 && r8.shown[r8.shown.length - 1].includes('お帰りなさい')
    && r8.r.byClaude && r8.r.expr === 'joy' && r8.r.text === '(微笑んで)お帰りなさいませ。' && r8.rules && r8.r2.byClaude && r8.r2.text === 'ええ、存じております。', r8);

  check('ページのエラーが無い', errs.length === 0, errs);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
  console.log(problems.length ? `NG ${problems.length}件` : 'すべてOK');
  process.exit(problems.length ? 1 : 0);
})();
