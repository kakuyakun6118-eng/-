// 自由入力会話のオフライン会話エンジン（Phase 2）。
// 外部の API は使わない。入力した日本語から話題（意図）を読み取り、
// 人物ごとの性格・関係・感情・記憶に合わせて、最上級敬語で「ご主人様」に返事をする。
//
// 方針（設計書）:
//   - 奴隷身分の女性の服従・身分を、恋愛や性的な内容への同意と結びつけない。
//     恋愛に関わる言葉への返事でも、奴隷身分の間は恋愛の値・段階を動かさない。
//   - 親密な内容は暗示にとどめる（性的な誘いには、身分を問わず穏やかにかわす）。
//   - 同じ返事を続けて繰り返さない。
import type { Character, Emotion, GameState } from '../../core/types';
import { FACILITY_BY_ID } from '../../data/estate';
import type { ExprId } from '../assets/expressions';
import { remember } from '../journal';
import { calendar, season, timeBand } from '../time/clock';

export type Intent =
  | 'greet' | 'howare' | 'praiseLook' | 'praiseWork' | 'likeQ' | 'dreamQ' | 'originQ' | 'workQ' | 'nameQ' | 'ageQ'
  | 'inviteWalk' | 'inviteMeal' | 'askPerform' | 'love' | 'intimate' | 'apology' | 'comfort' | 'worryQ' | 'weather'
  | 'freedom' | 'aboutOther' | 'bye' | 'question' | 'chat';

/** 入力の正規化：全角英数・空白・記号ゆれをそろえる */
export function normalize(text: string) {
  return text.normalize('NFKC').replace(/[\s　]+/g, '').replace(/[?？]/g, '？').replace(/[!！]/g, '！').slice(0, 200);
}

// 上から順に判定する（先に当たったものを採用）
const RULES: [Intent, RegExp][] = [
  ['bye', /(また(ね|な|あとで|後で|来る)|おやすみ|さらば|じゃあな|行ってくる|失礼する)/],
  ['intimate', /(抱(き|か|け|こう)|脱(い|が|げ)|一緒に寝|寝よう|夜伽|よとぎ|キス|口づけ|接吻|触(ら|れ|り)|身体を|体を見)/],
  ['freedom', /(自由|解放|故郷へ帰|首輪)/],
  ['likeQ', /(好きな(もの|物|食べ物|花|宝石|色|こと|事)|好物|趣味|何が好き|なにが好き)/],
  ['love', /(好きだ|好きです|大好き|愛して|愛おし|惚れ|お前が好き|君が好き|そなたが好き|そばにいて|側にいて|嫁に|妻に)/],
  ['apology', /(すまな|すまん|ごめん|悪かった|申し訳)/],
  ['praiseLook', /(綺麗|きれい|美し|可愛|かわい|素敵|似合|美人|艶やか|麗し|いい匂い)/],
  ['praiseWork', /(よくやった|偉い|えらい|助か|ありがと|有難|感謝|ご苦労|お疲れ|上手|見事|さすが|流石|頼りに)/],
  ['comfort', /(無理(する|をする)?な|休(んで|め|みなさい)|ゆっくり|大事に|心配する|安心し)/],
  ['worryQ', /(悲し|寂し|さみし|辛い|つらい|悩み|困って|泣)/],
  ['howare', /(元気|調子|具合|疲れて|変わりない|大丈夫か|眠い？|眠そう)/],
  ['dreamQ', /(夢|望み|願い|したいこと|将来)/],
  ['originQ', /(出身|故郷|生まれ|ふるさと|どこから来)/],
  ['askPerform', /(踊(っ|り|る)|舞(っ|い|う)|歌(っ|い|う)|演奏|弾いて|聴かせ|琵琶|楽を)/],
  ['inviteWalk', /(散歩|歩こう|出かけ|一緒に(行|来|庭))/],
  ['inviteMeal', /(お茶|茶を|食事|一緒に食べ|夕餉|夕食|晩餐|お腹|腹が減)/],
  ['workQ', /(仕事|務め|職務|何をして|何してる|なにしてる|忙し)/],
  ['nameQ', /(名前|名は)/],
  ['ageQ', /(歳|年齢|いくつ)/],
  ['weather', /(天気|暑い|寒い|風が|雨|季節|月が|星が|花が咲)/],
  ['greet', /(おはよ|こんにち|こんばん|やあ|ただいま|^よう|戻った)/],
];

