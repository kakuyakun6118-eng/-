// 決まった話題に当てはまらない入力への返事（オフライン）。
// 入力から取り出した語句を言い換えて受け止め、人物自身の好み・経験・技能・今日の出来事・館の噂から答えを組み立てる。
// 好き嫌いや経験は人物と話題から決まる値なので、同じことを尋ねれば同じ答えが返る。
import type { Character, Emotion, GameState, SkillId } from '../../core/types';
import { FACILITY_BY_ID } from '../../data/estate';
import type { ExprId } from '../assets/expressions';
import { season } from "../time/clock";
import { HARSH, TOPICS, VERBS, askedNoun, type Feeling, type Parsed, type Topic } from './understand';

export type FreePending = 'askWhy' | 'askMore' | 'askOpinion' | 'offerTea' | 'askWalk' | 'askLike' | 'askDay';
export interface FreeOut {
  lines: string[];
  expr: ExprId;
  ask?: { q: string; pending: FreePending };
  d: Partial<Emotion>;
  mem?: string;
  feel?: Feeling | null;
  noun?: string | null;
  why?: string; // 「なぜ？」と聞かれた時の理由
}

const strHash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619); return (h >>> 0) / 4294967295; };

type Stance = 'love' | 'like' | 'so' | 'dislike';
const SKILL_OF: Record<string, SkillId> = { music: 'instrument', dance: 'dance', cooking: 'cooking', poem: 'culture', book: 'culture', study: 'culture', game: 'culture', painting: 'culture', festival: 'sociability', tea: 'hospitality' };

/** 人物の、その話題への好き嫌い */
export function stance(c: Character, key: string, topic: Topic | null): Stance {
  const p = c.personal;
  const own = [p.food, p.flower, p.gem, p.hobby, p.favOutfit].join('／');
  const words = [key, topic?.name ?? ''].filter((w) => w.length >= 1);
  if (words.some((w) => own.includes(w.replace(/^お/, ''))) || (topic && topic.re.test(own))) return 'love';
  const sk = topic ? SKILL_OF[topic.id] : undefined;
  if (sk && c.skills[sk] >= 65) return 'love';
  if (topic?.id === 'bug' || topic?.id === 'ghost') return strHash(c.id + key) < 0.7 ? 'dislike' : 'so';
  const h = strHash(`${c.id}:${topic?.id ?? key}`);
  return h < 0.14 ? 'dislike' : h < 0.42 ? 'so' : h < 0.8 ? 'like' : 'love';
}

const pick = <T,>(a: T[], rnd: () => number) => a[Math.floor(rnd() * a.length) % a.length];

/** その日の行動についての一言 */
function activityLine(c: Character) {
  const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name ?? 'お庭' : 'お庭';
  const a = c.position.activity;
  const m: Record<string, string> = {
    職務: `${place}にて務めを果たしておりました。${c.jobs[0]}の仕事は、覚えることが尽きませぬ`,
    散歩: `${place}を少し歩いておりました。風が心地ようございました`,
    読書: '書物を読んでおりました。続きが気になって、つい夢中になってしまいます',
    舞踊の練習: '舞の稽古をしておりました。まだ思うように身体が動きませぬ',
    音楽の練習: '新しい調べを練習しておりました。指先が少し痛うございます',
    食事: '食事をいただいておりました。今日の汁物は、とても良いお味でございました',
    談笑: '皆と少しお喋りをしておりました。他愛もない話ばかりでございます',
    休息: '少し休ませていただいておりました。お恥ずかしいところを',
    入浴: '湯をいただいてまいりました。まだ少し髪が湿っておりまして',
    茶の支度: 'お茶の支度をしておりました。良い茶葉が入ったのでございます',
  };
  return m[a] ?? `${place}で、のんびり過ごしておりました`;
}

const OTHER_ACT: Record<string, string> = {
  就寝: 'お休みになっていらっしゃいました', 起床: 'お目覚めになったところでございました', 着替え: 'お召し替えの最中でございました', 食事: 'お食事をなさっていらっしゃいました',
  職務: 'お務めに励んでいらっしゃいました', 散歩: 'お散歩をなさっていらっしゃいました', 休息: 'ひと息ついていらっしゃいました', 読書: '書物をお読みになっていらっしゃいました',
  舞踊の練習: '舞のお稽古をなさっていらっしゃいました', 音楽の練習: '楽のお稽古をなさっていらっしゃいました', 入浴: '湯をお使いになっていらっしゃいました', 談笑: '皆さまとお喋りをなさっていらっしゃいました',
  随行: 'お供をなさっていらっしゃいました', 待機: 'お待ちになっていらっしゃいました', 茶の支度: 'お茶の支度をなさっていらっしゃいました',
};

/** 彼女のほうから話題を出す */
export function herTopic(s: GameState, c: Character, rnd: () => number, lastNoun: string | null): FreeOut {
  const se = season(s.clock.day);
  const others = s.order.filter((id) => id !== c.id);
  const o = s.characters[others[Math.floor(rnd() * others.length) % others.length]];
  const oPlace = o.position.facility ? FACILITY_BY_ID[o.position.facility]?.name ?? 'お庭' : 'お庭';
  const seasonal: Record<string, string> = { 春: '庭の花がほころび始めて、毎朝見に行くのが楽しみでございます', 夏: '夕暮れの風が、少しずつ涼しくなってまいりました', 秋: '木々が色づいて、お庭が錦のようでございます', 冬: '朝の冷え込みが厳しくなってまいりました。どうかお風邪など召されませぬよう' };
  const opts: FreeOut[] = [
    { lines: [`今日は、${activityLine(c)}。`], expr: 'smile', d: {}, ask: { q: 'ご主人様は、今日はいかがお過ごしでございましたか？', pending: 'askDay' } },
    { lines: [`そういえば、先ほど${o.name}様が${oPlace}で${o.position.activity === '移動中' ? 'どこかへ急いでいらっしゃいました' : `${OTHER_ACT[o.position.activity] ?? 'お過ごしでいらっしゃいました'}`}。`], expr: 'smile', d: {} },
    { lines: [`近頃、${c.personal.hobby}に夢中なのでございます。`], expr: 'shy', d: {}, ask: { q: 'ご主人様は、何か夢中になっていらっしゃることはございますか？', pending: 'askMore' } },
    { lines: [`${se}になって、${seasonal[se]}。`], expr: 'smile', d: {} },
  ];
  if (lastNoun) opts.push({ lines: [`先日お話しくださった${lastNoun}のこと、あれから時々思い出しております。`], expr: 'shy', d: {}, ask: { q: 'また、お聞かせくださいますか？', pending: 'askMore' } });
  return pick(opts, rnd);
}

