// Version 91:手元の会話(Claude が使えないときの返事、と Claude に渡す「気持ちの向き」)。
// 前の版は、話しかけた言葉の中身に関係なく、間柄ごとの決まった一言を返していた(同じ言葉のくり返し)。
// ここでは、言葉の中身(あいさつ・質問・ほめ言葉・話題・悩み・別れ など)を読んで、その人の性格・間柄・気持ち・記憶に合わせて返す。
// 直前に言った言葉は、くり返さない。
import type { Temper } from "./palaceText";

export type LocalExpr = "normal" | "smile" | "joy" | "sad" | "angry" | "puzzled" | "surprised" | "shy";

export interface LocalCtx {
  name: string;
  temper: Temper;
  /** 間柄 0(初対面)〜4(恋人・妃) */
  stage: number;
  /** 相手への呼びかけ(楊玄さま・陛下 など) */
  sire: string;
  said: string;
  /** 好きなもの(言葉) */
  likes: string[];
  /** 得意なこと(言葉) */
  art: string;
  job: string;
  origin: string;
  /** 0 朝 1 昼 2 夕 3 夜 */
  slot: number;
  /** 0 春 1 夏 2 秋 3 冬 */
  season: number;
  /** 気持ち(数値。無ければ穏やか) */
  feel?: { anger: number; loneliness: number; happiness: number; love: number; anxiety: number; discontent: number } | null;
  quarrel?: boolean;
  /** 覚えている、相手の好きなもの */
  knows?: string[];
  /** この人が最近言った言葉(くり返さないため) */
  recentHer?: string[];
  /** この人のほうから出す話題(宮の「話す」の文など) */
  topic?: string;
  /** 何度目の言葉か(言い回しを選ぶため) */
  turn?: number;
}

type Lines = { p: string[]; c: string[] };
const L = (p: string[], c: string[] = p): Lines => ({ p, c });

/** 性格ごとの、しぐさ(地の文) */
const ACT: Record<Temper, Record<"warm" | "shy" | "think" | "sad" | "cold", string[]>> = {
  gentle: { warm: ["(やわらかく微笑んで)", "(目を細めて)"], shy: ["(頬を染めて)", "(そっと目を伏せて)"], think: ["(少し首をかしげて)", "(静かにうなずいて)"], sad: ["(まつげを伏せて)"], cold: ["(困ったように眉を下げて)"] },
  cheerful: { warm: ["(ぱっと顔を輝かせて)", "(くすくす笑って)"], shy: ["(あわてて手をふって)", "(耳まで赤くして)"], think: ["(うーんと腕を組んで)", "(身を乗り出して)"], sad: ["(しゅんとして)"], cold: ["(ぷいと横を向いて)"] },
  shy: { warm: ["(はにかんで)", "(小さく笑って)"], shy: ["(袖で顔を隠して)", "(うつむいて)"], think: ["(少し考えてから)", "(小さな声で)"], sad: ["(唇をかんで)"], cold: ["(目をそらしたまま)"] },
  clever: { warm: ["(口の端で笑って)", "(面白そうに)"], shy: ["(ふいと目をそらして)", "(咳ばらいをして)"], think: ["(扇を口元にあてて)", "(じっと見返して)"], sad: ["(遠くを見て)"], cold: ["(冷ややかに)"] },
  proud: { warm: ["(ほんの少し口元をゆるめて)", "(あごを上げて)"], shy: ["(つんと顔をそむけて)", "(頬をかすかに染めて)"], think: ["(腕を組んで)", "(値踏みするように)"], sad: ["(背を向けて)"], cold: ["(冷たい目で)"] },
  devoted: { warm: ["(うれしそうに寄りそって)", "(まっすぐに見つめて)"], shy: ["(胸に手をあてて)", "(頬を染めて)"], think: ["(真剣な顔で)", "(じっと耳を傾けて)"], sad: ["(目をうるませて)"], cold: ["(さみしそうに)"] },
};

const SEASON = ["春", "夏", "秋", "冬"];
const SEASON_THING = ["桃の花", "蓮の花", "月", "雪"];
const TIME_WORD = ["朝", "お昼", "夕暮れ", "夜"];

