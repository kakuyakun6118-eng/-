// 入力文の読み取り（形態素解析の辞書を持たない軽量版）。
// 誰が・何を・どうした／したい／どう感じた、問いの種類、話題語を取り出す。
import { normalize } from './engine';

export type VerbId =
  | 'go' | 'come' | 'invited' | 'find' | 'eat' | 'drink' | 'see' | 'buy' | 'meet' | 'read' | 'write' | 'listen' | 'make' | 'walk'
  | 'sleep' | 'work' | 'play' | 'hunt' | 'fish' | 'ride' | 'talk' | 'think' | 'practice' | 'bathe' | 'do';
export type Feeling = 'happy' | 'sad' | 'angry' | 'bored' | 'anxious' | 'excited' | 'tired' | 'lonely' | 'hungry' | 'busy' | 'weary' | 'sleepless';
export type QType = 'like' | 'dislike' | 'experience' | 'opinion' | 'can' | 'want' | 'whatDoing' | 'recent' | 'what' | 'where' | 'who' | 'when' | 'why' | 'how' | 'yn';

export interface Parsed {
  t: string;
  question: boolean;
  request: boolean; // 〜してくれ／〜しよう
  verb: VerbId | null;
  tense: 'past' | 'now' | 'want' | 'plan' | null;
  noun: string | null; // 話題の中心になる語句（「珍しい果物」など）
  particle: string | null; // 語句のあとの助詞（を・に・と…）
  subject: 'me' | 'you' | null;
  feeling: Feeling | null;
  negative: boolean;
  event: 'bad' | 'good' | null;
  brag: boolean;
  invite: boolean;
  qtype: QType | null;
  laugh: boolean;
  silent: boolean;
  topic: Topic | null;
}

