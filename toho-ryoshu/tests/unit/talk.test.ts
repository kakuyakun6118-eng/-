import { beforeEach, describe, expect, it } from 'vitest';
import { classify, resetTalkMemory, respond, type Intent } from '../../src/systems/talk/engine';
import { setup } from './helpers';

// 文末が丁寧な形で終わっているか（最上級敬語の簡易検査）
const POLITE = /(ます|ません|ませ|ございます|ございません|存じます|ございました|いたしました|ましょう|ですわ|でございますね|でございますよ|いますか|ますか|ませんか|ございますか|しょうか|ましたか|ました|ませぬ|ございますか？|のです|ください|くださいませ|ませぬよう|わ)[。！？…」]*$/;

const SAMPLES: [string, Intent][] = [
  ['おはよう', 'greet'], ['元気か？', 'howare'], ['今日も綺麗だな', 'praiseLook'], ['いつもありがとう', 'praiseWork'],
  ['好きな食べ物は？', 'likeQ'], ['夢はあるか', 'dreamQ'], ['故郷はどこだ', 'originQ'], ['仕事は忙しいか', 'workQ'],
  ['名前を教えてくれ', 'nameQ'], ['歳はいくつだ', 'ageQ'], ['一緒に散歩しよう', 'inviteWalk'], ['お茶にしよう', 'inviteMeal'],
  ['踊ってくれないか', 'askPerform'], ['お前が好きだ', 'love'], ['一緒に寝よう', 'intimate'], ['すまなかった', 'apology'],
  ['無理するなよ', 'comfort'], ['寂しくないか', 'worryQ'], ['今日は暑いな', 'weather'], ['自由になりたいか', 'freedom'],
  ['また来る', 'bye'], ['あれは何だろう？', 'question'], ['うむ', 'chat'],
];

describe('自由入力会話エンジン', () => {
  beforeEach(() => resetTalkMemory());

  it('入力から話題を読み取る（変換のゆれ・全角記号も同じに扱う）', () => {
    const s = setup();
    const c = s.characters.C005;
    for (const [t, want] of SAMPLES) expect(classify(s, c, t).intent, t).toBe(want);
    expect(classify(s, c, '今日も　綺麗だな！！').intent).toBe('praiseLook');
    expect(classify(s, c, '好きな花は?').intent).toBe('likeQ'); // 「好き」でも好みの質問は告白ではない
    const o = classify(s, c, 'ナスリンはどうしてる');
    expect(o.intent).toBe('aboutOther');
    expect(o.other?.id).toBe('C009');
  });

  it('30人すべて・すべての話題で「ご主人様」と呼び、丁寧な文末で答える', () => {
    const s = setup();
    for (const id of s.order) for (const [t] of SAMPLES) {
      const r = respond(s, s.characters[id], t, () => 0.1);
      expect(r.text, `${id}:${t}`).toContain('ご主人様');
      expect(r.text, `${id}:${t} → ${r.text}`).toMatch(POLITE);
      expect(r.text).not.toMatch(/undefined|NaN|\{|\}/);
    }
  });

  it('性格によって同じ入力への返事の口調が変わる', () => {
    const s = setup();
    const texts = new Set(s.order.map((id) => respond(s, s.characters[id], '今日も綺麗だな', () => 0.4).text));
    expect(texts.size).toBeGreaterThan(5);
  });

  it('同じ入力を続けても、直前と同じ返事は繰り返さない', () => {
    const s = setup();
    const c = s.characters.C010;
    let prev = '';
    for (let i = 0; i < 6; i++) {
      const r = respond(s, c, 'いつもありがとう', () => 0);
      expect(r.text).not.toBe(prev);
      prev = r.text;
    }
  });

  it('褒めると幸福度が上がり、記憶に残る。好感度の上昇は1日5まで', () => {
    const s = setup();
    const c = s.characters.C012;
    const h0 = c.emotion.happiness, a0 = c.emotion.affection;
    respond(s, c, '今日も綺麗だな');
    expect(c.emotion.happiness).toBeGreaterThan(h0);
    expect(c.memory.longTerm.some((m) => m.kind === '会話' && m.text.includes('美しい'))).toBe(true);
    for (let i = 0; i < 20; i++) respond(s, c, 'いつもありがとう');
    expect(c.emotion.affection - a0).toBeLessThanOrEqual(5);
  });

  it('奴隷身分の女性は、好意の言葉でも恋愛の値・段階が動かない（解放後に進む）', () => {
    const s = setup();
    const c = s.characters.C013;
    expect(c.legalStatus).toBe('奴隷');
    const love0 = c.emotion.love, stage0 = c.relationship.stage;
    respond(s, c, 'お前が好きだ');
    expect(c.emotion.love).toBe(love0);
    expect(c.relationship.stage).toBe(stage0);
    expect(c.memory.longTerm.some((m) => m.text.includes('想いを告げ'))).toBe(false);
  });

  it('親密な誘いには、身分を問わず穏やかにかわす（同意の場面にしない）', () => {
    const s = setup();
    for (const id of ['C013', 'C005', 'C009']) {
      const r = respond(s, s.characters[id], '一緒に寝よう');
      expect(r.intent).toBe('intimate');
      expect(r.text).toMatch(/お戯れ|二人きり|ここまで|困ります/);
    }
  });

  it('前の日に褒められたことを、挨拶で思い出すことがある', () => {
    const s = setup();
    const c = s.characters.C002;
    respond(s, c, '今日も綺麗だな');
    s.clock.day += 1;
    const texts = Array.from({ length: 3 }, (_, i) => respond(s, c, 'こんにちは', () => i / 3 + 0.05).text);
    expect(texts.some((t) => t.includes('先日は'))).toBe(true);
  });
});