/** 話題(言葉の中に出たら、その話をする) */
const TOPICS: { re: RegExp; key: string; lines: Lines }[] = [
  { re: /茶/, key: "茶", lines: L(["お茶ですか。淹れ方ひとつで、香りがまるで変わるのですよ。", "温かいお茶は、心までほどけますね。{sire}は濃いのと薄いの、どちらがお好き?"], ["お茶、淹れましょうか。{sire}の好みは、もう覚えていますから。", "二人で飲むお茶は、どうしてこんなにおいしいのかしら。"]) },
  { re: /酒|飲み/, key: "酒", lines: L(["お酒は……少しだけなら。飲みすぎは、体に毒ですよ。", "酔った人の話は、だいたい同じ話のくり返しですもの。"], ["一杯だけ、お付き合いします。……でも、酔ったふりはなしですよ。", "{sire}が酔ったら、介抱するのはわたしなんですからね。"]) },
  { re: /詩|書物|本|文字|字/, key: "詩", lines: L(["詩は、言えないことを言うためにあるのだと思います。", "どんな書がお好きですか。わたしは、短くて胸に残るものが好きです。"], ["いつか、{sire}のことを詩にしてもいいですか。……恥ずかしいから、読ませませんけど。", "夜にひとりで読む書は、少し寂しいのです。"]) },
  { re: /笛|琴|琵琶|楽|曲|歌/, key: "楽", lines: L(["音は、言葉より正直です。弾く人の気持ちが、そのまま出ますから。", "一曲いかがですか。……下手でも笑わないでくださいね。"], ["{sire}のためだけに、一曲。目を閉じて聞いてください。", "この曲を聞くと、初めて会った日を思い出すんです。"]) },
  { re: /舞|踊/, key: "舞", lines: L(["舞は、体で書く詩のようなものです。", "回るたびに、世界が少しずつ変わって見えるんです。"], ["{sire}の前でだけは、心のままに舞えます。", "見ていてくださるなら、いつまでも舞っていられます。"]) },
  { re: /花|桃|梅|蓮|菊|蘭/, key: "花", lines: L(["花は、咲いている時間が短いから、いとおしいのでしょうね。", "{season}の花なら、川のそばの道がいちばんきれいです。"], ["いつか、二人で花を見に行きませんか。", "花を見ると、{sire}に見せたくなるんです。"]) },
  { re: /月|星|夜空/, key: "月", lines: L(["今夜の月は、ずいぶん明るいですね。", "星を見ていると、自分の悩みが小さく思えます。"], ["同じ月を見ていると思えば、離れていても寂しくありません。", "月がきれいですね。……{sire}と見るから、なおさら。"]) },
  { re: /雨|雪|風|寒|暑|天気|晴れ/, key: "天気", lines: L(["{season}は、空の色が日ごとに違いますね。", "体を冷やさないでくださいね。風邪は、こじらせると長いですから。"], ["寒い日は、そばにいてくだされば温かいのに。", "雨の音、嫌いじゃないんです。{sire}が隣にいると、特に。"]) },
  { re: /戦|軍|兵|遠征|敵/, key: "戦", lines: L(["戦のお話は……少し怖いです。皆、無事に帰れるとよいのですが。", "勝っても負けても、泣く人はいるものです。"], ["戦には、行かないで……とは言えません。でも、必ず帰ってきてください。", "{sire}が戦に出ている間、毎晩祈っていました。"]) },
  { re: /馬|狩|弓/, key: "馬", lines: L(["馬に乗って遠くまで駆けたら、気持ちがいいでしょうね。", "弓を引く姿は、凛としていて素敵です。"], ["今度、馬に乗せてください。……しっかりつかまっていますから。", "狩りもいいけれど、怪我だけはしないでくださいね。"]) },
  { re: /故郷|家族|父|母|兄|姉|弟|妹|家/, key: "家", lines: L(["{origin}の家のことを、ときどき思い出します。", "家族は、離れてみて初めてありがたさがわかりますね。"], ["いつか、{sire}をわたしの家族に会わせたいな。", "{sire}のご家族の話も、聞かせてください。"]) },
  { re: /旅|西域|都|長安|洛陽|建康|遠く/, key: "旅", lines: L(["遠い国の話を聞くと、胸がどきどきします。", "{sire}は、いろいろな所を見てこられたのでしょうね。"], ["いつか一緒に、遠くへ旅をしてみたい。", "どこへ行っても、帰る所が{sire}のそばなら、怖くありません。"]) },
  { re: /食|饅頭|菓子|腹|料理|甘い/, key: "食", lines: L(["お腹が空いているなら、何か持ってきましょうか。", "甘いものを食べると、それだけで少し幸せになれますね。"], ["今度、わたしが作ったものを食べてください。……おいしいかは、保証しませんけど。", "一緒に食べると、なんでもおいしいんです。"]) },
  { re: /仕事|政|商売|店|忙し/, key: "仕事", lines: L(["お忙しいのですね。でも、無理はしないでくださいね。", "働き者の手をしていますね。"], ["お仕事の話、もっと聞かせて。{sire}が何を考えているのか、知りたいの。", "疲れたら、ここで休んでいってください。"]) },
];

