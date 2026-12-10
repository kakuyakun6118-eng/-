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
import { aboutHer, freeTalk, herTopic, opinionAnswer, reflect, stance, type FreeOut } from './free';
import { HARSH, TOPICS, parse, type Feeling } from './understand';

export type Intent =
  | 'greet' | 'howare' | 'praiseLook' | 'praiseWork' | 'likeQ' | 'dreamQ' | 'originQ' | 'workQ' | 'nameQ' | 'ageQ'
  | 'inviteWalk' | 'inviteMeal' | 'askPerform' | 'love' | 'intimate' | 'apology' | 'comfort' | 'worryQ' | 'weather'
  | 'freedom' | 'aboutOther' | 'bye' | 'question' | 'chat'
  // 会話の流れ（直前の話題・彼女からの問いかけへの受け答え）
  | 'statePref' | 'playerTired' | 'playerGlad' | 'why' | 'really' | 'ack' | 'answer' | 'yes' | 'no'
  // 入力の言い換え・人物の好み／経験・彼女からの話題
  | 'free' | 'opinionAns' | 'herTopic';

/** 入力の正規化：全角英数・空白・記号ゆれをそろえる */
export function normalize(text: string) {
  return text.normalize('NFKC').replace(/[\s　]+/g, '').replace(/[?？]/g, '？').replace(/[!！]/g, '！').slice(0, 200);
}