export function classify(s: GameState, c: Character, raw: string): { intent: Intent; other?: Character } {
  const t = normalize(raw);
  for (const [intent, re] of RULES) if (re.test(t)) return { intent };
  // 他の女性の名前（姓・名のどちらか、2文字以上）
  for (const id of s.order) {
    if (id === c.id) continue;
    const o = s.characters[id];
    const parts = o.name.split(/\s+/).filter((p) => p.length >= 2).concat(o.name.replace(/\s+/g, ''));
    if (parts.some((p) => t.includes(p))) return { intent: 'aboutOther', other: o };
  }
  if (/(か|かい|かな|の)？?$|？$|(何|なに|どこ|どう|だれ|誰|いつ)/.test(t)) return { intent: 'question' };
  return { intent: 'chat' };
}

// ── 口調（性格の系統ごとの言い出しと結び）──
type Voice = 'shy' | 'bright' | 'alluring' | 'noble' | 'sweet' | 'proud' | 'caring';
const VOICE_OF: Record<string, Voice> = {
  A01: 'shy', A04: 'shy', A16: 'shy', A20: 'shy', A22: 'shy', A29: 'shy',
  A08: 'bright', A17: 'bright', A24: 'bright', A26: 'bright', A30: 'bright',
  A05: 'alluring', A15: 'alluring', A21: 'alluring', A23: 'alluring',
  A06: 'noble', A07: 'noble', A19: 'noble', A25: 'noble', A27: 'noble',
  A03: 'sweet', A09: 'sweet', A12: 'sweet', A18: 'sweet',
  A10: 'proud', A11: 'proud', A14: 'proud', A28: 'proud',
  A02: 'caring', A13: 'caring',
};
export const voiceOf = (c: Character): Voice => VOICE_OF[c.personality.main] ?? 'noble';

const OPEN: Record<Voice, string[]> = {
  shy: ['あ、あの……', '……はい。', 'その……'],
  bright: ['まあ！', 'ふふっ、', 'はいっ、'],
  alluring: ['あら、', 'ふふ……', 'まあ、'],
  noble: ['', '恐れながら、', ''],
  sweet: ['えへへ……', 'ご主人様ぁ……', 'まあ……'],
  proud: ['……べ、別に、', 'ふん……いえ、', ''],
  caring: ['まあまあ、', 'あらあら、', ''],
};
const CLOSE: Record<Voice, string[]> = {
  shy: ['', '……お恥ずかしゅうございます。'],
  bright: ['', 'とっても嬉しゅうございます！'],
  alluring: ['', 'ふふ、ご主人様はいけないお方でございますね。'],
  noble: ['', '以上、謹んで申し上げます。'],
  sweet: ['', 'ずっとお側にいさせてくださいませ。'],
  proud: ['', '……喜んでなどおりませんわ。ええ、少しだけでございます。'],
  caring: ['', 'ご主人様こそ、ご無理なさいませぬよう。'],
};

const pick = <T,>(a: T[], rnd: () => number) => a[Math.floor(rnd() * a.length) % a.length];
const recent = new Map<string, string[]>();