// ── 敬語の言い換え（ご主人様の行為を尊敬語で）──
export const VERBS: { id: VerbId; re: RegExp; past: string; want: string; plan: string; ask: string }[] = [
  { id: 'go', re: /(行っ(た|て|てき)|行く|行き|出かけ|出掛け|訪ね|寄っ(た|て))/, past: 'お出かけでいらしたのでございますね', want: 'お出かけになりたいのでございますね', plan: 'お出かけのご予定なのでございますね', ask: 'いかがでございましたか？' },
  { id: 'invited', re: /(招かれ|呼ばれ|招待され)/, past: 'にお招きにあずかったのでございますね', want: 'にお招きにあずかりたいのでございますね', plan: 'にお招きにあずかるのでございますね', ask: 'さぞ華やかな席でございましょうね。どなたがいらっしゃるのですか？' },
  { id: 'come', re: /(来た|来て|戻っ(た|て)|帰っ(た|て)|ただいま)/, past: 'お戻りになったのでございますね', want: 'いらっしゃりたいのでございますね', plan: 'いらっしゃるのでございますね', ask: 'お疲れではございませんか？' },
  { id: 'eat', re: /(食べ|食っ|喰っ|味わ|いただい)/, past: 'を召し上がったのでございますね', want: 'を召し上がりたいのでございますね', plan: 'を召し上がるのでございますね', ask: 'お味はいかがでございましたか？' },
  { id: 'drink', re: /(飲ん|飲み|飲む|呑ん)/, past: 'を召し上がったのでございますね', want: 'を召し上がりたいのでございますね', plan: 'を召し上がるのでございますね', ask: 'お口に合いましたか？' },
  { id: 'see', re: /(見(た|て|に|る|れ)|眺め|観(た|て)|見物)/, past: 'をご覧になったのでございますね', want: 'をご覧になりたいのでございますね', plan: 'をご覧になるのでございますね', ask: 'どのようでございましたか？' },
  { id: 'find', re: /(見つけ|見付け|発見)/, past: 'をお見つけになったのでございますね', want: 'をお探しなのでございますね', plan: 'をお探しになるのでございますね', ask: 'どのようなものでございましたか？' },
  { id: 'buy', re: /(買っ|買い|買う|購入|求め)/, past: 'をお求めになったのでございますね', want: 'をお求めになりたいのでございますね', plan: 'をお求めになるのでございますね', ask: 'どのようなものでございますか？' },
  { id: 'meet', re: /(会っ|会い|会う|会え|面会|謁見)/, past: 'とお会いになったのでございますね', want: 'とお会いになりたいのでございますね', plan: 'とお会いになるのでございますね', ask: 'どのようなお話をなさいましたか？' },
  { id: 'read', re: /(読ん|読み|読む)/, past: 'をお読みになったのでございますね', want: 'をお読みになりたいのでございますね', plan: 'をお読みになるのでございますね', ask: '面白うございましたか？' },
  { id: 'write', re: /(書い|書き|書く|記し)/, past: 'をお書きになったのでございますね', want: 'をお書きになりたいのでございますね', plan: 'をお書きになるのでございますね', ask: 'どなたへのお手紙でございますか？' },
  { id: 'listen', re: /(聞い|聴い|聞き|聴き)/, past: 'をお聞きになったのでございますね', want: 'をお聞きになりたいのでございますね', plan: 'をお聞きになるのでございますね', ask: 'どのようなものでございましたか？' },
  { id: 'make', re: /(作っ|作り|作る|造っ|拵え)/, past: 'をお作りになったのでございますね', want: 'をお作りになりたいのでございますね', plan: 'をお作りになるのでございますね', ask: '' },
  { id: 'walk', re: /(散歩|歩い|歩き|散策)/, past: 'お散歩をなさったのでございますね', want: 'お散歩をなさりたいのでございますね', plan: 'お散歩にお出かけになるのでございますね', ask: '' },
  { id: 'sleep', re: /(寝た|寝て|寝る|眠っ|昼寝)/, past: 'お休みになったのでございますね', want: 'お休みになりたいのでございますね', plan: 'お休みになるのでございますね', ask: '' },
  { id: 'work', re: /(仕事を?し|働い|執務|書類|政務|会議|視察)/, past: 'お務めでいらしたのでございますね', want: 'お務めなさりたいのでございますね', plan: 'お務めのご予定なのでございますね', ask: 'お疲れではございませんか？' },
  { id: 'play', re: /(遊ん|遊び|遊ぶ|囲碁|将棋|双六|賭け)/, past: 'をお楽しみになったのでございますね', want: 'をお楽しみになりたいのでございますね', plan: 'をお楽しみになるのでございますね', ask: '楽しゅうございましたか？' },
  { id: 'hunt', re: /(狩り|狩っ|鷹狩)/, past: '狩りにお出ましになったのでございますね', want: '狩りにお出ましになりたいのでございますね', plan: '狩りにお出ましになるのでございますね', ask: '獲物はございましたか？' },
  { id: 'fish', re: /(釣っ|釣り|釣れ)/, past: '釣りをなさったのでございますね', want: '釣りをなさりたいのでございますね', plan: '釣りをなさるのでございますね', ask: 'たくさん釣れましたか？' },
  { id: 'ride', re: /(乗っ|乗り|乗る|馬で|遠乗り)/, past: 'にお乗りになったのでございますね', want: 'にお乗りになりたいのでございますね', plan: 'にお乗りになるのでございますね', ask: '' },
  { id: 'talk', re: /(話し(た|て)|話す|相談|喋っ|語っ)/, past: 'とお話しになったのでございますね', want: 'とお話しになりたいのでございますね', plan: 'とお話しになるのでございますね', ask: '' },
  { id: 'think', re: /(考え(た|て|る)|思っ(た|て)|悩ん)/, past: 'お考えになったのでございますね', want: 'お考えになりたいのでございますね', plan: 'お考えになるのでございますね', ask: '' },
  { id: 'practice', re: /(稽古|練習|鍛錬|鍛え|剣を振)/, past: 'ご鍛錬をなさったのでございますね', want: 'ご鍛錬をなさりたいのでございますね', plan: 'ご鍛錬をなさるのでございますね', ask: '' },
  { id: 'bathe', re: /(風呂|湯に|入浴|湯浴み)/, past: 'お湯をお使いになったのでございますね', want: 'お湯をお使いになりたいのでございますね', plan: 'お湯をお使いになるのでございますね', ask: '' },
  { id: 'do', re: /(を(した|して|する|したい|やった|やって|やりたい))/, past: 'をなさったのでございますね', want: 'をなさりたいのでございますね', plan: 'をなさるのでございますね', ask: '' },
];