// 上から順に判定する（先に当たったものを採用）
const RULES: [Intent, RegExp][] = [
  ['bye', /((そろそろ|もう)(寝る|休む|戻る|行く|部屋に)|寝るとする|休むとする|また(ね|な|あとで|後で|来る|明日|あした|今度)|明日また|(じゃあ|では|それじゃ)、?また|おやすみ|さらば|じゃあな|行ってくる|失礼する)/],
  ['intimate', /(抱(き|か|け|こう)|脱(い|が|げ)|一緒に寝|寝よう|夜伽|よとぎ|キス|口づけ|接吻|触(ら|れ|り)|身体を|体を見)/],
  ['freedom', /(自由|解放|故郷へ帰|首輪)/],
  ['likeQ', /(好きな(もの|物|食べ物|花|宝石|こと|事)|好物|趣味|何が好き|なにが好き)/],
  ['statePref', /^(?:俺|おれ|私|わたし|わし|僕|ぼく|余|自分)?(?:は|も)?(?!お前|おまえ|君|きみ|そなた|あなた|貴女|貴方)(.{1,12}?)が(?:大)?好き(?:だ|です|なんだ|なのだ|だな|だよ)?[。！]*$/],
  ['love', /(好きだ|好きです|大好き|愛して|愛おし|惚れ|お前が好き|君が好き|そなたが好き|そばにいて|側にいて|嫁に|妻に)/],
  ['apology', /(すまな|すまん|ごめん|悪かった|申し訳)/],
  ['praiseLook', /(綺麗|きれい|美し|可愛|かわい|素敵|似合|美人|艶やか|麗し|いい匂い)/],
  ['praiseWork', /(よくやった|偉い|えらい|助か|ありがと|有難|感謝|ご苦労|お疲れ|上手|見事|さすが|流石|頼りに)/],
  ['comfort', /(無理(する|をする)?な|休(んで|め|みなさい)|ゆっくり(しろ|して|休)|(体|身体)を大事に|お大事に|心配する(な|こと)|安心し(ろ|て|なさい))/],
  ['worryQ', /(悲し|寂し|さみし|辛い|つらい|悩み|困って|泣)/],
  ['playerTired', /^(?:今日は|今日も|俺は|私は|少し|ちょっと|もう)*(疲れた|くたびれた|眠い|ねむい|しんどい|だるい|へとへと)/],
  ['playerGlad', /^(?:今日は|今日も)*(嬉しい|楽しい|楽しかった|良い日|いい日|うまくいった|上手くいった)/],
  ['howare', /(元気|調子|具合|疲れて|変わりない|大丈夫か|眠い？|眠そう)/],
  ['dreamQ', /(夢|望み|願い|したいこと|将来)/],
  ['originQ', /(出身|故郷|生まれ|ふるさと|どこから来)/],
  ['askPerform', /(踊(っ|り|る)|舞(っ|い|う)|歌(っ|い|う)|演奏|弾いて|聴かせ|琵琶|楽を)/],
  ['inviteWalk', /(散歩|歩こう|出かけ|一緒に(行|来|庭))/],
  ['inviteMeal', /(お茶|茶を|食事|一緒に食べ|夕餉|夕食|晩餐)/],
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
  bright: ['まあ！ ', 'ふふっ、', ''],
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

// ── 会話の流れ（人物ごと。しばらく間が空くと話題はリセット）──
type Pending = 'askLike' | 'askOrigin' | 'askDay' | 'askHowAre' | 'offerTea' | 'askWalk' | 'askWhy' | 'askMore' | 'askOpinion' | null;
interface Flow { last: Intent | null; pending: Pending; at: number; other?: string; feel?: Feeling | null; noun?: string | null; why?: string | null; verb?: string | null }
const flows = new Map<string, Flow>();
const clockMin = (s: GameState) => s.clock.day * 1440 + s.clock.minute;

const STRONG: Intent[] = ['bye', 'intimate', 'love', 'freedom', 'apology', 'praiseLook', 'praiseWork', 'inviteWalk', 'inviteMeal', 'askPerform', 'comfort', 'aboutOther'];
const YES = /^(うん|はい|ああ|おう|うむ|そうだ|もちろん|いいよ|いいぞ|いいね|頼む|頼もう|お願い|ぜひ|是非|ありがたい|もらおう|いただこう|行こう|そうしよう)/;
const NO = /^(いや|いいえ|ううん|違う|結構|要らない|いらない|やめ|遠慮|まだいい|今はいい)/;
const FINE = /(元気|大丈夫|変わりない|問題ない|まあまあ|悪くない|健やか)/;
const TIRED = /(疲れ|くたびれ|眠|しんど|だる|忙し|大変)/;
const WHY = /^(なぜ|なんで|どうして|何故)|理由|なぜ？$|どうして？$/;
const REALLY = /^(本当|ほんと|まことか|真か|まじ|マジ)/;
const ACK = /^(そうか|そうなのか|そうなんだ|そっか|なるほど|へえ|へー|ふうん|ふーん|ほう|ほお|そうだったのか|ふむ)/;

/** 「甘いものが好きだ」などから好きなものを取り出す */
export function extractLike(t: string) {
  const m = t.match(/^(?:俺|おれ|私|わたし|わし|僕|ぼく|余|自分)?(?:は|も)?(.{1,12}?)(?:が(?:大)?好き.*|かな|だな|だ|です|だよ|。)*$/);
  const v = (m?.[1] ?? t).replace(/[。！？、]+$/, '');
  return v.length >= 1 && v.length <= 12 ? v : null;
}

/** 入力に返事をし、感情・記憶に反映する */
export function respond(s: GameState, c: Character, raw: string, rnd: () => number = Math.random): TalkReply {
  const t = normalize(raw);
  let flow = flows.get(c.id);
  if (!flow || clockMin(s) - flow.at > 90) flow = { last: null, pending: null, at: 0 };
  const pz = parse(raw);
  const cls = classify(s, c, raw);
  let intent: Intent = cls.intent;
  // 荒い言葉は、流れに関係なく丁寧にたしなめる
  const harsh = HARSH.test(t);
  // 問いかけへの答えとしての「好きだ」は告白ではない
  if (intent === 'love' && (flow.pending === 'askOpinion' || flow.pending === 'askLike') && !/(お前|おまえ|君|きみ|そなた|あなた|貴女)/.test(t)) intent = flow.pending === 'askOpinion' ? 'chat' : 'statePref';
  // 話題の最中の「好きだ」だけ（相手を示す言葉なし）は、その話題が好きという意味
  if (intent === 'love' && flow.noun && /^(そうだな|ああ|うん|まあ|俺も|私も)?[、,]?(大)?好きだ/.test(t) && !/(お前|おまえ|君|きみ|そなた|あなた|貴女)/.test(t)) { intent = 'opinionAns'; }
  // 「星がきれいだな」は景色への感嘆（彼女への褒め言葉ではない）
  // 「踊りは得意か」「馬に乗ったことはあるか」は、誘いではなく彼女自身への問い
  if (pz.question && pz.qtype && ['can', 'experience', 'like', 'dislike', 'whatDoing'].includes(pz.qtype) && !['likeQ', 'aboutOther', 'love', 'intimate', 'freedom', 'nameQ', 'ageQ'].includes(intent) && (pz.qtype !== 'whatDoing' || pz.topic)) intent = 'question';
  if (pz.invite && !pz.question && ['chat', 'question'].includes(intent)) intent = 'chat';
  // 「少し散歩してくる」は誘いではなく、ご主人様の予定
  if (intent === 'inviteWalk' && pz.tense === 'plan' && !pz.invite) intent = 'chat';
  // 「今日の夕食は何だ」は献立の問い
  if (intent === 'inviteMeal' && pz.question && /(何|なに)/.test(t)) intent = 'question';
  if (pz.feeling === 'sleepless' || pz.feeling === 'weary') intent = 'chat';
  if (/^(ただいま|戻った|帰った|今戻)/.test(t)) intent = 'greet';
  if (/好きな(季節|色|場所|動物|時間|言葉|歌|曲|天気|遊び|料理|飲み物)/.test(t)) intent = 'free';
  if (/(楽になった|気が晴れ|元気が出た|救われ|ほっとした|すっきりした)/.test(t)) intent = 'free';
  if (intent === 'praiseLook' && pz.topic && pz.topic.cat !== 'thing' && !/(お前|おまえ|君|きみ|そなた|あなた|貴女)/.test(t)) intent = 'chat';
  let other = cls.other;
  const likeKey = `playerLike:${c.id}`;
  const playerLike = s.flags[likeKey] as string | undefined;
  // 彼女の名前を挙げて「〜が好きだ」は告白として扱う
  if (intent === 'statePref') {
    const noun = extractLike(t) ?? '';
    const own = c.name.split(/\s+/).concat(c.name.replace(/\s+/g, ''));
    if (own.some((n) => n.length >= 2 && noun.includes(n))) intent = 'love';
  }
  // 直前の流れを踏まえた受け答え（はっきりした別の話題が来たら、そちらを優先）
  const loose = intent === 'chat' || intent === 'question' || intent === 'statePref' || intent === 'greet' || intent === 'howare' || intent === 'playerTired' || intent === 'playerGlad';
  const followUp = flow.last && (intent === 'chat' || intent === 'question') && t.length <= 8 && (WHY.test(t) || REALLY.test(t) || (ACK.test(t) && t.length <= 5));
  // 彼女の問いかけの最中でも、新しい問いは問いとして扱う
  const newQuestion = flow.pending !== null && !YES.test(t) && !NO.test(t) && (((pz.question && t.length > 3 && !/(かな|かしら)$/.test(t)) || pz.invite || pz.brag) || (flow.pending === 'askLike' && !!pz.verb && pz.tense === 'past'));
  if (harsh) intent = 'free';
  else if (flow.pending === 'askWhy' && !['bye', 'intimate', 'apology', 'love', 'praiseWork', 'comfort'].includes(intent) && !pz.question) intent = 'free';
  else if (flow.pending && loose && !followUp && !newQuestion) {
    const pd = flow.pending;
    if (pd === 'askHowAre') intent = TIRED.test(t) || NO.test(t) ? 'playerTired' : FINE.test(t) || YES.test(t) ? 'yes' : 'answer';
    else if (pd === 'offerTea' || pd === 'askWalk') intent = NO.test(t) ? 'no' : YES.test(t) ? 'yes' : intent === 'statePref' ? 'statePref' : 'answer';
    else if (pd === 'askLike') intent = 'statePref';
    else if (pd === 'askOpinion') intent = /^(うん|はい|ああ|好き|大好き|もちろん|そうだ|まあな|割と|わりと|いや|嫌い|苦手|あまり|別に|そうでもな|俺も|私も)/.test(t) || t.length <= 4 ? 'opinionAns' : intent;
    else if (pd === 'askWhy') intent = 'free';
    else if (intent !== 'playerTired' && intent !== 'playerGlad' && !(intent === 'statePref' && extractLike(t))) intent = 'answer';
  } else if (flow.pending && (['askDay', 'askOrigin', 'askLike', 'askMore', 'askWhy', 'askOpinion'] as Pending[]).includes(flow.pending) && !STRONG.includes(intent) && !/(？|か)$/.test(t) && !newQuestion) {
    // 「今日はどう過ごされましたか」への「書斎で仕事をしていた」など、話題語を含む答え
    intent = flow.pending === 'askLike' ? 'statePref' : flow.pending === 'askOpinion' ? (t.length <= 8 ? 'opinionAns' : intent) : flow.pending === 'askWhy' ? 'free' : 'answer';
  } else if (flow.last && (intent === 'chat' || intent === 'question')) {
    if (WHY.test(t)) intent = 'why';
    else if (REALLY.test(t)) intent = 'really';
    else if (ACK.test(t) && t.length <= 5) intent = 'ack';
  }
  // 「書斎で仕事をしていた」のような自分の話は、話題への質問ではなく報告として受け取る
  if ((intent === 'workQ' || intent === 'chat') && !/(？|か)$/.test(t) && /(た|ていた|だった|てきた|てる)[。！]*$/.test(t) && t.length >= 4) intent = 'answer';
  // 文の読み取り：決まった話題に当てはまらない入力は、言い換え・人物の好み・彼女からの話題で答える
  const nounKey = `talkNoun:${c.id}`;
  const lastN = s.flags[nounKey] as { n: string; day: number } | undefined;
  let fo: FreeOut | null = null;
  const tryFree = () => freeTalk({ s, c, p: pz, rnd, pending: flow!.pending, feel: flow!.feel ?? null, lastNoun: lastN?.n ?? null, prevVerb: flow!.verb ?? null });
  // 彼女の身の上・暮らしへの問い（家族・予定・眠り・食事・会いたいか など）
  const her = harsh || ['bye', 'intimate', 'apology', 'love'].includes(intent) ? null : aboutHer(s, c, pz, lastN?.n ?? null);
  if (her) intent = 'free';
  if (intent === 'worryQ' && !pz.question) intent = 'free';
  if (intent === 'playerGlad') intent = 'free';
  if (intent === 'free') { fo = her ?? tryFree(); if (!fo) intent = 'answer'; }
  else if (intent === 'chat' || intent === 'question' || (intent === 'answer' && (flow.pending === 'askDay' || flow.pending === 'askMore' || !flow.pending || reflect(pz)))) {
    fo = tryFree();
    if (fo) intent = 'free';
    else if (intent === 'chat' && (t.length <= 6 || YES.test(t) || ACK.test(t))) intent = 'herTopic';
  }
  const prevLast = flow.last;
  const prevPending = flow.pending;
  if (intent === 'aboutOther' && other) flow.other = other.id;
  if (!other && flow.other && (intent === 'why' || intent === 'really' || intent === 'ack')) other = s.characters[flow.other];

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
  // 返事のあとに彼女から尋ねること（会話を続けるため）
  let ask: { q: string; pending: Pending } | null = null;
  const askFor = (k: Exclude<Pending, null>): { q: string; pending: Pending } => ({
    pending: k,
    q: {
      askLike: 'ご主人様は、何がお好きでいらっしゃいますか？',
      askOrigin: 'ご主人様の故郷は、どのような所でございますか？',
      askDay: '今日は、どのようにお過ごしでございましたか？',
      askHowAre: 'ご主人様こそ、お変わりございませんか？',
      offerTea: `よろしければ、${/暑/.test(t) || se === '夏' ? '冷たいお飲み物' : '温かいお茶'}をお持ちいたしましょうか？`,
      askWalk: `よろしければ、${band === '夜' || band === '深夜' ? '月を眺めに' : '少しお庭を'}ご一緒いたしませんか？`,
      askWhy: '何がございましたか？',
      askMore: 'もう少し、お聞かせくださいませ。',
      askOpinion: 'ご主人様は、いかがでございますか？',
    }[k],
  });

  // 組み立てた返事（free / opinionAns / herTopic）を当てはめる
  const useFree = (o: FreeOut) => {
    lines = o.lines; expr = o.expr; Object.assign(d, o.d);
    if (o.mem) mem = o.mem;
    if (o.ask) ask = o.ask.q ? { q: o.ask.q, pending: o.ask.pending } : o.ask.pending === 'askWhy' && o.lines.some((l) => /[？]/.test(l)) ? { q: '', pending: 'askWhy' } : askFor(o.ask.pending);
    if (o.feel !== undefined) flow!.feel = o.feel;
    flow!.why = o.why ?? null;
    if (o.noun) { flow!.noun = o.noun; s.flags[nounKey] = { n: o.noun, day: s.clock.day }; }
  };

  switch (intent) {
    case 'free':
      useFree(fo!);
      break;
    case 'opinionAns':
      useFree(opinionAnswer(pz, flow.noun ?? 'それ'));
      break;
    case 'herTopic':
      useFree(herTopic(s, c, rnd, lastN && lastN.day < s.clock.day ? lastN.n : null));
      break;
    case 'greet':
      if (/^(ただいま|戻った|帰った|今戻)/.test(t)) {
        lines = ['お帰りなさいませ、ご主人様。ご無事のお戻り、何よりでございます。', 'お帰りなさいませ。お待ち申し上げておりました。'];
        d.loneliness = -3; ask = askFor('askDay');
        break;
      }
      const gw = /おはよ/.test(t) ? 'おはようございます' : /こんにち/.test(t) ? 'こんにちは' : /こんばん/.test(t) ? 'こんばんは' : null;
      {
        const g = gw ? `${gw}、ご主人様。` : 'ご主人様、';
        lines = [
          gw ? `${g}お目にかかれて嬉しゅうございます。` : `ご主人様、${band}のご挨拶を申し上げます。お目にかかれて嬉しゅうございます。`,
          gw ? `${g}今日もお健やかなご様子で、何よりでございます。` : 'ご主人様、ようこそお越しくださいました。お待ち申し上げておりました。',
          lastTalk ? `${g}先日は${lastTalk.text.replace(/^ご主人様に/, '')}こと、今も胸に残っております。` : `${g}ご機嫌麗しゅうございます。`,
        ];
        if (playerLike) lines.push(`${g}お好きな${playerLike}のこと、ちゃんと覚えておりますよ。`);
      }
      d.loneliness = -3;
      if (rnd() < 0.6) ask = askFor('askDay');
      break;
    case 'howare':
      if (c.emotion.fatigue >= 70) { lines = ['ご主人様、少々疲れてはおりますが、お気遣いいただけるだけで元気が出てまいります。', '正直に申し上げますと、今日は少し身体が重うございます。けれど、ご心配には及びません。']; expr = 'sleepy'; }
      else if (c.emotion.stress >= 60) { lines = ['ご主人様、実は少し気がかりなことがございまして……けれど、お声を聞いて落ち着きました。']; expr = 'worried'; }
      else lines = ['ご主人様のおかげで、心身ともに健やかに過ごしております。', `はい、元気でございます。${place}で過ごす${band}は、心が和みます。`];
      d.trust = 1; d.loneliness = -2;
      ask = askFor('askHowAre');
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
      else lines = [`${p.hobby}と、${p.food}と、${p.flower}が好きでございます。`];
      if (!playerLike) ask = askFor('askLike');
      else lines = lines.map((l) => `${l}ご主人様は${playerLike}がお好きでございましたね。`);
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
      if (rnd() < 0.6) ask = askFor('askOrigin');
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
      if (playerLike) lines.push(`かしこまりました。ご主人様のお好きな${playerLike}も、ご用意いたしますね。`);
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
      lines = /暑/.test(t) ? ['本当に、今日は暑うございますね。どうか日陰でお休みくださいませ。'] : /寒|冷え/.test(t) ? ['ええ、今日は冷えますね。お身体を冷やされませぬよう。'] : /雨/.test(t) ? ['雨音を聞きながら過ごすのも、風情がございますね。', '雨になってまいりましたね。お召し物は濡れませんでしたか？'] : [`${se}の${band}らしい、良い空模様でございますね。`, `${calendar(s.clock.day).month}月は${p.flower}の頃でございます。季節の移ろいを、ご主人様と感じられて嬉しゅうございます。`];
      expr = 'smile';
      ask = askFor(se === '冬' || /寒|暑|雨|雪|風|嵐/.test(t) ? 'offerTea' : 'askWalk');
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
      if (/(おやすみ|寝る|休む)/.test(t)) { lines = ['おやすみなさいませ、ご主人様。どうか、良い夢をご覧くださいませ。', 'おやすみなさいませ。明日もご主人様にとって良い一日となりますよう、お祈りしております。']; expr = 'smile'; break; }
      if (/(明日|あした)/.test(t)) { lines = ['はい、また明日。お目にかかれるのを、楽しみにお待ち申し上げております。', 'また明日でございますね。どうか、ゆっくりお休みくださいませ。']; expr = 'smile'; break; }
      lines = ['かしこまりました。またいつでもお声をおかけくださいませ。', `お名残惜しゅうございます。${band === '夜' || band === '深夜' ? 'どうか、良い夢を。' : 'お気をつけていってらっしゃいませ。'}`];
      expr = 'smile';
      break;
    case 'question':
      lines = ['申し訳ございません、ご主人様。わたくしにはお答えしかねるようでございます。もう少し詳しくお聞かせくださいませ。', 'まあ、難しいお尋ねでございますね……。少し考えさせてくださいませ。', 'ご主人様のお考えをお聞かせいただけますか？ わたくし、ご主人様のお話を伺うのが好きでございます。'];
      expr = 'normal';
      break;
    case 'statePref': {
      const like = extractLike(t);
      if (like) {
        s.flags[likeKey] = like;
        s.flags[`talkNoun:${c.id}`] = { n: like, day: s.clock.day };
        const same = [p.food, p.flower, p.hobby, p.gem].some((x) => x && (x.includes(like) || like.includes(x)));
        const tp = TOPICS.find((x) => x.re.test(like)) ?? null;
        const st = tp && !same ? stance(c, like, tp) : null;
        lines = st === 'love'
          ? [`まあ、${like}でございますか！ わたくしも大好きでございます。${tp!.note}。ご主人様とお揃いだなんて、嬉しゅうございます。`]
          : st === 'dislike'
          ? [`ご主人様は${like}がお好きなのですね。実はわたくし、少々苦手でございまして……。けれど、ご主人様とご一緒なら、好きになれそうな気がいたします。`]
          : same
          ? [`まあ、${like}でございますか！ わたくしも大好きなのでございます。ご主人様とお揃いだなんて、嬉しゅうございます。`]
          : [`${like}でございますね。しかと覚えておきます。今度、ご主人様のためにご用意いたします。`, `ご主人様は${like}がお好きなのですね。ひとつ、ご主人様のことを知ることができて嬉しゅうございます。`];
        expr = same ? 'laugh' : 'smile';
        d.happiness = 2; d.trust = 1;
        mem = `ご主人様が${like}をお好きだと教えてくださった`;
      } else lines = ['まあ、ご主人様のお好きなものを伺えて嬉しゅうございます。'];
      break;
    }
    case 'playerTired':
      lines = prevPending === 'askHowAre'
        ? ['まあ……お疲れでいらっしゃるのに、わたくしの話ばかりで申し訳ございません。', 'ご主人様、どうかご無理はなさいませぬよう。わたくしにできることがございましたら、何なりと。']
        : ['お疲れさまでございます、ご主人様。今日も一日、館のためにありがとうございます。', 'まあ、それはいけません。少しお休みになってくださいませ。'];
      expr = 'worried'; d.trust = 1;
      ask = askFor('offerTea');
      break;
    case 'yes':
      if (prevPending === 'askHowAre') { lines = ['安心いたしました。ご主人様がお元気でいらっしゃることが、わたくしの何よりの喜びでございます。']; expr = 'laugh'; }
      else if (prevPending === 'askWalk') { lines = [`嬉しゅうございます。では、${place}を出て、ゆっくり参りましょう。`, 'はい、お供いたします。ご主人様の歩みに合わせて参りますね。']; expr = 'laugh'; d.loneliness = -4; mem = 'ご主人様と散歩をご一緒した'; }
      else { lines = [`かしこまりました。すぐにお持ちいたします。${playerLike ? `${playerLike}も添えてまいりますね。` : '少々お待ちくださいませ。'}`, 'はい、心を込めてお淹れいたします。ご主人様のお好みの濃さで。']; expr = 'smile'; d.happiness = 2; mem = 'ご主人様にお茶をお出しした'; }
      break;
    case 'no':
      lines = prevPending === 'askWalk'
        ? ['かしこまりました。またお時間のある時に、ぜひご一緒させてくださいませ。']
        : ['かしこまりました。ご入用の際は、いつでもお申し付けくださいませ。'];
      expr = 'normal';
      break;
    case 'answer': {
      const core = t.replace(/[。！？]+$/, '').replace(/(だよ|だな|だね|だ|です|かな)$/, '');
      const past = /(た|ていた|だった|てきた)$/.test(core);
      const short = !past && core.length <= 8 ? core : 'そう';
      const work = /(仕事|執務|書類|務め)/.test(t), walk = /(散歩|庭|歩)/.test(t);
      if (prevPending === 'askOrigin') { lines = [`${short === 'そう' ? '' : `${short}……`}ご主人様の故郷のお話、もっと伺いとうございます。いつか、わたくしもその地を見てみとうございます。`]; mem = 'ご主人様が故郷の話をしてくださった'; }
      else if (prevPending === 'askDay' || past) {
        lines = work ? ['まあ、ずっとお務めでいらっしゃったのですね。お疲れさまでございました。', 'ご主人様は本当に働き者でいらっしゃいます。どうか少しはお休みくださいませ。']
          : walk ? ['まあ、お庭を。今の季節は風が心地ようございますものね。', '良うございました。次は、わたくしもお供させてくださいませ。']
          : [`まあ、${short}でございましたか。お話しくださって嬉しゅうございます。`, 'ご主人様のお一日を伺えるのは、わたくしの楽しみでございます。'];
      }
      else { lines = ['まあ、そうでございましたか。お話しくださって嬉しゅうございます。', 'そうでございましたか……。それで、どうなさいましたか？', 'ご主人様のお話を伺えるのは、わたくしの楽しみでございます。']; if (prevPending === 'askMore' && rnd() < 0.5) ask = askFor('askMore'); }
      expr = 'smile'; d.loneliness = -2; d.trust = 1;
      break;
    }
    case 'why': {
      const ex: Partial<Record<Intent, string[]>> = {
        likeQ: [`理由、でございますか……。${p.hobby}をしておりますと、嫌なことも忘れられるのでございます。`, `${p.food}は、故郷の${c.origin}を思い出させてくれる味なのでございます。`],
        originQ: [`${c.origin}のことを話すと、懐かしい景色が目に浮かぶのでございます。ご主人様にも知っていただきたくて。`],
        dreamQ: ['ご主人様のお側で過ごすうちに、わたくしにも望みというものができたのでございます。'],
        praiseLook: ['ご主人様に褒めていただいたら、どなたでもこうなってしまいます……。'],
        praiseWork: ['ご主人様に認めていただくことが、わたくしの励みだからでございます。'],
        workQ: [`${job}は、わたくしにできる精一杯のご恩返しなのでございます。`],
        aboutOther: other ? [`${other.name}様とは、日頃からお顔を合わせておりますので……自然と目に入るのでございます。`] : [],
        love: ['理由など……ご主人様がご主人様でいらっしゃるから、としか申し上げられませぬ。'],
      };
      lines = flow.why ? [flow.why] : ex[prevLast!]?.length ? ex[prevLast!]! : ['なぜ、と仰いますと……うまく言葉にできませぬが、心からそう思っているのでございます。'];
      expr = 'shy'; d.trust = 1;
      break;
    }
    case 'really':
      lines = prevLast === 'love' || prevLast === 'praiseLook'
        ? ['……はい、本当でございます。ご主人様に偽りなど、申し上げられませぬ。']
        : ['はい、本当でございます。ご主人様に嘘は申しません。', 'ええ、まことでございます。お疑いでしたら、いつでもお確かめくださいませ。'];
      expr = prevLast === 'love' ? 'shy' : 'smile';
      break;
    case 'ack': {
      const more: Partial<Record<Intent, string[]>> = {
        likeQ: [`ええ。近頃は${p.hobby}の腕も、少しは上がったように思うのでございます。`],
        originQ: [`ええ。${c.origin}では、${se}になると町じゅうがにぎやかになるのでございます。`],
        workQ: ['ええ。けれど、ご主人様のお顔を拝見すると、疲れも忘れてしまいます。'],
        aboutOther: other ? [`ええ。${other.name}様には、わたくしも何かと助けていただいております。`] : [],
        weather: [`ええ。${se}の風は、どこか懐かしい匂いがいたします。`],
      };
      lines = more[prevLast!]?.length ? more[prevLast!]! : ['ええ、そうなのでございます。', 'ふふ、ご主人様が相槌を打ってくださると、つい話が弾んでしまいます。'];
      expr = 'smile';
      const next: Exclude<Pending, null>[] = [!playerLike ? 'askLike' : 'askWalk', 'askDay', 'offerTea'];
      ask = askFor(prevLast === 'originQ' ? 'askOrigin' : prevLast === 'likeQ' && !playerLike ? 'askLike' : pick(next, rnd));
      break;
    }
    default:
      lines = ['左様でございますか。ご主人様のお話は、いつも興味深うございます。', 'ふふ、ご主人様とお話ししていると、時が経つのを忘れてしまいます。', 'なるほど……。もっとお聞かせくださいませ。'];
      expr = 'normal'; d.loneliness = -1;
      if (rnd() < 0.3) ask = askFor(pick<Exclude<Pending, null>>([!playerLike ? 'askLike' : 'askDay', 'askDay', 'offerTea'], rnd));
      else if (rnd() < 0.6) useFree(herTopic(s, c, rnd, null));
  }

  // 同じ返事を続けて繰り返さない
  const used = recent.get(c.id) ?? [];
  const fresh = lines.filter((l) => !used.includes(l));
  const notLast = lines.filter((l) => l !== used[used.length - 1]);
  const chosen = pick(fresh.length ? fresh : notLast.length ? notLast : lines, rnd);
  let body = chosen;
  // 「まあ」「はい」などで始まる返事には、言い出しを重ねない
  const inter = body.match(/^(まあ|はい|ええ|あら|ふふ)(……|、|。|！)?/);
  let open = inter || body.startsWith('……') || intent === 'bye' || intent === 'greet' || (v === 'proud' && !['praiseLook', 'praiseWork', 'love'].includes(intent)) || ['worried', 'sad'].includes(expr as string) ? '' : rnd() < 0.55 ? pick(OPEN[v], rnd) : '';
  if (!body.includes('ご主人様')) body = inter ? `${inter[0]}${/[。！…]$/.test(inter[0]) ? '' : '……'}ご主人様、${body.slice(inter[0].length)}`.replace('、……', '……') : body.startsWith('……') ? `ご主人様${body}` : `ご主人様、${body}`;
  if (open.includes('ご主人様')) body = body.replace(/^ご主人様、/, '');
  if (open && body.startsWith(open.replace(/[、…！]+$/, ''))) open = '';
  const warm = (v === 'alluring' ? ['praiseLook', 'love'] : ['praiseLook', 'praiseWork', 'love', 'inviteWalk', 'inviteMeal', 'comfort']).includes(intent);
  const tail = !ask && warm && rnd() < 0.35 ? pick(CLOSE[v], rnd) : '';
  const text = `${open}${body}${tail}${ask && !body.includes(ask.q) && !/？/.test(body) ? ask.q : ''}`;
  recent.set(c.id, [...used.slice(-5), chosen]);
  // 会話の流れを記録（別れの挨拶で区切る）
  if (intent === 'bye') flows.delete(c.id);
  else flows.set(c.id, { last: ['why', 'really', 'ack', 'answer', 'yes', 'no'].includes(intent) ? prevLast : intent, pending: ask?.pending ?? null, at: clockMin(s), other: flow.other, feel: flow.feel, noun: flow.noun, why: intent === 'free' ? flow.why : intent === 'why' || intent === 'ack' || intent === 'really' ? flow.why : null, verb: pz.verb });

  // 感情に反映（好感度は1日あたり+5まで）
  for (const [k, dv] of Object.entries(d) as [keyof Emotion, number][]) c.emotion[k] = clamp(c.emotion[k] + dv);
  const positive = ['praiseLook', 'praiseWork', 'comfort', 'inviteWalk', 'inviteMeal', 'love', 'likeQ', 'worryQ', 'statePref', 'answer', 'yes', 'opinionAns'].includes(intent) || (intent === 'free' && (d.trust ?? 0) > 0);
  const capKey = `talkAff:${c.id}:${s.clock.day}`;
  const gained = (s.flags[capKey] as number) ?? 0;
  if (positive && gained < 5) { c.emotion.affection = clamp(c.emotion.affection + 1); s.flags[capKey] = gained + 1; }
  if (mem) remember(s, c, '会話', mem, 60, [intent]);
  return { text, intent, expr, delta: d };
}

/** テスト用：繰り返し防止の記録を消す */
export const resetTalkMemory = () => { recent.clear(); flows.clear(); };