export interface TalkReply { text: string; intent: Intent; expr: ExprId; delta: Partial<Emotion> }

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** 入力に返事をし、感情・記憶に反映する */
export function respond(s: GameState, c: Character, raw: string, rnd: () => number = Math.random): TalkReply {
  const { intent, other } = classify(s, c, raw);
  const slave = c.legalStatus === '奴隷';
  const v = voiceOf(c);
  const aff = c.emotion.affection;
  const close = aff >= 80;
  const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name ?? '庭' : '庭';
  const band = timeBand(s.clock.minute);
  const se = season(s.clock.day);
  const p = c.personal;
  const job = c.jobs.join('と');
  const lastTalk = [...c.memory.longTerm].reverse().find((m) => m.kind === '会話' && m.day < s.clock.day);

  let lines: string[] = [];
  let expr: ExprId = 'smile';
  const d: Partial<Emotion> = {};
  let mem: string | null = null;

  switch (intent) {
    case 'greet':
      lines = [
        `ご主人様、${band}のご挨拶を申し上げます。お目にかかれて嬉しゅうございます。`,
        `ご主人様、お帰りなさいませ。お待ち申し上げておりました。`,
        lastTalk ? `ご主人様、先日は${lastTalk.text.replace(/^ご主人様に/, '')}こと、今も胸に残っております。` : `ご主人様、ご機嫌麗しゅうございます。`,
      ];
      d.loneliness = -3;
      break;
    case 'howare':
      if (c.emotion.fatigue >= 70) { lines = ['ご主人様、少々疲れてはおりますが、お気遣いいただけるだけで元気が出てまいります。', '正直に申し上げますと、今日は少し身体が重うございます。けれど、ご心配には及びません。']; expr = 'sleepy'; }
      else if (c.emotion.stress >= 60) { lines = ['ご主人様、実は少し気がかりなことがございまして……けれど、お声を聞いて落ち着きました。']; expr = 'worried'; }
      else lines = ['ご主人様のおかげで、心身ともに健やかに過ごしております。', `はい、元気でございます。${place}で過ごす${band}は、心が和みます。`, 'お気遣い痛み入ります。ご主人様こそ、お変わりございませんか。'];
      d.trust = 1; d.loneliness = -2;
      break;
    case 'praiseLook':
      lines = close
        ? ['ご主人様にそう仰っていただけるなんて……顔が熱うございます。', 'もったいないお言葉でございます。ご主人様のお目に留まれたことが、何より嬉しゅうございます。', `今日は${p.favOutfit}に合う髪飾りを選んでみたのです。お気づきくださって、嬉しゅうございます。`]
        : ['恐れ入ります、ご主人様。身に余るお言葉でございます。', 'まあ、ご主人様……お戯れを。けれど、嬉しゅうございます。'];
      expr = v === 'alluring' && !slave && c.emotion.intimacy >= 60 ? 'sultry' : 'shy';
      d.happiness = 3; d.heartbeat = slave ? 2 : 4; d.selfEsteem = 2;
      mem = 'ご主人様に美しいと言っていただいた';
      break;
    case 'praiseWork':
      lines = ['もったいないお言葉でございます、ご主人様。これからも心を込めてお仕えいたします。', `${job}の務めを認めていただけて、報われる思いでございます。`, 'ご主人様のお役に立てたのでしたら、これ以上の喜びはございません。'];
      expr = 'smile'; d.happiness = 3; d.trust = 2; d.stress = -3; d.selfEsteem = 2;
      mem = 'ご主人様に務めを褒めていただいた';
      break;
    case 'likeQ': {
      const t = normalize(raw);
      if (/食べ|好物/.test(t)) lines = [`食べ物でございますか？ ${p.food}に目がございません。`, `${p.food}をいただくと、それだけで幸せな心地になるのでございます。`];
      else if (/花/.test(t)) lines = [`${p.flower}が好きでございます。見ていると心が安らぎます。`];
      else if (/宝石/.test(t)) lines = [`${p.gem}でございます。……いえ、ねだっているわけではございませんよ。`];
      else if (/趣味|こと|事/.test(t)) lines = [`${p.hobby}をしている時が、いちばん心が弾みます。`];
      else lines = [`${p.hobby}と、${p.food}と、${p.flower}が好きでございます。ご主人様は何がお好きでいらっしゃいますか？`];
      d.trust = 1; mem = 'ご主人様が私の好きなものを尋ねてくださった';
      break;
    }
    case 'dreamQ':
      lines = close ? [`誰にも申し上げたことはございませんが……${p.dream}が、わたくしの夢でございます。`] : ['夢、でございますか……。今はただ、日々の務めを果たすことで精一杯でございます。'];
      expr = close ? 'shy' : 'normal'; d.trust = 2;
      break;
    case 'originQ':
      lines = [`わたくしは${c.origin}の生まれでございます。故郷の${se}も美しゅうございますが、この館の${se}も好きでございます。`, `${c.origin}でございます。時折、故郷の歌を口ずさんでしまいます。`];
      expr = 'smile';
      break;
    case 'workQ':
      lines = [`ただいまは${place}にて${c.position.activity}の最中でございます。${job}として、精一杯励んでおります。`, `${job}を仰せつかっております。至らぬところがございましたら、どうぞお申し付けくださいませ。`];
      expr = 'normal';
      break;
    case 'nameQ':
      lines = [`${c.name}と申します、ご主人様。どうぞお好きにお呼びくださいませ。`];
      break;
    case 'ageQ':
      lines = [`${c.age}歳でございます。……女に歳をお尋ねになるのは、少々意地悪でございますよ。`, `${c.age}歳になりました。誕生日は${c.birthday.replace('-', '月')}日でございます。`];
      break;
    case 'inviteWalk':
      lines = c.position.activity === '職務' && c.emotion.fatigue < 60
        ? ['お誘い嬉しゅうございます。務めが一段落いたしましたら、ぜひお供させてくださいませ。']
        : [`喜んでお供いたします。${band}の庭は、きっと${p.flower}が見頃でございます。`, 'ご主人様と並んで歩けるなんて……夢のようでございます。'];
      expr = 'smile'; d.happiness = 2; d.loneliness = -5;
      mem = 'ご主人様に散歩に誘っていただいた';
      break;
    case 'inviteMeal':
      lines = [`まあ、ご一緒させていただけるのですか？ ${p.food}がございますと嬉しゅうございます。`, 'すぐにお茶をお淹れいたします。ご主人様のお好みの濃さは、心得ております。'];
      expr = 'smile'; d.happiness = 2; d.loneliness = -4;
      mem = 'ご主人様にお茶に誘っていただいた';
      break;
    case 'askPerform':
      lines = c.jobs.some((j) => j === '踊り子' || j === '楽師')
        ? ['かしこまりました。ご主人様のためだけに、心を込めてお披露目いたします。', '稽古中の新しい調べがございます。お聴きいただけましたら光栄でございます。']
        : ['わたくしは芸事は不得手でございますが……ご主人様がお望みでしたら、拙いながら精一杯いたします。'];
      expr = 'rapt'; d.happiness = 2; d.selfEsteem = 1;
      break;
    case 'love':
      if (slave) {
        // 奴隷身分の間は恋愛の値・段階を動かさない（解放後に恋愛が進む）
        lines = ['ご主人様……そのようなお言葉、身に余ります。今のわたくしには、大切に胸にしまっておくことしかできませぬ。', 'もったいのうございます。……そのお気持ちだけで、明日も頑張れそうでございます。'];
        expr = 'shy'; d.heartbeat = 3; d.happiness = 2;
      } else {
        lines = close
          ? ['ご主人様……わたくしも、同じ想いでございます。', 'そのお言葉を、ずっとお待ち申し上げておりました。……嬉しゅうございます。']
          : ['ま、まあ……ご主人様、急にそのような……。少し、考えるお時間をくださいませ。'];
        expr = 'shy'; d.heartbeat = 6; d.happiness = 3; d.love = close ? 2 : 1;
        mem = 'ご主人様に想いを告げていただいた';
      }
      break;
    case 'intimate':
      // 親密な誘いは暗示にとどめ、身分を問わず穏やかにかわす
      lines = slave
        ? ['ご主人様、どうかお戯れはそれくらいに……。お茶をお持ちいたしましょうか。']
        : close && c.emotion.intimacy >= 60
          ? ['……ご主人様、そのようなことは、どうか二人きりの時に。', 'まあ……。お顔が近うございます。……今日は、ここまででございます。']
          : ['ご、ご主人様！ そ、そのようなお戯れは……困ります。'];
      expr = slave ? 'worried' : 'surprise'; d.heartbeat = 2; d.stress = slave ? 3 : 1;
      break;
    case 'apology':
      lines = ['どうかお顔をお上げくださいませ、ご主人様。わたくしは何も気にしておりません。', 'ご主人様がお謝りになることなど、何一つございません。'];
      expr = 'smile'; d.trust = 1; d.stress = -2;
      break;
    case 'comfort':
      lines = ['お優しいお言葉、身に染みます。では、少しだけ休ませていただきます。', 'ご主人様にご心配いただけるなんて……それだけで疲れが消えてゆくようでございます。'];
      expr = 'smile'; d.stress = -5; d.fatigue = -3; d.trust = 2;
      mem = 'ご主人様に気遣っていただいた';
      break;
    case 'worryQ':
      lines = c.emotion.loneliness >= 60 || c.emotion.stress >= 60
        ? ['……お見通しでございましたか。実は、少し寂しく思っておりました。けれど、今こうしてお話しできて救われました。']
        : ['ご心配には及びません。ご主人様のお側にいられる毎日は、満ち足りております。'];
      expr = c.emotion.loneliness >= 60 ? 'worried' : 'smile'; d.loneliness = -6; d.trust = 2;
      break;
    case 'weather':
      lines = [`${se}の${band}らしい、良い空模様でございますね。`, `${calendar(s.clock.day).month}月は${p.flower}の頃でございます。季節の移ろいを、ご主人様と感じられて嬉しゅうございます。`];
      expr = 'smile';
      break;
    case 'freedom':
      if (slave) {
        lines = c.emotion.freedomWish >= 50
          ? ['……正直に申し上げてもよろしいでしょうか。いつか、自分の足で故郷の空を見たいと思うことがございます。', '自由……。そのお言葉を口にしていただけただけで、胸が熱うございます。']
          : ['わたくしは、今の暮らしを不幸とは思っておりません。けれど、お心遣いはありがたく存じます。'];
        expr = 'worried'; d.trust = 2;
      } else lines = ['ご主人様にいただいたこの自由、大切にいたします。', 'わたくしは自らの意思で、この館にお仕えしております。'];
      break;
    case 'aboutOther': {
      const o = other!;
      const jealous = c.emotion.jealousy >= 60 || c.personality.polyAcceptance < 30;
      lines = jealous
        ? [`${o.name}様のこと、でございますか……。ご主人様は、ずいぶんあの方を気にかけておいでなのですね。`]
        : [`${o.name}様は、${o.jobs[0]}として立派に務めておいでです。わたくしも見習わねばと思っております。`, `${o.name}様でしたら、先ほど${o.position.facility ? FACILITY_BY_ID[o.position.facility]?.name ?? 'お庭' : 'お庭'}のあたりでお見かけいたしました。`];
      expr = jealous ? 'angry' : 'smile';
      if (jealous) d.jealousy = 4;
      break;
    }
    case 'bye':
      lines = ['かしこまりました。またいつでもお声をおかけくださいませ。', `お名残惜しゅうございます。${band === '夜' || band === '深夜' ? 'どうか、良い夢を。' : 'お気をつけていってらっしゃいませ。'}`];
      expr = 'smile';
      break;
    case 'question':
      lines = ['申し訳ございません、ご主人様。わたくしにはお答えしかねるようでございます。もう少し詳しくお聞かせくださいませ。', 'まあ、難しいお尋ねでございますね……。少し考えさせてくださいませ。', 'ご主人様のお考えをお聞かせいただけますか？ わたくし、ご主人様のお話を伺うのが好きでございます。'];
      expr = 'normal';
      break;
    default:
      lines = ['左様でございますか。ご主人様のお話は、いつも興味深うございます。', 'はい、ご主人様。しかと承りました。', 'ふふ、ご主人様とお話ししていると、時が経つのを忘れてしまいます。', 'なるほど……。もっとお聞かせくださいませ。'];
      expr = 'normal'; d.loneliness = -1;
  }

  // 同じ返事を続けて繰り返さない
  const used = recent.get(c.id) ?? [];
  const fresh = lines.filter((l) => !used.includes(l));
  const notLast = lines.filter((l) => l !== used[used.length - 1]);
  const chosen = pick(fresh.length ? fresh : notLast.length ? notLast : lines, rnd);
  let body = chosen;
  if (!body.includes('ご主人様')) body = `ご主人様、${body}`;
  const open = pick(OPEN[v], rnd);
  if (open.includes('ご主人様')) body = body.replace(/^ご主人様、/, '');
  const warm = ['praiseLook', 'praiseWork', 'love', 'inviteWalk', 'inviteMeal', 'comfort'].includes(intent);
  const tail = warm && rnd() < 0.35 ? pick(CLOSE[v], rnd) : '';
  const text = `${open}${body}${tail}`;
  recent.set(c.id, [...used.slice(-5), chosen]);

  // 感情に反映（好感度は1日あたり+5まで）
  for (const [k, dv] of Object.entries(d) as [keyof Emotion, number][]) c.emotion[k] = clamp(c.emotion[k] + dv);
  const positive = ['praiseLook', 'praiseWork', 'comfort', 'inviteWalk', 'inviteMeal', 'love', 'likeQ', 'worryQ'].includes(intent);
  const capKey = `talkAff:${c.id}:${s.clock.day}`;
  const gained = (s.flags[capKey] as number) ?? 0;
  if (positive && gained < 5) { c.emotion.affection = clamp(c.emotion.affection + 1); s.flags[capKey] = gained + 1; }
  if (mem) remember(s, c, '会話', mem, 60, [intent]);
  return { text, intent, expr, delta: d };
}

/** テスト用：繰り返し防止の記録を消す */
export const resetTalkMemory = () => recent.clear();