// ── 話題の辞書（人物の好き嫌いや経験の答えに使う）──
export interface Topic { id: string; re: RegExp; name: string; cat: 'food' | 'drink' | 'nature' | 'art' | 'place' | 'pastime' | 'thing' | 'sky' | 'animal' | 'abstract'; note: string }
export const TOPICS: Topic[] = [
  { id: 'sake', re: /(酒|葡萄酒|ワイン|麦酒|ビール|一献)/, name: 'お酒', cat: 'drink', note: '少しいただくと、頬が熱くなってしまいます' },
  { id: 'tea', re: /(お茶|茶葉|紅茶|緑茶|茶を|茶は)/, name: 'お茶', cat: 'drink', note: '香りを楽しむひとときが好きでございます' },
  { id: 'sweets', re: /(甘い(もの|物)|菓子|お菓子|饅頭|餅|蜜)/, name: '甘いもの', cat: 'food', note: '疲れた時のひと口は格別でございます' },
  { id: 'meat', re: /(肉|焼肉|羊|鶏|豚|牛)/, name: 'お肉', cat: 'food', note: '宴の席でいただく焼いたものは香ばしゅうございます' },
  { id: 'fish', re: /(魚|刺身|海の幸)/, name: 'お魚', cat: 'food', note: '川魚の塩焼きは素朴で美味しゅうございます' },
  { id: 'fruit', re: /(果物|果実|桃|葡萄|林檎|梨|蜜柑|柘榴|西瓜|苺)/, name: '果物', cat: 'food', note: '季節ごとの実りが楽しみでございます' },
  { id: 'spicy', re: /(辛い(もの|物|料理)|唐辛子|香辛料)/, name: '辛いもの', cat: 'food', note: '少しなら、身体が温まって良うございます' },
  { id: 'cooking', re: /(料理|手料理|厨房|台所)/, name: 'お料理', cat: 'pastime', note: '誰かのために作るのは楽しゅうございます' },
  { id: 'book', re: /(本|書物|物語|小説|詩集|歴史書)/, name: '書物', cat: 'pastime', note: '知らない国のことを知るのが好きでございます' },
  { id: 'poem', re: /(詩|和歌|俳句|歌を詠)/, name: '詩歌', cat: 'art', note: '言葉の響きに心が揺れることがございます' },
  { id: 'music', re: /(音楽|楽器|琴|琵琶|笛|太鼓|調べ)/, name: '音楽', cat: 'art', note: '良い調べは、胸の奥に染み入ります' },
  { id: 'dance', re: /(踊り|舞|ダンス)/, name: '踊り', cat: 'art', note: '身体で季節や想いを表すものでございます' },
  { id: 'painting', re: /(絵|画|掛け軸|屏風)/, name: '絵', cat: 'art', note: '見るたびに違う心持ちになれます' },
  { id: 'clothes', re: /(服|衣装|着物|衣|ドレス|装い)/, name: '装い', cat: 'thing', note: '色を合わせて選ぶのが楽しゅうございます' },
  { id: 'gem', re: /(宝石|首飾り|指輪|髪飾り|装身具|簪)/, name: '装身具', cat: 'thing', note: '眺めているだけで心が華やぎます' },
  { id: 'perfume', re: /(香水|香|お香|匂い袋)/, name: '香り', cat: 'thing', note: '香りは記憶を呼び覚ますものでございます' },
  { id: 'flower', re: /(花(?!火)|庭の花|薔薇|牡丹|菊|梅|桜|百合|蓮)/, name: 'お花', cat: 'nature', note: '咲く時を知っている花は、けなげでございます' },
  { id: 'sea', re: /(海|浜|港|船)/, name: '海', cat: 'nature', note: '波の音を聞いていると、心が凪いでまいります' },
  { id: 'mountain', re: /(山|峠|森|林)/, name: '山', cat: 'nature', note: '澄んだ空気と緑の匂いが好きでございます' },
  { id: 'river', re: /(川|池|湖|滝)/, name: '水辺', cat: 'nature', note: '水面の光を眺めるのが好きでございます' },
  { id: 'rain', re: /(雨|雷|嵐)/, name: '雨', cat: 'sky', note: '雨音を聞きながらの読書は、贅沢なひとときでございます' },
  { id: 'snow', re: /(雪|吹雪)/, name: '雪', cat: 'sky', note: '一面の白は、息をのむほど美しゅうございます' },
  { id: 'moon', re: /(月見|月が|月を|月の|お月|満月|三日月)/, name: '月', cat: 'sky', note: '同じ月が遠い故郷の空にも昇っていると思うと、心が慰められます' },
  { id: 'star', re: /(星|夜空)/, name: '夜空', cat: 'sky', note: '星を数えているうちに、眠ってしまうことがございます' },
  { id: 'sun', re: /(太陽|日差し|晴れ|夕日|朝日)/, name: '日差し', cat: 'sky', note: '暖かな日差しの中にいると、眠くなってしまいます' },
  { id: 'cat', re: /(猫)/, name: '猫', cat: 'animal', note: '気ままな様子が愛らしゅうございます' },
  { id: 'dog', re: /(犬)/, name: '犬', cat: 'animal', note: '健気に尽くす姿に、親しみを覚えます' },
  { id: 'horse', re: /(馬|乗馬|遠乗り)/, name: '馬', cat: 'animal', note: '大きな瞳が優しゅうございます' },
  { id: 'bird', re: /(鳥|小鳥|鷹|鶯)/, name: '鳥', cat: 'animal', note: '朝のさえずりで目を覚ますのが好きでございます' },
  { id: 'bug', re: /(虫|蜘蛛|蛇)/, name: '虫や蛇', cat: 'animal', note: '少々苦手でございまして……' },
  { id: 'market', re: /(市場|市|商店|店|露店|城下)/, name: '城下の市', cat: 'place', note: '賑わいの中を歩くと、心が弾みます' },
  { id: 'festival', re: /(祭り|祭|宴|祝い|花火)/, name: 'お祭り', cat: 'pastime', note: '灯りと音楽に包まれる夜は、夢のようでございます' },
  { id: 'travel', re: /(旅|旅行|遠出|異国)/, name: '旅', cat: 'pastime', note: '見知らぬ土地の風に吹かれてみとうございます' },
  { id: 'game', re: /(囲碁|将棋|双六|カード|賭け事|遊戯)/, name: '盤上の遊び', cat: 'pastime', note: '先を読むのは難しゅうございますが、面白うございます' },
  { id: 'sword', re: /(剣|刀|武術|弓|鍛錬)/, name: '武芸', cat: 'pastime', note: '凛とした所作に見惚れてしまいます' },
  { id: 'garden', re: /(庭|庭園|花壇|噴水)/, name: 'お庭', cat: 'place', note: '季節ごとに表情を変えるのが楽しゅうございます' },
  { id: 'bath', re: /(湯殿|温泉|風呂)/, name: 'お湯', cat: 'place', note: '湯に浸かると、一日の疲れがほどけてまいります' },
  { id: 'sleep', re: /(昼寝|夢を見|睡眠)/, name: 'お昼寝', cat: 'pastime', note: '午後のうたた寝ほど心地良いものはございません' },
  { id: 'study', re: /(勉強|学問|学び|文字|算術)/, name: '学び', cat: 'pastime', note: '新しいことを覚えるたびに、世界が広がります' },
  { id: 'children', re: /(子供|子ども|赤子)/, name: '子どもたち', cat: 'abstract', note: '無邪気な笑い声は、心を明るくしてくれます' },
  { id: 'war', re: /(戦|戦争|敵|兵|軍)/, name: '戦のこと', cat: 'abstract', note: '争いのない日々が続くことを、毎日祈っております' },
  { id: 'money', re: /(金|お金|財|税|商売|儲)/, name: 'お金のこと', cat: 'abstract', note: '難しいことは存じませんが、館の皆が困らぬよう祈っております' },
  { id: 'politics', re: /(政治|政|王|皇帝|貴族|宮廷|領地)/, name: 'まつりごと', cat: 'abstract', note: '難しいことは存じませんが、ご主人様のお考えなら間違いないと信じております' },
  { id: 'love', re: /(恋|恋愛|結婚|婚礼)/, name: '恋のお話', cat: 'abstract', note: '物語の中の恋に、胸をときめかせることがございます' },
  { id: 'ghost', re: /(幽霊|お化け|怪談|妖怪)/, name: '怪談', cat: 'abstract', note: '夜にひとりで廊下を歩けなくなってしまいます' },
  { id: 'past', re: /(昔|子供の頃|幼い頃|小さい頃|若い頃)/, name: '昔のこと', cat: 'abstract', note: '懐かしゅうございます' },
  { id: 'future', re: /(将来|未来|これから|いつか)/, name: 'これからのこと', cat: 'abstract', note: 'ご主人様と過ごす日々が続けば、それで十分でございます' },
];

