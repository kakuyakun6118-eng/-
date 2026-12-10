import { beforeEach, describe, expect, it } from 'vitest';
import { classify, resetTalkMemory, respond, type Intent } from '../../src/systems/talk/engine';
import { setup } from './helpers';

// 文末が丁寧な形で終わっているか（最上級敬語の簡易検査）
const POLITE = /(ます|ません|ませ|ございます|ございません|存じます|ございました|いたしました|ましょう|ですわ|でございますね|でございますよ|いますか|ますか|ませんか|ございますか|しょうか|ましたか|ませぬ|ございますか？|のです|ください|くださいませ|ませぬよう|わ)[。！？…」]*$/;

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