describe('会話の流れ', () => {
  beforeEach(() => resetTalkMemory());

  it('彼女の問いかけに答えると、その答えを受けて返事をし、好みを覚える', () => {
    const s = setup();
    const c = s.characters.C010;
    const a = respond(s, c, '好きなものは何だ？', () => 0.1);
    expect(a.text).toContain('何がお好き');
    const b = respond(s, c, '甘いものかな', () => 0.1);
    expect(b.intent).toBe('statePref');
    expect(b.text).toContain('甘いもの');
    expect(s.flags['playerLike:C010']).toBe('甘いもの');
    // 後の会話でも覚えている
    const m = respond(s, c, 'お茶にしよう', () => 0.99);
    expect(m.text).toContain('甘いもの');
  });

  it('「元気か」→「疲れた」の流れで、気遣ってお茶を勧め、「頼む」で応じる', () => {
    const s = setup();
    const c = s.characters.C005;
    const a = respond(s, c, '元気か', () => 0.1);
    expect(a.text).toContain('お変わりございませんか');
    const b = respond(s, c, '少し疲れた', () => 0.1);
    expect(b.intent).toBe('playerTired');
    expect(b.text).toContain('お茶');
    const y = respond(s, c, '頼む', () => 0.1);
    expect(y.intent).toBe('yes');
    expect(y.text).toMatch(/お持ちいたします|お淹れいたします/);
  });

  it('「なぜ？」「本当か？」「なるほど」は直前の話題を受けて答える', () => {
    const s = setup();
    const c = s.characters.C012;
    respond(s, c, '故郷はどこだ', () => 0.9);
    const w = respond(s, c, 'なぜ？', () => 0.1);
    expect(w.intent).toBe('why');
    expect(w.text).toContain(c.origin);
    const k = respond(s, c, 'なるほど', () => 0.1);
    expect(k.intent).toBe('ack');
    expect(k.text).toContain('故郷');
    const r = respond(s, c, '本当か？', () => 0.1);
    expect(r.intent).toBe('really');
  });

  it('自分の好みを言えば告白ではなく好みとして受け取り、彼女の名前なら告白として扱う', () => {
    const s = setup();
    const c = s.characters.C005;
    expect(respond(s, c, '俺は桃が好きだ', () => 0.1).intent).toBe('statePref');
    const own = c.name.split(/\s+/)[1] ?? c.name;
    expect(respond(s, c, `${own}が好きだ`, () => 0.1).intent).toBe('love');
    expect(respond(s, c, 'お前が好きだ', () => 0.1).intent).toBe('love');
  });

  it('別れの挨拶で流れが区切られ、間が空くと話題は持ち越さない', () => {
    const s = setup();
    const c = s.characters.C005;
    respond(s, c, '元気か', () => 0.1);
    respond(s, c, 'また来る', () => 0.1);
    expect(respond(s, c, 'そうか', () => 0.99).intent).not.toBe('ack');
    respond(s, c, '故郷はどこだ', () => 0.9);
    s.clock.minute += 200;
    expect(respond(s, c, 'なぜ？', () => 0.1).intent).toBe('question');
  });

  it('流れのある返事も、全員が最上級敬語で「ご主人様」と呼ぶ', () => {
    const s = setup();
    const seq = ['元気か', '疲れた', 'いや', '好きな物は？', '酒だな', 'なぜ？', 'なるほど', '散歩はどうだ', 'うん', '今日は暑いな', 'いいよ'];
    for (const id of s.order) for (const t of seq) {
      const r = respond(s, s.characters[id], t, () => 0.1);
      expect(r.text, `${id}:${t}`).toContain('ご主人様');
      expect(r.text, `${id}:${t} → ${r.text}`).toMatch(POLITE);
      expect(r.text).not.toMatch(/undefined|NaN|\{|\}/);
    }
  });
});