const FEEL_REPLY: Record<Feeling, { lines: (c: Character) => string[]; expr: ExprId; ask?: FreePending; d: Partial<Emotion> }> = {
  sad: { lines: () => ['まあ……何か、お辛いことがおありだったのですか？ わたくしでよろしければ、お聞かせくださいませ。', 'ご主人様がそのようなお顔をなさると、わたくしも胸が痛みます。何がございましたか？'], expr: 'worried', ask: 'askWhy', d: { trust: 1 } },
  angry: { lines: () => ['ご主人様がそれほどお怒りになるなんて……よほどのことがおありだったのでございますね。', 'どうか、深く息をなさってくださいませ。何があったのか、お聞きしてもよろしゅうございますか？'], expr: 'worried', ask: 'askWhy', d: { stress: 1 } },
  bored: { lines: (c) => [`では、わたくしの${c.personal.hobby}にお付き合いくださいませんか？ 退屈はさせませぬ。`, '退屈でいらっしゃいますか？ でしたら、少しわたくしとお喋りしてくださいませ。'], expr: 'wink', ask: 'askWalk', d: { happiness: 1 } },
  anxious: { lines: () => ['大丈夫でございます。何があっても、わたくしどもはご主人様のお側におります。', 'ご不安なことがおありなのですね。おひとりで抱えずに、どうかお聞かせくださいませ。'], expr: 'worried', ask: 'askWhy', d: { trust: 2 } },
  excited: { lines: () => ['まあ、何をそんなに楽しみにしていらっしゃるのですか？ わたくしにも教えてくださいませ。'], expr: 'laugh', ask: 'askWhy', d: { happiness: 2 } },
  happy: { lines: () => ['何か良いことがおありだったのですね。ぜひお聞かせくださいませ。', 'ご主人様が嬉しそうだと、わたくしまで嬉しくなってしまいます。何がございましたか？'], expr: 'laugh', ask: 'askWhy', d: { happiness: 3 } },
  tired: { lines: () => ['お疲れさまでございます。どうか少しお休みになってくださいませ。'], expr: 'worried', ask: 'offerTea', d: { trust: 1 } },
  lonely: { lines: () => ['ご主人様……わたくしがおります。今宵は、どうかお話し相手をさせてくださいませ。', 'お寂しい時は、いつでもお呼びくださいませ。すぐに参ります。'], expr: 'shy', d: { loneliness: -3, heartbeat: 2 } },
  hungry: { lines: (c) => [`すぐに何かお持ちいたしましょうか？ ${c.personal.food}でしたら、ご用意できます。`], expr: 'smile', ask: 'offerTea', d: {} },
  weary: { lines: () => ['まあ、そのような日もございます。少しだけ、わたくしとお茶で一息つかれてはいかがでございますか？', 'ふふ、ご主人様にもそのような時がおありなのですね。少し休まれてから、また始めればよろしゅうございます。'], expr: 'smile', ask: 'offerTea', d: { trust: 1 } },
  sleepless: { lines: () => ['まあ、眠れなかったのでございますか。何か、気がかりなことでもおありでしたか？', '昨夜はお休みになれなかったのですね……。今夜は、よく眠れるお茶をお持ちいたしましょうか？'], expr: 'worried', ask: 'askWhy', d: { trust: 1 } },
  busy: { lines: () => ['お忙しい中、お声をかけてくださってありがとうございます。どうかご無理なさいませぬよう。'], expr: 'worried', d: { trust: 1 } },
};

const WHY_REPLY: Record<Feeling, string[]> = {
  sad: ['そのようなことが……。お話しくださって、ありがとうございます。少しでもお心が軽くなりますように。', 'それはお辛うございましたね。今夜は、温かいものを召し上がって、ゆっくりお休みくださいませ。'],
  angry: ['それは……ご主人様がお怒りになるのも無理はございません。けれど、どうかお心を痛めすぎませぬよう。'],
  anxious: ['そうでございましたか。ご主人様なら、きっと大丈夫でございます。わたくしは信じております。'],
  excited: ['まあ、素敵！ わたくしも、その日が来るのが楽しみになってまいりました。'],
  happy: ['まあ、それは本当にようございました！ わたくしまで嬉しくなってしまいます。'],
  bored: ['ふふ、では少しでも退屈しのぎになりますよう、わたくしも頑張ります。'],
  tired: ['そうでございましたか。今夜は早めにお休みくださいませ。'],
  lonely: ['お話しくださってありがとうございます。わたくしは、ずっとお側におります。'],
  hungry: ['すぐにご用意いたします。'],
  busy: ['どうか、ご無理だけはなさいませぬよう。'],
  weary: ['ふふ、では少しだけ、わたくしにお付き合いくださいませ。'],
  sleepless: ['そうでございましたか……。今夜は、ぐっすりお休みになれますように。眠りにつくまで、お側におりましょうか？'],
};

/** 「〜を〜したのですね」：ご主人様の行いを尊敬語で言い換える */
export function reflect(p: Parsed): string | null {
  const v = VERBS.find((x) => x.id === p.verb);
  if (!v || !p.tense) return null;
  const base = p.tense === 'past' || p.tense === 'now' ? v.past : p.tense === 'want' ? v.want : v.plan;
  const needsNoun = /^(を|と|に)/.test(base);
  if (needsNoun && !p.noun) return null;
  if (p.particle === 'と' && p.noun && /^を/.test(base)) return `${p.noun}とご一緒に、${base.slice(1)}`;
  if (v.id === 'go' || v.id === 'come') return `${p.noun ? `${p.noun}へ` : ''}${base}`;
  if (!needsNoun) return `${p.noun && v.id !== 'hunt' && v.id !== 'fish' && v.id !== 'sleep' ? `${p.noun}で` : ''}${base}`;
  return `${p.noun}${base}`;
}