const FEELINGS: [Feeling, RegExp][] = [
  ['sleepless', /(眠れな|寝付けな|寝不足)/],
  ['sad', /(悲し|かなし|辛い|つらい|泣き|落ち込|へこん|がっかり|残念)/],
  ['angry', /(腹が立|むかつ|ムカつ|頭にく|苛々|イライラ|怒っ|許せな|腹立)/],
  ['bored', /(退屈|暇だ|ひまだ|つまらな|やることがな)/],
  ['anxious', /(不安|心配だ|怖い|こわい|緊張|眠れな)/],
  ['excited', /(楽しみ|わくわく|ワクワク|待ち遠し)/],
  ['happy', /(嬉しい|うれしい|楽しかった|楽しい|幸せ|最高|良いことがあ|いいことがあ)/],
  ['tired', /(疲れた|くたびれ|しんどい|だるい|へとへと|眠い)/],
  ['lonely', /(寂しい|さみしい|ひとりで|独りで)/],
  ['hungry', /(腹が減|お腹が空|お腹すい|腹へっ|腹減)/],
  ['busy', /(忙しい|手が回らな|追われ)/],
  ['weary', /(面倒|めんどう|億劫|やる気が出な|気が進まな)/],
];

const TIME_WORDS = /^(今日は?|昨日は?|一昨日は?|今朝は?|昨夜は?|さっき|先ほど|先日|明日は?|明後日は?|今度|来週|今夜は?|この前|最近)(、)?/;
const ME = /^(俺|おれ|私|わたし|わし|僕|ぼく|余|自分|我)(は|も|が)/;
const YOU = /(お前|おまえ|君|きみ|そなた|あなた|貴女|貴方|そち)(は|も|が|って|の)/;