describe('自由な会話（言い換え・人物の好み・彼女からの話題）', () => {
  beforeEach(() => resetTalkMemory());
  const FREE = ['今日は市場に行ってきた', '珍しい果物を見つけたんだ', '酒は好きか', '海を見たことはあるか', '料理は得意か', '踊りは得意か', 'どんな本が好きだ', '雨の日は何をしている？',
    '君は本を読むのか', '昨日、湖で釣りをした', '大きな魚が釣れた', 'すごいだろう', '今度一緒に遠乗りしよう', '友人と喧嘩をしてしまった', '向こうが悪いんだ', '腹が立つ', 'ありがとう、少し楽になった',
    '退屈だな', 'ははは', '……', '猫はどう思う？', '明日は狩りに行くつもりだ', '何か欲しいものはあるか', '最近どうだ', '腹が減った', '星がきれいだな', 'ああ', '殴るぞ', '甘いものが食べたい',
    'ただいま', '書斎で書類を片付けていた', '不安だ', '明日が楽しみだ', '虫は苦手か', '何を考えている？', 'おやすみ',
    'おはよう、よく眠れたか', '朝食は済ませたか', '今日は何をする予定だ', '庭の薔薇が咲いていたぞ', '首輪は苦しくないか', '自由になったら何がしたい', '俺は海が好きだ', '一緒に見に行きたいな',
    'お前のことをもっと知りたい', '家族はいるのか', '会いたいか', 'お前も来るか', '弓は引けるのか', '傘はあるか', '好きな季節は', '俺は冬だな', 'そろそろ寝る', 'じゃあ、また明日'];

  it('ご主人様の行いを尊敬語で言い換えて受け止める', () => {
    const s = setup();
    const c = s.characters.C005;
    expect(respond(s, c, '今日は市場に行ってきた', () => 0.9).text).toContain('市場へお出かけ');
    expect(respond(s, c, '珍しい果物を見つけたんだ', () => 0.9).text).toContain('珍しい果物をお見つけになった');
    expect(respond(s, c, '書斎で書類を片付けていた', () => 0.9).text).toContain('書斎でお務め');
    expect(respond(s, c, '甘いものが食べたい', () => 0.9).text).toContain('甘いものを召し上がりたい');
  });

  it('好き嫌い・経験・得意不得意は人物ごとに決まっていて、同じことを聞けば同じ答え', () => {
    const s = setup();
    for (const q of ['酒は好きか', '馬に乗ったことはあるか', '料理は得意か']) {
      const a = respond(s, s.characters.C010, q, () => 0.1).text; resetTalkMemory();
      const b = respond(s, s.characters.C010, q, () => 0.1).text; resetTalkMemory();
      expect(a, q).toBe(b);
    }
    // 人物によって答えが分かれる
    const ans = new Set(s.order.map((id) => { resetTalkMemory(); return respond(s, s.characters[id], '酒は好きか', () => 0.1).text.replace(/^.*?ご主人様、?/, '').slice(0, 6); }));
    expect(ans.size).toBeGreaterThan(1);
    // 得意不得意は技能の値に従う
    const c = s.characters.C010;
    c.skills.dance = 90; resetTalkMemory();
    expect(respond(s, c, '踊りは得意か', () => 0.1).text).toContain('自信がございます');
    c.skills.dance = 10; resetTalkMemory();
    expect(respond(s, c, '踊りは得意か', () => 0.1).text).toContain('不得手');
  });

  it('「なぜ？」には直前の答えの理由を返す', () => {
    const s = setup();
    const c = s.characters.C010;
    c.skills.dance = 10;
    respond(s, c, '踊りは得意か', () => 0.1);
    expect(respond(s, c, 'なぜ？', () => 0.1).text).toContain('機会');
  });

  it('出来事から気持ちを汲み、事情を聞いてから慰める', () => {
    const s = setup();
    const c = s.characters.C012;
    const a = respond(s, c, '友人と喧嘩をしてしまった', () => 0.1);
    expect(a.text).toContain('喧嘩をなさった');
    expect(a.text).toMatch(/何がございましたか|お聞かせくださいませ/);
    const b = respond(s, c, '向こうが悪いんだ', () => 0.1);
    expect(b.text).toMatch(/お辛う|お心/);
    const r = respond(s, c, 'ありがとう、少し楽になった', () => 0.1);
    expect(r.text).toMatch(/お役に立て|救われる/);
  });

  it('荒い言葉には従わず、丁寧にたしなめる', () => {
    const s = setup();
    const c = s.characters.C012;
    const r = respond(s, c, '殴るぞ', () => 0.1);
    expect(r.text).toContain('恐ろしいこと');
    expect(r.text).not.toContain('かしこまりました');
  });

  it('景色への感嘆を、彼女への褒め言葉と取り違えない', () => {
    const s = setup();
    const r = respond(s, s.characters.C005, '星がきれいだな', () => 0.1);
    expect(r.intent).toBe('free');
    expect(r.text).not.toContain('顔が熱う');
  });

  it('奴隷身分の人物に「酒は好きか」→「好きだ」と答えても、告白として扱わない', () => {
    const s = setup();
    const c = Object.values(s.characters).find((x) => x.legalStatus === '奴隷')!;
    respond(s, c, '酒は好きか', () => 0.95);
    const before = c.emotion.love;
    const r = respond(s, c, 'そうだな、好きだ', () => 0.1);
    expect(r.intent).not.toBe('love');
    expect(c.emotion.love).toBe(before);
  });

  it('短い相づちには、彼女のほうから話題を出す', () => {
    const s = setup();
    const r = respond(s, s.characters.C005, 'ああ', () => 0.1);
    expect(r.intent).toBe('herTopic');
  });

  it('30人すべてが、自由な入力にも最上級敬語で「ご主人様」と答える', () => {
    const s = setup();
    for (const id of s.order) {
      resetTalkMemory();
      for (const t of FREE) {
        for (const k of [0.1, 0.6]) {
          const r = respond(s, s.characters[id], t, () => k);
          expect(r.text, `${id}:${t}`).toContain('ご主人様');
          expect(r.text, `${id}:${t} → ${r.text}`).toMatch(POLITE);
          expect(r.text, `${id}:${t} → ${r.text}`).not.toMatch(/undefined|NaN|null|\{|\}|。。|、、|……………/);
        }
      }
    }
  });
});