/** 彼女の身の上・暮らし・気持ちへの問い（家族・予定・食事・眠り・会いたいか など） */
export function aboutHer(s: GameState, c: Character, p: Parsed, lastNoun: string | null): FreeOut | null {
  const t = p.t;
  const slave = c.legalStatus === '奴隷';
  const per = c.personal;
  const hobby = per.hobby.split(/[と、・]/)[0];
  const h = (k: string) => strHash(`${c.id}:${k}`);
  const famKind = Math.floor(h('family') * 3);
  const morning = /^(おはよ)/.test(t) ? 'おはようございます、ご主人様。' : '';
  // 「お前のことをもっと知りたい」
  if (/(お前|おまえ|君|きみ|そなた|あなた)の?こと(を|が)?(もっと|よく)?(知りたい|教えて|聞かせて|聞きたい)/.test(t)) {
    return { lines: [`まあ……わたくしのことを、でございますか？ 嬉しゅうございます。${c.origin}の生まれで、${hobby}が何よりの楽しみでございます。好きな花は${per.flower}で……ふふ、何からお話しいたしましょう。`, `そのように仰っていただけるなんて……。何なりとお尋ねくださいませ。わたくしも、ご主人様のことをもっと知りとうございます。`], expr: 'shy', d: { trust: 2, heartbeat: slave ? 0 : 2, loneliness: -2 }, ask: { q: 'ご主人様は、わたくしの何をお知りになりとうございますか？', pending: 'askMore' }, mem: 'ご主人様が、わたくしのことを知りたいと仰ってくださった' };
  }
  if (!p.question) return null;
  // 「お前も来るか」：ご主人様のお出かけへのお誘い
  if (/(お前|君|そなた)?も?(一緒に)?(来る|来ない|行く|行かない|ついて来|付いて来)(か|かい|の)？?$/.test(t)) {
    const where = lastNoun ? `${lastNoun}に、` : '';
    return { lines: [`${where}わたくしもお供してよろしいのでございますか？ まあ、嬉しゅうございます。喜んでご一緒いたします。`, `はい、ぜひ。${where ? `${lastNoun}のこと、` : ''}道中のお話を楽しみにしております。`], expr: 'laugh', d: { happiness: 3, loneliness: -3 }, mem: 'ご主人様にお供を許していただいた' };
  }
  // 何を考えている
  if (/(何|なに)を?(考えて|思って)(いる|る|いた|た)/.test(t)) {
    const close = !slave && c.emotion.affection >= 50;
    return { lines: close ? ['……ご主人様のことを、でございます。なんて、申し上げたら笑われてしまいますでしょうか。', `${hobby}のことを少し……。いえ、本当はご主人様のことを考えておりました。`] : [`今夜の${per.food}のことを、少し……。ふふ、食いしん坊でお恥ずかしゅうございます。`, `${c.origin}の空のことを、思い出しておりました。`], expr: 'shy', d: { heartbeat: close ? 2 : 0 } };
  }
  // 「傘はあるか」：物があるかどうか
  const has = t.match(/^(.{1,8}?)(は|って)(ある|あります|あるかい)(か|の)？?$/);
  if (has && !/(こと|時間|暇|予定)/.test(has[1])) return { lines: [`${has[1]}でございますね。すぐにお持ちいたします。少々お待ちくださいませ。`, `はい、ございます。${has[1]}でしたら、すぐにご用意いたします。`], expr: 'smile', d: {}, noun: has[1] };
  // よく眠れたか
  if (/眠れ(た|ました|ている|てる)|よく(寝|休)め|ぐっすり/.test(t)) {
    const tired = c.emotion.fatigue >= 65 || c.emotion.stress >= 65;
    return { lines: [tired ? `${morning}お気遣いありがとうございます。実は少し寝つけなかったのですが……お声を聞いたら目が覚めました。` : `${morning}はい、おかげさまでぐっすりと休ませていただきました。`], expr: tired ? 'sleepy' : 'smile', d: { trust: 1, loneliness: -1 }, ask: { q: 'ご主人様は、よくお休みになれましたか？', pending: 'askMore' }, feel: null };
  }
  // 食事は済ませたか
  if (/(朝食|朝ご飯|朝飯|昼食|昼ご飯|昼飯|夕食|夕餉|晩ご飯|ご飯|飯|食事)(は|を)?(もう)?(済ませ|済んだ|すませ|すんだ|食べた|とった|取った|摂った|いただいた)/.test(t)) {
    const se = season(s.clock.day);
    const dish: Record<string, string> = { 春: '菜の花のお浸し', 夏: '冷やした瓜', 秋: '焼き栗', 冬: '温かい粥' };
    return { lines: [`はい、先ほどいただきました。${dish[se]}が美味しゅうございました。`, 'はい、皆さまとご一緒に済ませました。お気遣い、ありがとうございます。'], expr: 'smile', d: { trust: 1 }, ask: { q: 'ご主人様は、もうお済みでございますか？', pending: 'offerTea' }, noun: '食事' };
  }
  // 今日の予定
  if (/(予定|つもり)|(今日|明日|今夜|午後|これから|このあと|この後)は?(何を|なにを|どう)(する|して過ごす|過ごす|しよう)/.test(t)) {
    const when = /明日/.test(t) ? '明日' : /今夜/.test(t) ? '今夜' : 'このあと';
    const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name : null;
    const plans = [`${when}は、${place ? `${place}でのお務めを済ませて、それから` : ''}${hobby}の続きをしようと思っております`, `${when}は、${per.flower}の手入れをして、少し${hobby}をする予定でございます`];
    return { lines: [`${plans[Math.floor(h('plan' + s.clock.day) * 2)]}。もちろん、ご主人様のお呼びがあれば、何をおいても参ります。`], expr: 'smile', d: {}, ask: { q: 'ご主人様のご予定は、いかがでございますか？', pending: 'askDay' }, noun: hobby };
  }
  // 家族
  if (/(家族|両親|親御|兄弟|姉妹|兄|姉|弟|妹|母|父|お袋|親父|親は)/.test(t) && !/(俺|私|わし|僕)の/.test(t)) {
    const kind = famKind;
    const L = [
      [`はい、${c.origin}に母と妹がおります。もう長いこと会えておりませんが……便りが届くのを、楽しみにしております。`, 'いつか、ご主人様のことを母に話して聞かせとうございます。'],
      [`父と母は、わたくしが幼い頃に亡くなりまして……。けれど、${c.origin}の村の皆が、家族のように育ててくれました。`, '今は、この館の皆さまが家族のようなものでございます。'],
      [`${c.origin}に、年の離れた兄がおります。不器用ですが、優しい兄でございます。`, '兄が今のわたくしを見たら、きっと驚くと思います。'],
    ][kind];
    return { lines: [L.join('')], expr: kind === 1 ? 'worried' : 'smile', d: { trust: 2, loneliness: -1 }, noun: '家族', why: kind === 1 ? '流行り病でございました。……もう、昔のことでございます。' : 'ずいぶん遠くまで来てしまいましたので。' , mem: 'ご主人様に家族のことをお話しした' };
  }
  // 苦しくないか・痛くないか
  if (/(苦しく|痛く|つらく|辛く|重く|窮屈|寒く|暑く)(は)?(ない|ありません)/.test(t)) {
    if (/首輪/.test(t) && slave) return { lines: ['……慣れてはおりますが、正直に申し上げますと、少し重うございます。お尋ねくださって、ありがとうございます。'], expr: 'worried', d: { trust: 3 }, mem: 'ご主人様が首輪のことを気遣ってくださった' };
    return { lines: ['お気遣いありがとうございます。わたくしは大丈夫でございます。', 'はい、ご心配には及びません。ご主人様のお優しさが、何よりの薬でございます。'], expr: 'smile', d: { trust: 2 } };
  }
  // 自由になったら
  if (/(自由|解放)(に|の身に)?(なったら|されたら|になれたら|になれば)/.test(t)) {
    const dreams = [`まず、${c.origin}へ帰って、家族の顔を見とうございます`, `${hobby}を、心ゆくまで学んでみとうございます`, `自分の足で、見たことのない町を歩いてみとうございます`];
    const d0 = famKind === 1 ? `${c.origin}へ帰って、両親の眠る丘に花を手向けとうございます` : dreams[Math.floor(h('dream') * 3)];
    return slave
      ? { lines: [`……考えたこともございませんでした。いえ、本当は、ございます。${d0}。……それから、もしお許しいただけるなら、またこの館を訪ねとうございます。`], expr: 'shy', d: { trust: 3, freedomWish: 2 }, noun: '自由', why: '夢見るだけなら、誰にも咎められませんので……。' }
      : { lines: [`わたくしはもう自由の身でございますが……そうでございますね、${d0}。けれど、帰る場所はこの館だと思っております。`], expr: 'smile', d: { trust: 1 } };
  }
  // 会いたいか・寂しかったか
  if (/(会いたい|逢いたい|会いたかった|寂しかった|さみしかった|待っていた|待ってた)(か|の)/.test(t) || /^(会いたい|寂しかった|さみしかった)？?$/.test(t)) {
    if (lastNoun === '家族' && famKind === 1) return { lines: ['……叶わぬことと分かっていても、時々、夢に見ます。目が覚めると、少しだけ寂しゅうございます。'], expr: 'worried', d: { trust: 2 } };
    if (lastNoun === '家族') return { lines: ['……はい。とても。けれど、今は泣き言を申しません。いつか、きっと会えると信じております。'], expr: 'worried', d: { trust: 2 } };
    const close = !slave && c.emotion.affection >= 50;
    return close
      ? { lines: ['……はい。ご主人様のお顔を、ずっとお待ち申し上げておりました。', 'もう、意地悪なお尋ねでございます。……会いとうございましたよ。'], expr: 'shy', d: { heartbeat: 3, loneliness: -4 } }
      : { lines: ['ご主人様にお声をかけていただけるのは、嬉しゅうございます。', 'はい。お話しできる時を、楽しみにしておりました。'], expr: 'smile', d: { loneliness: -3 } };
  }
  return null;
}