/** 言い回しを選ぶ。最近言った言葉と同じ書き出しのものは避ける(fill で埋めてから比べる) */
function pick(arr: string[], seed: number, avoid: string[] = [], fill: (t: string) => string = (t) => t): string {
  const head = (t: string): string => fill(t).replace(/^[((][^))]*[))]/, "").slice(0, 10);
  const ok = arr.filter((x) => !avoid.some((a) => a.includes(head(x))));
  const list = ok.length ? ok : arr;
  return list[Math.abs(seed) % list.length];
}

function hash(s: string): number {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

/** 話しかけた言葉の種類 */
export type Intent =
  | "rude" | "apology" | "greet" | "bye" | "thanks" | "praise" | "love" | "invite" | "tired" | "promise"
  | "askLike" | "askHome" | "askJob" | "askHow" | "askDoing" | "askName" | "askMe" | "myLike" | "question" | "agree" | "laugh" | "topic" | "other";

export function intentOf(said: string): Intent {
  const s = said.replace(/\s/g, "");
  if (/黙れ|うるさい|醜い|馬鹿|ばか者|下がれ|従え|卑しい|消えろ|邪魔/.test(s)) return "rude";
  if (/ごめん|すまな|悪かった|許して|申し訳/.test(s)) return "apology";
  if (/(俺|私|わたし|僕|朕)の?こと(を|は)?.*(好き|どう思)|(俺|私|僕)を(好き|どう)/.test(s)) return "askMe";
  if (/好きな(もの|物|こと|花|食べ物|色|季節)|何が好き|趣味|楽しみは/.test(s)) return "askLike";
  if (/どこ(から|の生まれ|の出|で生まれ)|出身|故郷はどこ/.test(s)) return "askHome";
  if (/何の仕事|どんな仕事|仕事は(何|なに)/.test(s)) return "askJob";
  if (/元気(か|？|\?|だった|にして)|調子(は|どう)|大丈夫(か|？|\?)|変わりない/.test(s)) return "askHow";
  if (/何(を)?して(いる|いた|る|た)|何してる/.test(s)) return "askDoing";
  if (/名(前|は何)|何という名/.test(s)) return "askName";
  if (/(が|は|も)(大|一番|いちばん)?好き(だ|です|なんだ|なの)?[。!！]?$/.test(s) && !/君|きみ|お前|そなた|あなた/.test(s)) return "myLike";
  if (/愛して|好きだ|好きです|お前が好き|君が好き|そなたが好き|会いたかった|恋しかった/.test(s)) return "love";
  if (/綺麗|きれい|美しい|可愛い|かわいい|似合|素敵|上手|見事|いい声|いい香り/.test(s)) return "praise";
  if (/ありがと|感謝|助かった|恩に着る/.test(s)) return "thanks";
  if (/(また|必ず|きっと|明日|次)[^。]{0,8}(会いに|来る|来よう|戻る)|約束/.test(s)) return "promise";
  if (/さようなら|さらば|もう行く|そろそろ(行|帰|戻)|帰る|おやすみ/.test(s)) return "bye";
  if (/一緒に|行こう|行かないか|歩こう|散歩|見に行|食べに|飲みに|付き合/.test(s)) return "invite";
  if (/疲れ|つらい|辛い|苦しい|悲しい|眠れ|悩|寂し/.test(s)) return "tired";
  if (/^(こんにち|こんばん|おはよう|やあ|よう|久しぶり|ひさしぶり|元気そう)/.test(s)) return "greet";
  if (/^(うん|ああ|そうか|そうだな|なるほど|へえ|ふむ|そうだね|確かに)/.test(s) && s.length <= 8) return "agree";
  if (/笑|冗談|ははは|ふふ|面白/.test(s)) return "laugh";
  if (TOPICS.some((t) => t.re.test(s))) return "topic";
  if (/[?？]$|か[。]?$|の[?？。]?$|だろう[?？。]?$/.test(s)) return "question";
  return "other";
}

const BASE: Record<Exclude<Intent, "topic" | "myLike">, Lines & { e: LocalExpr; act: keyof (typeof ACT)["gentle"] }> = {
  rude: { ...L(["……そういう言い方は、好きではありません。", "その言葉は、聞かなかったことにします。"], ["……どうして、そんなことを言うの。", "今の言葉、少し傷つきました。"]), e: "angry", act: "cold" },
  apology: { ...L(["……もういいです。次から、気をつけてくださいね。", "謝ってくださるなら、それで十分です。"], ["……ずるい人。そんな顔で謝られたら、許すしかないじゃない。", "もう怒っていません。……少しだけしか。"]), e: "smile", act: "warm" },
  greet: { ...L(["{time}から、ようこそ。今日はどうなさいました?", "あら、{sire}。お変わりありませんか。"], ["待っていました、{sire}。", "来てくれたのね。……顔を見たら、ほっとしました。"]), e: "smile", act: "warm" },
  bye: { ...L(["お気をつけて。また、お話しできるといいですね。", "はい。今日は、ありがとうございました。"], ["……もう行ってしまうの? 次は、早く来てくださいね。", "見送りますね。……背中が見えなくなるまで。"]), e: "sad", act: "sad" },
  thanks: { ...L(["お礼を言われるようなことは、何も。", "そう言っていただけると、うれしいです。"], ["わたしのほうこそ、いつもありがとう。", "{sire}の役に立てたなら、それで十分。"]), e: "smile", act: "warm" },
  praise: { ...L(["まあ……お上手ですね。どなたにでも、そう言っているのでしょう?", "そんな……ほめても、何も出ませんよ。"], ["……{sire}にそう言われるのが、いちばんうれしい。", "もう。そういうことを、急に言わないで。"]), e: "shy", act: "shy" },
  love: { ...L(["……え? そ、そういうことは、軽々しく言うものではありません。", "からかわないでください。……本気にしてしまいますよ。"], ["わたしも……同じ気持ちです。", "……知っています。でも、何度でも聞きたい。"]), e: "shy", act: "shy" },
  invite: { ...L(["お誘い……ですか。少しだけなら。", "{time}ですし、少しくらいなら構いませんよ。"], ["はい、喜んで。どこへでも、ついて行きます。", "やった。……あ、いえ。はい、行きましょう。"]), e: "joy", act: "warm" },
  tired: { ...L(["お疲れなのですね。少し、ここで休んでいってください。", "何かあったのですか。わたしでよければ、聞きますよ。"], ["無理をしないで。……ここでは、強がらなくていいの。", "話してください。全部、聞きますから。"]), e: "sad", act: "think" },
  promise: { ...L(["……約束ですよ。忘れたら、許しませんから。", "はい。待っています。"], ["きっとですよ。指を、からめてください。", "その言葉だけで、待つのが楽しみになります。"]), e: "smile", act: "warm" },
  askLike: { ...L(["わたしですか? {like}が好きです。それから、{art}も少し。", "そうですね……{like}でしょうか。{sire}は?"], ["{like}と……それから、{sire}と過ごす時間。", "知っているくせに。……{like}ですよ。"]), e: "smile", act: "think" },
  askHome: { ...L(["{origin}の生まれです。小さいころのことは、今でもよく夢に見ます。", "{origin}から来ました。{sire}は、行ったことがありますか?"], ["{origin}です。いつか、一緒に行ってみたいな。"]), e: "smile", act: "think" },
  askJob: { ...L(["{job}をしております。たいしたことはしていませんけれど。", "わたしは{job}です。毎日、それなりに忙しいんですよ。"], ["{job}です。……知っているでしょう?"]), e: "smile", act: "warm" },
  askHow: { ...L(["おかげさまで、元気にしております。", "ええ、変わりなく。{sire}こそ、顔色がすぐれないようですが?"], ["{sire}の顔を見たら、元気になりました。", "元気ですよ。……会えない日は、少し寂しかったけれど。"]), e: "smile", act: "warm" },
  askDoing: { ...L(["{time}は、たいてい{art}の稽古をしています。", "ちょうど、ぼんやりしていたところです。"], ["{sire}のことを考えていました。……なんて、言わせないでください。", "{art}を少し。でも、ちっとも身が入らなくて。"]), e: "smile", act: "think" },
  askName: { ...L(["{name}と申します。覚えていてくださいね。"], ["{name}ですよ。忘れたのですか?……もう。"]), e: "puzzled", act: "think" },
  askMe: { ...L(["{sire}のこと、ですか? ……不思議な方だと思っています。", "まだ、よくわかりません。でも、嫌いではありませんよ。"], ["言わなくても、わかっているくせに。", "……大切な人です。いちばん。"]), e: "shy", act: "shy" },
  question: { ...L(["{what}……ですか。そうですね、少し考えさせてください。", "難しいことを聞かれますね。わたしなら……思ったとおりにします。"], ["{sire}はどう思うの? 先に聞かせて。", "うーん……{sire}と同じ考えだったら、うれしいな。"]), e: "puzzled", act: "think" },
  agree: { ...L(["ええ。……それで、{sire}はどう思われたのです?", "ふふ。{sire}は、聞き上手ですね。"], ["うん。……もっと、話していたいな。", "そうでしょう? わかってくれると思った。"]), e: "smile", act: "warm" },
  laugh: { ...L(["ふふ、おかしな方。", "そんなに笑わせないでください。"], ["もう、笑わせないで。お腹が痛い。", "{sire}といると、笑ってばかり。"]), e: "joy", act: "warm" },
  other: { ...L(["そうなのですね。もっと聞かせてください。", "{what}……ですか。{sire}のお話は、いつも面白いです。", "ふうん。それで、どうなったのです?"], ["{sire}の話なら、なんでも聞きたい。", "それで? 続きを聞かせて。", "{what}のこと、わたしも気になります。"]), e: "smile", act: "think" },
};

/** 言葉から、話の手がかりの語を一つ取る(「〜ですか」と聞き返すため) */
function wordOf(said: string): string {
  const s = said.replace(/[「」『』、。!?！？…・()()\s]/g, " ");
  const cand = s.match(/[一-鿿゠-ヿ]{2,6}/g) ?? [];
  const stop = /^(今日|昨日|明日|本当|自分|今度|最近|一緒|何故|大丈夫)$/;
  const w = cand.filter((x) => !stop.test(x)).sort((a, b) => b.length - a.length)[0];
  return w ?? "そのお話";
}

/** 手元の返事(Claude を使わないとき)。返すのは、言葉(地の文をふくむ)と表情 */
export function localReply(c: LocalCtx): { text: string; expr: LocalExpr; intent: Intent } {
  const intent = intentOf(c.said);
  const close = c.stage >= 3;
  const seed = hash(c.said) + (c.turn ?? 0) * 7;
  const avoid = c.recentHer ?? [];
  const f = c.feel;
  const fill = (t: string): string =>
    t.replace(/\{sire\}/g, c.sire).replace(/\{name\}/g, c.name).replace(/\{like\}/g, c.likes[0] ?? "花").replace(/\{art\}/g, c.art || "針仕事")
      .replace(/\{job\}/g, c.job).replace(/\{origin\}/g, c.origin).replace(/\{season\}/g, SEASON[c.season] ?? "春").replace(/\{time\}/g, TIME_WORD[c.slot] ?? "昼").replace(/\{what\}/g, wordOf(c.said));
  // しぐさは、直前の二言で使ったものを避ける。言葉が短い相づちのときは、しぐさを付けないこともある
  const act = (k: keyof (typeof ACT)["gentle"]): string => {
    const opts = ACT[c.temper]?.[k] ?? ACT.gentle[k];
    const last2 = avoid.slice(-2).join("");
    const fresh = opts.filter((x) => !last2.includes(x));
    if (!fresh.length) return "";
    return fresh[Math.abs(seed) % fresh.length];
  };

  // 気持ちが荒れているとき(喧嘩・怒り):謝る・ほめる以外は、そっけない
  if ((c.quarrel || (f && f.anger >= 60)) && intent !== "apology" && intent !== "rude") {
    const t = pick(["……今は、あまり話したくありません。", "……そうですか。", "何か、わたしに言うことがあるのではありませんか。", "……知りません。"], seed, avoid, fill);
    return { text: `${act("cold")}${t}`, expr: "angry", intent };
  }

  let body: string;
  let expr: LocalExpr;
  let a: keyof (typeof ACT)["gentle"];
  if (intent === "topic") {
    const tp = TOPICS.find((t) => t.re.test(c.said))!;
    body = pick(close ? tp.lines.c : tp.lines.p, seed, avoid, fill);
    expr = "smile";
    a = "think";
  } else if (intent === "myLike") {
    const what = (/([^\s、。!?！？「」]{1,10}?)(?:が|は|も)(?:大|一番|いちばん)?好き/.exec(c.said)?.[1] ?? "それ").replace(/^(俺|私|わたし|僕|朕|わし)(は|も)?/, "");
    const same = c.likes.some((l) => l.includes(what) || what.includes(l));
    body = same ? `${what}! わたしも大好きなんです。……気が合いますね。` : pick([`${what}がお好きなのですね。覚えておきます。`, `${what}……${close ? "今度、一緒に楽しみましょう" : "どんなところがお好きなのです?"}`], seed, avoid, fill);
    expr = same ? "joy" : "smile";
    a = "warm";
  } else {
    const b = BASE[intent];
    body = pick(close ? b.c : b.p, seed, avoid, fill);
    expr = b.e;
    a = b.act;
  }
  // 気持ちを添える(久しく会えず寂しかった・機嫌が良い)
  if (intent === "greet" && f && f.loneliness >= 60) {
    body = close ? `……やっと、来てくれた。ずっと待っていたのですよ。` : `お久しぶりです。もう、いらっしゃらないのかと思っていました。`;
    expr = "sad";
    a = "sad";
  }
  // 相手の好きなものを覚えていれば、ときどき触れる
  const k = c.knows?.[0];
  if (k && (intent === "agree" || intent === "other" || intent === "askDoing") && Math.abs(seed) % 3 === 0 && !avoid.some((x) => x.includes(`${k}がお好き`))) body += ` そういえば、${c.sire}は${k}がお好きでしたね。`;
  // 宮の「話す」の話題(その人のほうから出す話)
  if (c.topic && (intent === "greet" || intent === "agree") && !avoid.some((x) => x.includes(c.topic!.slice(0, 10)))) body += ` ${c.topic}`;
  // 季節の話(あいさつのとき、たまに)
  if (intent === "greet" && Math.abs(seed) % 4 === 1) body += ` ${SEASON[c.season]}は、${SEASON_THING[c.season]}がきれいですね。`;
  return { text: `${act(a)}${fill(body)}`, expr, intent };
}

/** 返事の先頭の地の文「(…)」を、言葉と分ける(画面で、かぎかっこの外に出すため) */
export function splitAct(text: string): { act: string; words: string } {
  const m = /^\s*[((]([^))]{1,30})[))]\s*/.exec(text);
  return m ? { act: m[1], words: text.slice(m[0].length) } : { act: "", words: text };
}