/** 動詞の前の「〜を／〜に／〜へ…」から、話題の語句を取り出す */
function nounBefore(t: string, idx: number) {
  let head = t.slice(0, idx).replace(/(を|に|へ|で|と|が|は|まで|から)$/, '');
  head = head.replace(TIME_WORDS, '').replace(ME, '');
  // 「今日は」「俺は」「、」より後ろだけを見る
  head = head.split(/[、。！？]/).pop()!;
  const cut = head.lastIndexOf('は');
  if (cut >= 0 && cut < head.length - 1 && !/(では|には|とは)$/.test(head.slice(0, cut + 1))) head = head.slice(cut + 1);
  const n = head.replace(/^(また|少し|ちょっと|一緒に|ひとりで|皆で|久しぶりに|初めて|今日|昨日|さっき)/, '').slice(-12);
  return n.length >= 1 && !/^(何|なに|どこ|誰|だれ|いつ|それ|これ|あれ)$/.test(n) ? n : null;
}

export const HARSH = /(殴|叩|蹴|殺|死ね|消えろ|黙れ|罰を|鞭|痛めつけ)/;

export function parse(raw: string): Parsed {
  const t = normalize(raw);
  const question = /(？|か$|かい$|かな$|の$|だろう|でしょう|ですか|ますか)/.test(t) || /(何|なに|どこ|誰|だれ|いつ|どう|なぜ|どんな|どれ)/.test(t);
  const request = /(してくれ|してほしい|して欲しい|ください|しよう|しないか|してみて|頼む|せよ|しろ$)/.test(t);
  const laugh = /(笑|ははは|あはは|ふふ|w{2,}$|ｗ)/.test(t);
  const silent = /^[…\.。、]*$/.test(t);
  let verb: Parsed['verb'] = null; let at = -1;
  for (const v of VERBS) { const m = t.match(v.re); if (m && m.index !== undefined) { verb = v.id; at = m.index; break; } }
  const tense: Parsed['tense'] = verb == null ? null
    : /(たい|たくて|行きた|みたい)/.test(t) ? 'want'
    : /(明日|今度|来週|明後日|今夜|つもり|予定|ようと思|てくる$|てくる[。！よ]|て来る|てまいる)/.test(t) ? 'plan'
    : /(た|だ|てき|てた|ていた)[。！]*$|(た|だ)(よ|な|ぞ|ぜ|ね)[。！]*$|(てきた|ってきた)/.test(t) ? 'past' : 'now';
  const noun = at > 0 ? nounBefore(t, at) : null;
  const particle = at > 0 ? (t.slice(0, at).match(/(を|に|へ|で|と|が|は|まで|から)$/)?.[1] ?? null) : null;
  const subject = ME.test(t) || /^(俺|私|僕|わし|余)/.test(t) ? 'me' : YOU.test(t) ? 'you' : null;
  let feeling: Feeling | null = null;
  for (const [f, re] of FEELINGS) if (re.test(t)) { feeling = f; break; }
  const event = /(喧嘩|失敗|負け|怪我|病気|風邪|失くし|無くし|壊れ|壊し|折れ|叱られ|怒られ|振られ|盗まれ|損をし|転ん)/.test(t) ? 'bad' as const : /(勝っ|勝ち|成功|褒められ|釣れ|手に入れ|当たっ|うまくいっ|上手くいっ|間に合っ)/.test(t) ? 'good' as const : null;
  const brag = /(すごい|凄い|見事|大した)(だろ|でしょ)|どうだ[！]?$/.test(t);
  const invite = /(一緒に|ともに|共に).*(しよう|行こう|やろう|しないか|行かないか|どうだ)|(しよう|行こう|やろう)[。！]*$/.test(t) || /(一緒に|ともに|共に).*たい(な|ね|ものだ|のだが|んだが)?[。！]*$/.test(t);
  const negative = /(ない|なかった|ません|ず[。、]|じゃない|ではない|いや)/.test(t);
  let qtype: QType | null = null;
  if (question) {
    if (/(嫌い|苦手)/.test(t)) qtype = 'dislike';
    else if (/(好き|好む|好みは)/.test(t)) qtype = 'like';
    else if (/(こと(が|は)?ある|経験)/.test(t)) qtype = 'experience';
    else if (/(最近|近頃|変わったこと|何かあった)/.test(t)) qtype = 'recent';
    else if (/(どう思|どうだ|どう？|いかが|感想)/.test(t)) qtype = 'opinion';
    else if (/(得意|できる|出来る|上手|(引け|弾け|乗れ|泳げ|書け|読め|作れ|歌え|踊れ|使え|射れ|描け|縫え)る)/.test(t)) qtype = 'can';
    else if (/(欲しい|ほしい|したい|やりたい|行きたい)/.test(t)) qtype = 'want';
    else if (/(何を?して|なにして|何してる)/.test(t)) qtype = 'whatDoing';
    else if (/(最近|近頃|変わったこと|何かあった)/.test(t)) qtype = 'recent';
    else if (/(なぜ|なんで|どうして)/.test(t)) qtype = 'why';
    else if (/(どこ)/.test(t)) qtype = 'where';
    else if (/(誰|だれ)/.test(t)) qtype = 'who';
    else if (/(いつ)/.test(t)) qtype = 'when';
    else if (/(どう|どんな|どのよう)/.test(t)) qtype = 'how';
    else if (/(何|なに)/.test(t)) qtype = 'what';
    else qtype = 'yn';
  }
  const topic = TOPICS.find((x) => x.re.test(t)) ?? null;
  return { t, question, request, verb, tense, noun, particle, subject, feeling, negative, event, brag, invite, qtype, laugh, silent, topic };
}

/** 「〜は好きか」の〜を取り出す（辞書にない語にも答えるため） */
export function askedNoun(t: string) {
  const m = t.match(/^(?:お前は|そなたは|君は|あなたは)?(.{1,12}?)(?:は|が|って|を)(?:好き|嫌い|苦手|得意|どう思|したことが?ある|見たことが?ある|行ったことが?ある|食べたことが?ある|できる|上手)/);
  const n = m?.[1]?.replace(/^(何|なに)$/, '');
  return n && n.length >= 1 ? n : null;
}