export interface FreeCtx { s: GameState; c: Character; p: Parsed; rnd: () => number; pending: string | null; feel: Feeling | null; lastNoun: string | null; prevVerb?: string | null }

export function freeTalk({ s, c, p, rnd, pending, feel, lastNoun, prevVerb }: FreeCtx): FreeOut | null {
  const t = p.t;
  const slave = c.legalStatus === '奴隷';
  // 荒い言葉には、怯えずに丁寧にたしなめる（服従として受け入れない）
  if (HARSH.test(t)) return { lines: ['ご主人様……どうか、そのように恐ろしいことを仰らないでくださいませ。', 'お心が荒れていらっしゃるのですね。少しお茶でもいかがでございますか。'], expr: 'worried', d: { stress: 4, trust: -1 }, ask: { q: '', pending: 'offerTea' } };
  if (p.silent) return { lines: ['……ご主人様？ いかがなさいましたか？', '何も仰らなくても、お側におります。'], expr: 'worried', d: { loneliness: -1 } };
  if (p.laugh && !p.question) return { lines: ['ふふっ……ご主人様が笑っていらっしゃると、わたくしも嬉しゅうございます。', 'まあ、ご主人様ったら……。ふふ、楽しゅうございます。'], expr: 'laugh', d: { happiness: 2 } };

  if (/(楽になった|気が晴れ|元気が出た|救われ|ほっとした|すっきりした)/.test(t)) return { lines: ['お役に立てたのでしたら、何よりでございます。いつでも、わたくしにお話しくださいませ。', 'まあ……そう仰っていただけて、わたくしのほうが救われる思いでございます。'], expr: 'smile', d: { trust: 3, happiness: 2 }, feel: null, mem: 'ご主人様のお心を少し軽くできた' };
  // 「どの季節がお好きですか」への答え（「俺は冬だな」）
  const FAVS = ['季節', '色', '場所', '動物', '時間', '言葉', '歌', '曲', '天気', '遊び', '料理', '飲み物'];
  if (pending === 'askMore' && lastNoun && FAVS.includes(lastNoun) && !p.question && !/(好きな|お前|君|そなた)/.test(t)) {
    const ans = t.replace(/^(そうだな|うーん|ああ|俺は|私は|わしは|僕は|俺も|私も|やはり|やっぱり)[、,]?/g, '').replace(/^(俺|私|わし|僕)は/, '').replace(/(が好きだ?|が好き|だな|だね|だよ|かな|だ|です|である)?[。！]*$/, '');
    const mine = s.flags[`herFav:${c.id}`];
    if (ans && ans.length <= 10 && typeof mine === 'string' && mine.startsWith(ans)) return { lines: [`まあ、ご主人様も${ans}でございますか！ お揃いだなんて、嬉しゅうございます。`], expr: 'laugh', d: { trust: 1, happiness: 3 }, mem: `ご主人様と好きな${lastNoun}が同じだった`, noun: ans };
    if (ans && ans.length <= 10) return { lines: [`${ans}でございますか。ふふ、ご主人様らしゅうございます。`, `まあ、${ans}！ では、${ans}にちなんだものを、いつかご用意いたします。`], expr: 'smile', d: { trust: 1, happiness: 1 }, mem: `ご主人様のお好きな${lastNoun}は${ans}だと知った`, noun: ans };
  }
  // 好きな季節・色・場所 など
  const fq = p.question || /^(お前の|君の|そなたの)?好きな.{1,4}(は|って)？?$/.test(t) ? t.match(/好きな(季節|色|場所|動物|時間|言葉|歌|曲|天気|遊び|料理|飲み物)/) : null;
  if (fq) {
    const per = c.personal;
    const h = strHash(`${c.id}:fav:${fq[1]}`);
    const color = per.favOutfit.match(/(紅|赤|桃色|白|青|藍|緑|翡翠|金|黒|紫|黄|水色|萌黄|朱)/)?.[1];
    const A: Record<string, string> = {
      季節: ['春でございます。花が咲き誇って、館じゅうが明るくなるのでございます', '夏でございます。夕涼みの風が、何より心地ようございます', '秋でございます。澄んだ夜空の月が、いちばん美しゅうございます', '冬でございます。一面の雪景色は、息をのむほどでございます'][Math.floor(h * 4)],
      色: `${color ?? ['白', '紅', '藍', '翡翠色'][Math.floor(h * 4)]}でございます。身につけると、背筋が伸びる心地がいたします`,
      場所: `${['お庭の池のほとり', '回廊の陽だまり', '書斎の窓辺', '湯殿へ続く小径'][Math.floor(h * 4)]}でございます。ひとりでぼんやりするのに、ちょうど良いのでございます`,
      動物: `${['猫', '小鳥', '馬', '兎'][Math.floor(h * 4)]}でございます。見ているだけで、心が和みます`,
      時間: `${['夜明け前の静かな時', '夕暮れ時', '月の出る頃', '昼下がり'][Math.floor(h * 4)]}でございます`,
      言葉: '「ありがとう」でございます。ご主人様に仰っていただくと、何よりも嬉しゅうございます',
      歌: `${c.origin}の古い子守歌でございます`, 曲: `${c.origin}の古い調べでございます`,
      天気: `${['晴れた日', '小雨の日', '雪の日', '風の強い日'][Math.floor(h * 4)]}でございます`,
      遊び: `${['双六', '花合わせ', '貝合わせ', 'なぞなぞ'][Math.floor(h * 4)]}でございます。負けず嫌いなもので、つい熱くなってしまいます`,
      料理: `${per.food}でございます`, 飲み物: `${['香りの高いお茶', '果実の甘いお酒', '温めた乳', '花の蜜湯'][Math.floor(h * 4)]}でございます`,
    };
    s.flags[`herFav:${c.id}`] = A[fq[1]];
    return { lines: [`わたくしの好きな${fq[1]}、でございますか？ ${A[fq[1]]}。`], expr: 'smile', d: { trust: 1 }, ask: { q: `ご主人様は、どの${fq[1]}がお好きでいらっしゃいますか？`, pending: 'askMore' }, noun: fq[1] };
  }
  // 献立
  if (/(夕食|夕餉|晩餐|昼食|朝食|献立|ご飯|晩ご飯)(は|って)?(何|なに)/.test(t)) {
    const se = season(s.clock.day);
    const dish: Record<string, string> = { 春: '筍の炊き込みご飯と、春野菜の吸い物', 夏: '冷やした麺と、川魚の塩焼き', 秋: '茸の土瓶蒸しと、栗のおこわ', 冬: '羊肉の煮込みと、温かな粥' };
    return { lines: [`今宵は、${dish[se]}と伺っております。厨房の皆が、腕によりをかけておりました。`], expr: 'smile', d: {}, noun: '夕餉' };
  }
  // 他の女性たちとの仲
  if (p.question && /(他の|皆と|みんなと|娘たち|女たち|仲良く|仲間|友達)/.test(t)) {
    const others = s.order.filter((id) => id !== c.id);
    const o = s.characters[others[Math.floor(strHash(c.id + 'friend') * others.length)]];
    return c.emotion.jealousy >= 60
      ? { lines: ['……ええ、まあ。皆さま、ご主人様のお目に留まろうと必死でございますから。', `仲良く、でございますか。……${o.name}様とは、時々お喋りをいたします。`], expr: 'angry', d: {} }
      : { lines: [`はい、皆さまには良くしていただいております。特に${o.name}様とは、よくお喋りをいたします。`, `ええ。${o.name}様には、何かと助けていただいております。`], expr: 'smile', d: {} };
  }
  // 相談・判断を求められた時
  if (p.question && /(どうする|どうしたら|どうすれば|べきか|ようか$|いくか$)/.test(t)) {
    if (p.subject === 'you' || /^(お前|君|そなた|あなた)なら/.test(t)) return { lines: ['わたくしでしたら……まずは、ご主人様のお考えを伺います。……ふふ、ずるい答えでございましたか？', 'わたくしでしたら、少し時間を置いてから考えます。焦ってよいことは、ひとつもございませんので。'], expr: 'wink', d: {} };
    return { lines: [`${p.topic?.cat === 'sky' ? '空模様が気になりますので、' : ''}念のため、そうなさるのがよろしいかと存じます。もちろん、ご主人様のお心のままに。`, 'わたくしでしたら、そういたします。けれど、最後はご主人様のお決めになることでございます。'], expr: 'smile', d: {} };
  }
  // 当ててみろ
  if (p.question && /と思う/.test(t) && p.qtype === 'who') {
    return lastNoun && /手紙|文/.test(lastNoun)
      ? { lines: ['まあ……もしや、わたくしに、でございますか？ ……なんて、自惚れが過ぎましたでしょうか。'], expr: 'shy', d: { heartbeat: 3 } }
      : { lines: ['さあ……わたくしには見当もつきませぬ。どうか、教えてくださいませ。'], expr: 'smile', d: {} };
  }
  if (/(内緒|秘密|教えない|言わない|教えぬ)/.test(t) && !p.question) return { lines: ['まあ、ご主人様のいじわる……。いつか、きっと教えてくださいませね。', 'ふふ、そう仰られると、ますます気になってしまいます。'], expr: 'wink', d: { heartbeat: 1 } };
  if (p.feeling === 'excited' && lastNoun && !p.question) return { lines: [`ふふ、${lastNoun}のこと、きっとご満足いただけると存じます。`], expr: 'laugh', d: { happiness: 2 } };
  if (p.brag) return { lines: ['はい、本当にお見事でございます！ さすがはご主人様でございます。', 'ええ、とても。ご主人様のそういうところ、わたくしは尊敬しております。'], expr: 'laugh', d: { happiness: 2, trust: 1 } };
  if (p.invite && !p.question) {
    const nn = p.noun && !/^(見|聞き?|食べ|飲み|会い|遊び|行き|話し)$/.test(p.noun) ? p.noun : null;
    const what = nn ? `${nn}をご一緒に、` : p.topic ? `${p.topic.name}をご一緒に、` : lastNoun && TOPICS.some((x) => ['place', 'nature', 'sky'].includes(x.cat) && x.re.test(lastNoun)) ? `${lastNoun}へ、ご一緒に、` : 'ご一緒に、';
    return { lines: [`${what}でございますか？ まあ、嬉しゅうございます。喜んでお供いたします。`, `わたくしでよろしければ、ぜひ。今から楽しみでなりませぬ。`], expr: 'laugh', d: { happiness: 3, loneliness: -3 }, mem: 'ご主人様にお誘いいただいた' };
  }
  // 「釣りをした」→「大きな魚が釣れた」：同じ話の続きには、続きとして驚く
  if (prevVerb && p.verb === prevVerb && p.noun && !p.question) {
    return { lines: [`まあ、${p.noun}が？ それはお見事でございます！`, `${p.noun}でございますか！ ぜひ、わたくしも拝見しとうございました。`], expr: 'surprise', d: { happiness: 2 }, noun: p.noun };
  }
  // 「なぜ／何があった」への答え
  if (pending === 'askWhy' && feel && !p.question && (!p.verb || p.event || p.feeling || p.negative || p.noun === null)) {
    const r = reflect(p);
    return { lines: WHY_REPLY[feel].map((l) => (r ? `${r}。${l}` : l)), expr: feel === 'happy' || feel === 'excited' ? 'laugh' : 'worried', d: { trust: 2, loneliness: -2 }, mem: `ご主人様が胸の内を打ち明けてくださった`, feel: null };
  }

  // ご主人様の気持ち（「喧嘩をしてしまった」のような出来事からも汲み取る）
  const felt: Feeling | null = p.feeling ?? (p.event === 'bad' ? 'sad' : p.event === 'good' ? 'happy' : null);
  if (felt && !p.question && p.subject !== 'you') {
    const f = FEEL_REPLY[felt];
    const r = reflect(p);
    const lines = f.lines(c).map((l) => (r && felt !== 'tired' ? `${r}。${l.replace(/^まあ……/, '')}` : l));
    return { lines, expr: f.expr, d: f.d, ask: f.ask ? { q: '', pending: f.ask } : undefined, feel: felt, noun: p.noun };
  }

  // 彼女自身への問い
  if (p.question && p.qtype) {
    const key = askedNoun(t) ?? p.topic?.name ?? p.noun ?? '';
    const topic = p.topic ?? (key ? TOPICS.find((x) => x.re.test(key)) ?? null : null);
    const name = topic?.name ?? key;
    switch (p.qtype) {
      case 'like': case 'dislike': case 'opinion': {
        if (!name) {
          if (p.qtype !== 'opinion') break;
          return { lines: [`近頃は、${activityLine(c)}。穏やかな毎日でございます。`], expr: 'smile', d: {}, ask: { q: 'ご主人様は、お変わりございませんか？', pending: 'askMore' } };
        }
        const st = stance(c, key || name, topic);
        if (/(どんな|何の|どの)/.test(t) && p.qtype === 'like') {
          const per = c.personal;
          const fav: Record<string, string> = { book: '旅の物語や、遠い国の詩集', music: `${c.origin}の古い調べ`, flower: per.flower, food: per.food, sweets: per.food, fruit: per.food, clothes: per.favOutfit, gem: per.gem, sake: '甘い果実のお酒', tea: '香りの高いお茶', dance: '季節を舞う、ゆったりとした舞', poem: '恋を詠んだ古い歌', painting: '花鳥を描いたもの', animal: '小さくて温かいもの' };
          const f = (topic && fav[topic.id]) ?? (topic ? fav[topic.cat] : undefined);
          return { lines: [f ? `${f}が好きでございます。${topic?.note && !/好き/.test(topic.note) ? `${topic.note}。` : ''}` : `どれも好きでございますが……強いて申し上げるなら、${per.hobby}にまつわるものでございます。`], expr: 'smile', d: { trust: 1 }, noun: name, why: topic?.note ? `${topic.note}。それで、自然と好きになったのでございます。` : undefined };
        }
        const note = topic?.note ? `${topic.note}。` : '';
        const L: Record<Stance, string[]> = {
          love: [`${name}でございますか？ 大好きでございます。${note}`, `はい、とても好きでございます。${note}ご主人様に覚えていただけたら嬉しゅうございます。`],
          like: [`はい、好きでございます。${note}`, `${name}は好きでございますよ。${note}`],
          so: [`嫌いではございませんが……実は、あまり詳しくないのでございます。`, `${name}でございますか。正直に申し上げますと、よく存じませぬ。`],
          dislike: [`実は……${name}は少々苦手でございます。お恥ずかしい限りでございます。`, `${name}は……その、少し苦手でございます。ご主人様には、内緒にしておきとうございました。`],
        };
        const out: FreeOut = { lines: L[st], expr: st === 'love' ? 'laugh' : st === 'dislike' ? 'shy' : 'smile', d: { trust: 1 }, noun: name,
          why: st === 'dislike' ? `幼い頃に、${name}で少し怖い思いをしたことがございまして……。` : st === 'so' ? '触れる機会があまりなかったのでございます。' : `${topic?.note ?? `${name}のことを思うと、心が和むのでございます`}。それで、すっかり好きになってしまいました。` };
        if (st === 'so' || st === 'love') out.ask = { q: `ご主人様は、${name}はお好きでいらっしゃいますか？`, pending: 'askOpinion' };
        return out;
      }
      case 'experience': {
        if (!name) break;
        const yes = strHash(`${c.id}:exp:${topic?.id ?? key}`) < 0.55;
        return yes
          ? { lines: [`はい、${c.origin}にいた頃に。${topic?.note ? `${topic.note}。` : '今でもよく覚えております。'}`], expr: 'smile', d: {}, ask: { q: 'ご主人様は、いかがでございますか？', pending: 'askMore' }, noun: name }
          : { lines: [`いいえ、まだ一度もございません。いつか、ご主人様とご一緒できましたら嬉しゅうございます。`], expr: 'shy', d: { heartbeat: 1 }, noun: name };
      }
      case 'can': {
        const sk = topic ? SKILL_OF[topic.id] : /歌/.test(t) ? 'song' : /料理/.test(t) ? 'cooking' : undefined;
        const v = sk ? c.skills[sk] : Math.round(strHash(`${c.id}:can:${key}`) * 80);
        const what = name || 'それ';
        return v >= 60 ? { lines: [`${what}でしたら、少しばかり自信がございます。いつかご主人様にお見せしとうございます。`], expr: 'smile', d: { selfEsteem: 1 }, why: '幼い頃から、毎日欠かさず稽古してまいりましたので。' }
          : v >= 35 ? { lines: [`${what}は、人並みには……。もっと上手になれるよう、励んでおります。`], expr: 'shy', d: {}, why: '始めたのが遅うございましたので、まだまだなのでございます。' }
          : { lines: [`お恥ずかしながら、${what}は不得手でございます。けれど、ご主人様がお望みなら練習いたします。`], expr: 'shy', d: {}, why: '習う機会が、なかなかございませんでしたので……。' };
      }
      case 'want': {
        if (/(欲しい|ほしい)/.test(t)) return { lines: [`欲しいもの、でございますか……。ご主人様がお側にいてくださるだけで十分でございます。……強いて申し上げるなら、${c.personal.flower}を一輪いただけましたら、嬉しゅうございます。`, `${c.personal.gem}の小さな飾りを、いつか……。いえ、聞き流してくださいませ。`], expr: 'shy', d: { heartbeat: 1 } };
        return { lines: [`したいこと……。そうでございますね、ご主人様と${c.personal.hobby.split(/[と、・]/)[0]}をご一緒できたら、と思います。`], expr: 'shy', d: {} };
      }
      case 'whatDoing':
        if (topic) return { lines: [`${topic.name}の日は、${c.personal.hobby.split(/[と、・]/)[0]}をして過ごすことが多うございます。${topic.note}。`], expr: 'smile', d: {}, ask: { q: 'ご主人様は、いかがお過ごしでございますか？', pending: 'askMore' } };
        return { lines: [`${activityLine(c)}。`], expr: 'smile', d: {} };
      case 'recent': {
        const m = [...c.memory.longTerm].reverse().find((x) => x.kind !== '挨拶');
        return { lines: [m ? `近頃は……${m.text.replace(/^ご主人様に/, 'ご主人様に')}ことが、いちばん嬉しい出来事でございました。` : `近頃は、${activityLine(c)}。穏やかな毎日でございます。`], expr: 'smile', d: {} };
      }
      case 'how': case 'what': case 'yn': {
        const HABIT = ['read', 'eat', 'drink', 'see', 'listen', 'make', 'play', 'ride', 'practice', 'write', 'walk', 'cook', 'fish', 'hunt', 'bathe'];
        if (p.verb && HABIT.includes(p.verb) && p.subject !== 'me' && p.tense !== 'past' && p.tense !== 'plan' && p.tense !== 'want') {
          const HUMBLE: Record<string, string> = { read: '読ませていただいております', eat: 'いただいております', drink: 'いただいております', see: '拝見しております', listen: '聴いております', make: '作っております', play: '嗜んでおります', ride: '乗せていただいたことがございます', practice: '稽古しております', write: '書いております', walk: '歩いております', cook: '作っております' };
          const st = stance(c, p.noun ?? topic?.name ?? '', topic);
          const h = HUMBLE[p.verb] ?? 'いたしております';
          return st === 'love' || st === 'like'
            ? { lines: [`はい、時々${h}。${topic?.note ? `${topic.note}。` : ''}`], expr: 'smile', d: {}, ask: topic ? { q: `ご主人様も、${topic.name}はお好きでいらっしゃいますか？`, pending: 'askOpinion' } : undefined, noun: topic?.name ?? p.noun }
            : { lines: ['いいえ、あまり……。けれど、ご主人様がお好きでしたら、わたくしも覚えてみとうございます。'], expr: 'shy', d: {}, noun: topic?.name ?? p.noun };
        }
        if (topic) return { lines: [`${topic.name}でございますか。${topic.note}。`], expr: 'smile', d: {}, ask: { q: `ご主人様は、${topic.name}はお好きでいらっしゃいますか？`, pending: 'askOpinion' }, noun: topic.name };
        break;
      }
      default: break;
    }
  }

  // ご主人様の行い（〜に行った・〜を食べたい など）
  const r = !p.question ? reflect(p) : null;
  if (r) {
    const v = VERBS.find((x) => x.id === p.verb)!;
    const topic = p.topic;
    const st = topic ? stance(c, p.noun ?? topic.name, topic) : null;
    const comment = st === 'love' ? `${topic!.name}、わたくしも大好きでございます。`
      : st === 'dislike' ? 'わたくしは少々苦手なのですが……ご主人様がお楽しみになれたのなら、何よりでございます。'
      : topic ? `${topic.note}。` : '';
    const again = lastNoun && p.noun && lastNoun === p.noun ? `以前も${p.noun}のお話をしてくださいましたね。` : '';
    if (p.tense === 'want') {
      const offer = p.verb === 'eat' || p.verb === 'drink' ? '厨房に申し伝えてまいりましょうか？' : 'よろしければ、わたくしもお供させてくださいませ。';
      return { lines: [`${again}${r}。${comment}${offer}`], expr: 'smile', d: { happiness: 1 }, ask: { q: '', pending: p.verb === 'eat' || p.verb === 'drink' ? 'offerTea' : 'askWalk' }, noun: p.noun };
    }
    if (p.tense === 'plan') return { lines: [`${again}${r}。${comment}どうかお気をつけて。お戻りになったら、お話を聞かせてくださいませ。`], expr: 'smile', d: {}, noun: p.noun, mem: p.noun ? `ご主人様が${p.noun}のご予定を話してくださった` : undefined };
    return {
      lines: [`${again}${r}。${comment}`, `まあ、${r.replace(/のでございますね$/, 'のでございますか')}。${comment}`],
      expr: st === 'love' ? 'laugh' : 'smile', d: { loneliness: -2, trust: 1 },
      ask: v.ask ? { q: v.ask, pending: 'askMore' } : undefined, noun: p.noun,
      mem: p.noun ? `ご主人様が${p.noun}のお話をしてくださった` : undefined,
    };
  }

  // お願い（命令ではなく、穏当な頼みごと）
  if (p.request) return { lines: [slave ? 'かしこまりました、ご主人様。わたくしにできることでしたら。' : 'はい、喜んで。わたくしにできることでしたら、何なりと。'], expr: 'smile', d: {} };

  // 「庭の薔薇が咲いていたぞ」：見聞きしたことの知らせ
  if (p.topic && !p.question && /(咲いて|咲いた|咲き始|降って|降った|積もって|実って|鳴いて|飛んで|泳いで|来ていた|出ていた|見えた|見かけた|あったぞ|あったよ|いたぞ|いたよ|ていたぞ|ていたよ|てたぞ|てたよ)/.test(t)) {
    const st = stance(c, p.topic.name, p.topic);
    const w = t.match(p.topic.re)?.[0] ?? p.topic.name;
    return { lines: [`まあ、${w}が？ お知らせくださって嬉しゅうございます。後ほど、わたくしも見てまいります。${st === 'love' ? `わたくし、${w}が大好きなのでございます。` : ''}`, `${w}が……！ ${p.topic.note}。ご主人様が教えてくださると、いつもの景色が特別に思えます。`], expr: st === 'love' ? 'laugh' : 'surprise', d: { happiness: 2, loneliness: -1 }, noun: p.topic.name };
  }
  // 「星がきれいだな」：景色や物への感嘆には、うなずいて言葉を添える
  if (p.topic && !p.question && /(きれい|綺麗|美し|素敵|すごい|見事|立派|うまい|美味)/.test(t)) {
    const st = stance(c, p.topic.name, p.topic);
    return { lines: [`本当に、${/(うまい|美味)/.test(t) ? '美味しゅうございます' : '見事でございますね'}。${p.topic.note}。`, `ええ、ご主人様と同じものを見て、同じように感じられて嬉しゅうございます。${st === 'love' ? `わたくし、${p.topic.name}が大好きなのでございます。` : ''}`], expr: 'smile', d: { happiness: 2, loneliness: -1 }, noun: p.topic.name };
  }
  // 話題語だけはわかる時
  if (p.topic) {
    const st = stance(c, p.topic.name, p.topic);
    const tail = st === 'love' ? `わたくし、${p.topic.name}には目がないのでございます。` : st === 'dislike' ? '……実は、少々苦手でございます。' : '';
    return { lines: [`${p.topic.name}のお話でございますか。${p.topic.note}。${tail}`], expr: st === 'love' ? 'laugh' : 'smile', d: {}, ask: { q: `ご主人様は、${p.topic.name}がお好きなのですか？`, pending: 'askOpinion' }, noun: p.topic.name };
  }
  return null;
}

/** 「ご主人様は〜がお好きですか？」への答え */
export function opinionAnswer(p: Parsed, noun: string): FreeOut {
  const yes = /^(うん|はい|ああ|好き|大好き|もちろん|そうだ|まあな|割と|わりと)/.test(p.t) && !/(嫌い|苦手|好きじゃ|好きではな)/.test(p.t);
  const no = /(いや|嫌い|苦手|好きじゃ|好きではな|あまり|そうでもな|別に)/.test(p.t);
  if (yes && !no) return { lines: [`まあ、ご主人様も！ では今度、${noun}のことをもっとお話しいたしましょう。`, `嬉しゅうございます。${noun}の良さを分かち合えるなんて。`], expr: 'laugh', d: { happiness: 2, trust: 1 }, mem: `ご主人様も${noun}がお好きだと知った` };
  if (no) return { lines: ['そうでございましたか。ご主人様のお好みを、ひとつ知ることができました。', 'ふふ、人それぞれでございますものね。では、ご主人様のお好きなものも教えてくださいませ。'], expr: 'smile', d: {} };
  return { lines: [`「${p.t.replace(/[。！？]+$/, '').slice(0, 12)}」……ご主人様らしいお答えでございます。`], expr: 'smile', d: {} };
}