describe('身の上と暮らしの会話', () => {
  beforeEach(() => resetTalkMemory());
  it('挨拶は、ご主人様の言葉に合わせて返し、「よく眠れたか」にも答える', () => {
    const s = setup();
    const c = s.characters.C003;
    expect(respond(s, c, 'こんばんは', () => 0.1).text).toContain('こんばんは');
    resetTalkMemory();
    const r = respond(s, c, 'おはよう、よく眠れたか', () => 0.1).text;
    expect(r).toContain('おはようございます');
    expect(r).not.toContain('お帰りなさいませ');
  });
  it('「また明日」「そろそろ寝る」は別れの挨拶', () => {
    const s = setup();
    expect(respond(s, s.characters.C003, 'じゃあ、また明日', () => 0.1).intent).toBe('bye');
    expect(respond(s, s.characters.C004, 'そろそろ寝る', () => 0.1).intent).toBe('bye');
  });
  it('家族の話は人物ごとに一貫し、その後の「会いたいか」「自由になったら」と矛盾しない', () => {
    const s = setup();
    for (const id of s.order) {
      resetTalkMemory();
      const c = s.characters[id];
      const fam = respond(s, c, '家族はいるのか', () => 0.1).text;
      const again = (resetTalkMemory(), respond(s, c, '家族はいるのか', () => 0.1).text);
      expect(again).toBe(fam);
      const miss = respond(s, c, '会いたいか', () => 0.1).text;
      if (/亡くなり/.test(fam)) expect(miss).not.toMatch(/会えると信じて/);
      if (/亡くなり/.test(fam) && c.legalStatus === '奴隷') { resetTalkMemory(); respond(s, c, '家族はいるのか', () => 0.1); expect(respond(s, c, '自由になったら何がしたい', () => 0.1).text).not.toContain('家族の顔'); }
    }
  });
  it('予定・食事・持ち物を尋ねると、具体的に答える（決まり文句に逃げない）', () => {
    const s = setup();
    const c = s.characters.C006;
    for (const [q, re] of [['今日は何をする予定だ', /予定|つもり/], ['朝食は済ませたか', /いただきました|済ませました/], ['傘はあるか', /傘/], ['会いたいか', /会い|お話し|お声|お待ち/]] as const) {
      resetTalkMemory();
      const r = respond(s, c, q, () => 0.1).text;
      expect(r, q).toMatch(re);
      expect(r, q).not.toMatch(/時々いたしております|難しいお尋ね|お答えしかねる/);
    }
  });
  it('「庭の薔薇が咲いていたぞ」は知らせとして受け止め、「俺は海が好きだ」には自分の好みで応える', () => {
    const s = setup();
    const c = s.characters.C007;
    expect(respond(s, c, '庭の薔薇が咲いていたぞ', () => 0.1).text).toContain('薔薇が');
    resetTalkMemory();
    const r = respond(s, c, '俺は海が好きだ', () => 0.1);
    expect(r.intent).toBe('statePref');
    expect(r.text).toContain('海');
    expect(r.text).not.toMatch(/お好きなのですか？/);
  });
  it('好きな季節を答えたあと、ご主人様の答えに同じ季節なら「お揃い」と喜ぶ', () => {
    const s = setup();
    const c = s.characters.C008;
    const mine = respond(s, c, '好きな季節は', () => 0.1).text.match(/(春|夏|秋|冬)でございます/)![1];
    expect(respond(s, c, `俺は${mine}だな`, () => 0.1).text).toContain('お揃い');
  });
  it('首輪を気遣う問いには、奴隷の人物が率直に答える（服従を美化しない）', () => {
    const s = setup();
    const c = Object.values(s.characters).find((x) => x.legalStatus === '奴隷')!;
    const r = respond(s, c, '首輪は苦しくないか', () => 0.1).text;
    expect(r).toContain('重う');
  });
});
