// Version 73:劉皓の漢の後宮(2D・恋愛の段階・寝所・懐妊・出産・後宮の人間関係・6人の物語)。設計は docs/v73-harem-design.md。
//
// 守ること(後宮の決まりはこれまでどおり):
// ・相手は成人(18歳以上)だけ。近親・ほかの人の妻は相手にしない(PalaceSystem.romanceBlock)。
// ・後宮に入ること・寝所に召されることは、本人が決める。断られても罰はなく、その気持ちを尊重して時を置く。
// ・表現の範囲:性的な行為・体を具体的に書かない。夜は「灯りを落とす・帳が下りる・衣ずれ・ぬくもり」で気配だけを書き、暗転する。
// ・出産で悲しい出来事(難産など)は入れない(遊ぶ人と決めたこと)。
// ・6人はすべて架空の人物(史実の人物ではない)。
import { persons, scenario } from "../data";
import type { Person } from "../data/types";
import type { Campaign } from "./Campaign";
import { surnameOf } from "./loyalty";
import type { PalaceNpc, PalaceSystem } from "./palace";
import type { Art, Expr, Gift, Hope, Temper } from "./palaceText";
import { chance } from "./spoils";

export type HeroId = "H0" | "H1" | "H2" | "H3" | "H4" | "H5";
export const HERO_IDS: HeroId[] = ["H0", "H1", "H2", "H3", "H4", "H5"];
/** 漢の後宮の位(低い順)。昭儀は一人だけ */
export const HAN_RANKS = ["美人", "容華", "貴人", "婕妤", "昭儀"];
/** 恋愛の段階 */
export const STAGE_LABEL = ["", "面識", "親しい", "想いあう", "恋仲", "寵妃"];
/** 劉皓の人物の ID(後宮の6人の物語は、劉皓の代だけ) */
export const LIU_HAO = "vh_liu_hao";

export interface Line { t: string; e?: Expr }
export interface Choice { id: string; label: string; reply: string; e: Expr; romance?: number; trust?: number; intimacy?: number }
export interface Episode { need: number; title: string; cg?: "hands" | "kiss"; where: string; lines: Line[]; choices: Choice[] }

export interface HeroDef {
  id: HeroId;
  name: string;
  born: number;
  /** 後宮に入るときの位 */
  title: string;
  people: string;
  temper: Temper;
  art: Art;
  artText: string;
  likes: Gift[];
  dislikes: Gift[];
  hope: Hope;
  origin: string;
  bio: string;
  robe: string;
  trim: string;
  /** 後宮での日数(皇帝生活に入ってから)。この日数がたつと、後宮に入る話が来る */
  enterDay: number;
  /** 入る話の来かた(一覧に出す) */
  how: string;
  meet: { title: string; where: string; lines: Line[]; ask: string; yes: string; no: string };
  summon: { accept: string; hesitate: string; decline: string };
  /** Version 89:後宮に入ったときの気持ち(無ければ、ふだんの値)。秦瑠璃は、出会ったときから劉皓にぞっこん */
  start?: { intimacy: number; trust: number; romance: number; mood: number };
  /** Version 89:後宮に入る話を、本人が心から望んでいる(1度目で必ず受ける。それでも決めるのは本人の言葉で示す) */
  eager?: boolean;
  morning: string;
  news: string;
  child: string;
  /** 寵愛が偏ったとき・陰口を言われたときなど(なければ出さない) */
  jealous?: string;
  slur?: string;
  neglect?: string;
  episodes: Episode[];
}

const ch = (id: string, label: string, reply: string, e: Expr, eff: Partial<Pick<Choice, "romance" | "trust" | "intimacy">>): Choice => ({ id, label, reply, e, ...eff });

export const HEROES: HeroDef[] = [
  {
    id: "H0", name: "謝蓉", born: 282, title: "皇后", people: "漢", temper: "gentle", art: "poetry", artText: "書と政務", likes: ["books", "flowers"], dislikes: ["sweets"], hope: "serve",
    origin: "陳郡", bio: "陳郡謝氏の娘と伝えられる(架空)。劉皓の正室。聡明で控えめ。", robe: "#8a1f1f", trim: "#e8c860", enterDay: 0, how: "劉皓の正室(はじめから後宮にいる)",
    meet: {
      title: "婚礼の夜の灯り", where: "皇后の宮殿", ask: "", yes: "", no: "",
      lines: [
        { t: "皇后の宮殿に、遅くまで灯りがともっていた。謝蓉は、襄陽から届いた文を几に重ねたまま、顔を上げた。" },
        { t: "「覚えておいでですか。婚礼の夜、陛下はこの灯りの前で、天下の地図を広げてくださいました」", e: "smile" },
        { t: "「あのころは楚の王后で……いまは、漢の皇后。呼び名が変わるたび、陛下が少し遠くなる気がいたします」", e: "sad" },
      ],
    },
    summon: { accept: "……はい。今宵は、皇后ではなく、ただの蓉として参ります", hesitate: "今宵は、襄陽からの文が気にかかって……。明日の夜では、いけませぬか", decline: "陛下のお心は、今宵は別のところにおありでしょう。……お休みなさいませ" },
    morning: "鏡の前で髪を結い直していた謝蓉は、ふり返らないまま言った。「……今朝は、お顔を見られませぬ」",
    news: "陛下。……この子が、漢の明日を見る子でありますように",
    child: "謝蓉は御子を胸に抱き、陛下を見上げた。「この子の目、陛下に似ておりますでしょう」",
    neglect: "陛下がどなたを召されても、それは陛下のお心のまま。……ただ、この宮の灯りは、毎晩ともしております",
    episodes: [
      { need: 2, title: "二人きりの夕餉", where: "皇后の宮殿", lines: [{ t: "政務のあと、謝蓉が自ら膳を整えて待っていた。蘭の鉢が、灯りに揺れている。" }, { t: "「今日は、皇后の務めの話はいたしません。……陛下のお好きな羹を、覚えておりましたので」", e: "smile" }],
        choices: [ch("eat", "一緒に食べ、昔話をする", "「襄陽の小さな屋敷で、二人で粥をすすった冬を……覚えておいでで、うれしゅうございます」", "joy", { intimacy: 6, romance: 4 }), ch("work", "つい政務の相談をしてしまう", "「……ふふ。陛下は、やはり陛下ですね。では、一つだけお聞きします」", "smile", { trust: 6 }), ch("thank", "留守を守ってくれた礼を言う", "「礼など。……でも、言葉にしてくださると、こんなに胸が温かいものなのですね」", "shy", { romance: 6, trust: 2 })] },
      { need: 3, title: "手を包む", cg: "hands", where: "皇后の宮殿", lines: [{ t: "夕暮れ。謝蓉が、劉皓の手を両手で包んだ。いつもより、指先が冷たい。" }, { t: "「戦の知らせを聞くたび、この手がご無事か、数えておりました」", e: "sad" }],
        choices: [ch("hold", "その手を握り返す", "謝蓉は額を、そっと劉皓の肩に寄せた。「……しばらく、このままで」", "shy", { romance: 8, trust: 4 }), ch("promise", "「もう心配はかけぬ」と約束する", "「……そのお言葉、蓉は信じます。何度でも」", "smile", { trust: 8 }), ch("joke", "「冷たい手だ」と笑う", "「まあ。……では、温めてくださいませ」", "joy", { intimacy: 6, romance: 4 })] },
      { need: 4, title: "帳のそばで", cg: "kiss", where: "皇后の宮殿", lines: [{ t: "夜の皇后の宮殿。燭の灯りが、二人の横顔を照らしていた。" }, { t: "「陛下。……皇后としてではなく、妻として、お慕いしております」", e: "shy" }, { t: "劉皓の手が、謝蓉の頬に添えられる。謝蓉は、ゆっくりと目を閉じかけた。" }],
        choices: [ch("near", "そのまま顔を寄せる", "燭の芯がはぜた。――その先は、二人だけが知っている。", "shy", { romance: 10 }), ch("name", "「蓉」と名を呼ぶ", "「……もう一度。もう一度、呼んでくださいませ」", "joy", { romance: 8, trust: 4 }), ch("wait", "額を合わせるだけにする", "「……ずるいお方」謝蓉は、笑いながら泣いていた。", "smile", { romance: 6, trust: 6 })] },
      { need: 5, title: "漢の皇后", where: "皇后の宮殿", lines: [{ t: "謝蓉が、後宮の女官たちの名簿を差し出した。一人ひとりの出身と、望みが書いてある。" }, { t: "「後宮も、陛下の天下の一つ。わたくしが守ります。……その代わり、ときどきは、わたくしだけの陛下でいてくださいませ」", e: "smile" }],
        choices: [ch("trust", "後宮のことを任せる", "「お任せくださいませ。誰も泣かせませぬ」", "joy", { trust: 10 }), ch("both", "「天下も後宮も、二人で守ろう」", "「……はい。二人で」", "shy", { romance: 8, trust: 6 }), ch("only", "「今夜は、蓉だけの夫だ」", "謝蓉は名簿を置き、灯りを一つ、落とした。", "shy", { romance: 10 })] },
    ],
  },
  {
    id: "H1", name: "衛蘭", born: 286, title: "婕妤", people: "漢", temper: "cheerful", art: "dance", artText: "弓馬", likes: ["bow", "jade"], dislikes: ["incense"], hope: "favor",
    origin: "襄陽", bio: "楚の宿将の娘(架空)。快活で率直、負けず嫌い。弓と馬は男にも負けない。", robe: "#b03a2a", trim: "#1a1a1a", enterDay: 10, how: "宿将の戦功の褒美として、娘を後宮に、という縁組の話",
    meet: {
      title: "的の中心", where: "後宮の庭園", ask: "宿将の衛将軍から、娘を後宮にという話が来ている。本人の気持ちを聞く。", yes: "……ふうん。陛下が自分で聞きに来るなんて、思わなかった。いいわ。行く。わたしの弓、見ててよね", no: "父の手柄の褒美で嫁ぐのは、いや。わたしを見て決めてほしいの。……また今度、ちゃんと口説きに来て",
      lines: [{ t: "庭の奥で、弦の鳴る音がした。弓を引いていた娘が、矢を放つ。矢は的の中心に、まっすぐ立った。" }, { t: "「あ。……陛下? 見てたの? 父上の娘、衛蘭です」", e: "surprised" }],
    },
    summon: { accept: "待ってた。……って、言わせないでよ。行くわ", hesitate: "今日は一日、馬で駆けて泥だらけなの。湯を使ってから……ううん、やっぱり明日!", decline: "ごめん。今夜はそういう気分じゃない。……嫌いになったわけじゃないから" },
    morning: "「おはよ。……なに見てるの。寝癖? 違う? じゃあ何よ、もう!」衛蘭は枕を投げつけて、笑った。",
    news: "ねえ、しばらく馬に乗るなって太医に言われた。……理由? 当ててみて",
    child: "「見て、この握る力! 絶対、弓が上手になるわ」衛蘭は御子を抱いて、誇らしげに笑った。",
    jealous: "庾貴人の琴、そんなにいい? ……べつに。聞いてみただけ",
    episodes: [
      { need: 2, title: "後宮の作法", where: "妃たちの居所", lines: [{ t: "衛蘭が、袖の長い礼服を持て余していた。" }, { t: "「歩き方、座り方、笑い方まで決まってるの。息が詰まる。戦場のほうがよっぽど楽」", e: "angry" }],
        choices: [ch("ride", "遠乗りに連れ出す", "「ほんと!? 待って、着替えてくる!」", "joy", { intimacy: 8, romance: 4 }), ch("advise", "作法も弓と同じで慣れだ、と励ます", "「……陛下に言われると、ちょっとやる気出る」", "smile", { trust: 6 }), ch("laugh", "一緒に作法を笑い飛ばす", "「でしょ!? わかってくれるの、陛下だけ」", "joy", { intimacy: 6, trust: 2 })] },
      { need: 3, title: "丘の上", cg: "hands", where: "後宮の庭園", lines: [{ t: "遠乗りの途中、丘の上で馬を並べて止めた。眼下に襄陽の城が小さく見える。" }, { t: "「陛下の天下って、ここから見える全部? ……もっと広いのよね」", e: "smile" }, { t: "衛蘭が、笑いながら手を差し出した。" }],
        choices: [ch("take", "その手を取る", "「……ずっと、こうしたかった。戦の話より、こういうのがいい」", "shy", { romance: 8 }), ch("race", "城まで駆け比べを挑む", "「負けたら、今日はわたしの言うこと聞いてよね!」", "joy", { intimacy: 8, romance: 2 }), ch("vow", "「いつか北の平原も、こうして見よう」", "「約束。……陛下の隣で、わたしも弓を引く」", "smile", { trust: 6, romance: 4 })] },
      { need: 4, title: "夕焼けの的場", cg: "kiss", where: "後宮の庭園", lines: [{ t: "夕焼けの的場。最後の矢を放ったあと、衛蘭は弓を下ろさなかった。" }, { t: "「……ねえ。わたし、陛下の後宮の一人じゃなくて、陛下の衛蘭になりたい」", e: "shy" }, { t: "劉皓が抱き寄せると、弓を持ったままの衛蘭の顔が、すぐそこにあった。" }],
        choices: [ch("near", "そのまま顔を寄せる", "衛蘭は目を閉じた。弓が、足もとに落ちた。", "shy", { romance: 10 }), ch("tease", "「弓を置け。危ない」と笑う", "「……ばか。こういうときくらい、黙ってて」", "joy", { romance: 8, intimacy: 2 }), ch("say", "「おまえは、もう俺の衛蘭だ」", "「……言ったわね。取り消せないからね」", "joy", { romance: 8, trust: 4 })] },
      { need: 5, title: "戦場の隣", where: "皇帝の寝殿", lines: [{ t: "出陣の前夜、衛蘭が鎧の紐を結び直しに来た。" }, { t: "「連れてって、とは言わない。……そのかわり、帰ってきたら、まっさきにわたしの所へ来て」", e: "sad" }],
        choices: [ch("promise", "必ず帰ると約束する", "「約束よ。破ったら、的にしてやるから」", "smile", { trust: 10 }), ch("bow", "自分の弓を預ける", "「……陛下の弓。帰るまで、毎日磨いておく」", "shy", { romance: 8, trust: 4 }), ch("hold", "黙って抱きしめる", "衛蘭は、しばらく顔を上げなかった。", "shy", { romance: 10 })] },
    ],
  },
  {
    id: "H2", name: "庾雪", born: 283, title: "貴人", people: "漢", temper: "proud", art: "music", artText: "琴と詩", likes: ["score", "books"], dislikes: ["sweets"], hope: "quiet",
    origin: "潁川", bio: "潁川庾氏の才媛(架空)。琴と詩にすぐれ、物静かで誇り高い。名門どうしで謝蓉と並ぶ。", robe: "#dfe8ee", trim: "#9ab0c8", enterDay: 30, how: "名門の潁川庾氏から、一族の娘を後宮にという申し入れ",
    meet: {
      title: "月夜の琴", where: "後宮の庭園", ask: "潁川庾氏から、一族の娘を後宮に、と申し入れがあった。本人の気持ちを聞く。", yes: "家の申し入れに、わたくしが否と言う道はございません。……と、申し上げるつもりでした。陛下がご自分で聞きにいらしたので、わたくしの言葉でお答えします。お受けいたします", no: "家のための縁組なら、お断りいたします。……わたくしの琴を、わたくしの心で弾ける日まで",
      lines: [{ t: "月夜の亭から、琴の音が流れていた。劉皓が足を止めると、音がふっと途切れた。" }, { t: "「……聴いておいででしたか。潁川の庾雪にございます。お耳汚しを」", e: "normal" }],
    },
    summon: { accept: "……承りました", hesitate: "琴の弦を替えたばかりで……。いえ、言い訳でございますね。もう少しだけ、お時間を", decline: "家のためでなく、わたくしの心で参りたいのです。その日まで、お待ちくださいませ" },
    morning: "庾雪は弦を一本だけ鳴らした。「……昨夜のことは、琴にも詩にもいたしません。わたくしだけのものにいたします」",
    news: "家のためだと、ずっと思っておりました。……いまは、ただ、うれしいのです",
    child: "庾雪は御子の小さな指に、琴の弦の代わりに自分の指を握らせた。「……あたたかい」",
    jealous: "昨夜も衛婕妤でございましたか。弓の音は、よく響きますものね",
    episodes: [
      { need: 2, title: "古い琴譜", where: "回廊", lines: [{ t: "庾雪が、虫に食われかけた古い琴譜を広げていた。" }, { t: "「祖父の代の譜です。誰も弾けなくなった曲。……わたくしも、まだ半分しか」", e: "puzzled" }],
        choices: [ch("help", "書庫で同じ譜を探させる", "「……陛下が、わたくしのために? 家の誰も、そんなことは」", "surprised", { trust: 8, intimacy: 4 }), ch("listen", "弾けるところまで聴かせてほしい", "「では、半分だけ。……残りは、いつか陛下に」", "smile", { intimacy: 6, romance: 4 }), ch("praise", "「家のためでなく、おまえの琴を聴きたい」", "庾雪は、扇で顔を隠した。", "shy", { romance: 6 })] },
      { need: 3, title: "雪の庭", cg: "hands", where: "後宮の庭園", lines: [{ t: "雪の庭。庾雪は手袋もせずに、梅の枝の雪を払っていた。" }, { t: "「冷たいのは平気です。……心が冷たいと言われるほうが、ずっと」", e: "sad" }],
        choices: [ch("warm", "その指先を掌で包む", "庾雪は驚いて顔を上げ、それから、そっと目を伏せた。「……陛下の手は、熱いのですね」", "shy", { romance: 8 }), ch("cloak", "自分の上衣を肩にかける", "「……誇り高い庾氏の娘が、こんなことで泣きそうです」", "sad", { trust: 6, romance: 4 }), ch("talk", "「冷たい人だとは思わない」と言う", "「……その言葉、覚えておきます。ずっと」", "smile", { trust: 8 })] },
      { need: 4, title: "月光の回廊", cg: "kiss", where: "回廊", lines: [{ t: "月光の差す回廊。琴を抱えた庾雪が、立ち止まった。" }, { t: "「残りの半分の曲……弾けるようになりました。陛下にだけ、お聴かせしたくて」", e: "shy" }, { t: "劉皓がそっと顎に指を添えると、庾雪は琴を抱えたまま、目を閉じかけた。" }],
        choices: [ch("near", "そのまま顔を寄せる", "月が雲に隠れた。――琴は、その夜、鳴らなかった。", "shy", { romance: 10 }), ch("play", "「先に、曲を聴かせてくれ」", "「……意地悪なお方。では、一曲だけ。そのあとで」", "smile", { romance: 8, trust: 2 }), ch("whisper", "「雪」と名だけ呼ぶ", "「……はい。ここに、おります」", "shy", { romance: 8, trust: 4 })] },
      { need: 5, title: "家と心", where: "妃たちの居所", lines: [{ t: "庾氏の一族から、また文が届いた。庾雪は、それを読まずに火に入れた。" }, { t: "「もう、家のための后ではありません。……陛下の、雪です」", e: "smile" }],
        choices: [ch("family", "それでも庾氏を重んじると約束する", "「……やはり、陛下はお優しい。家の者も、きっと救われます」", "smile", { trust: 10 }), ch("yours", "「では、俺だけのために弾け」", "「はい。陛下だけのために」", "shy", { romance: 10 }), ch("together", "謝蓉とも仲良くしてほしいと頼む", "「……皇后さまとは、名門どうし張り合ってばかり。でも、陛下がそう仰るなら」", "puzzled", { trust: 6 })] },
    ],
  },
  {
    id: "H3", name: "段阿那", born: 285, title: "昭儀", people: "鮮卑", temper: "devoted", art: "dance", artText: "草原の歌と騎馬", likes: ["wine", "silk"], dislikes: ["books"], hope: "favor",
    origin: "遼西", bio: "鮮卑の段部の姫(架空)。和親で嫁ぐ。情熱的で率直、漢語は少しぎこちない。", robe: "#a02838", trim: "#2a3a6a", enterDay: 50, how: "鮮卑の段部との和親(友好の縁組)",
    meet: {
      title: "和親の行列", where: "宴会場", ask: "段部から、和親の姫が着いた。嫁ぐかどうか、本人の気持ちを聞く。", yes: "父は、強い男のところへ行けと言った。……でも、わたしは、自分で見て決める。あなたの目は、まっすぐ。だから、嫁ぐ", no: "和親の品物みたいに、嫁ぎたくない。……あなたのこと、もっと知ってから決める。少し、待って",
      lines: [{ t: "和親の行列が着いた。鮮卑の衣の娘が馬から降り、まっすぐに劉皓を見上げた。" }, { t: "「段部の、阿那。……漢の言葉、少しだけ。あなたが、漢の皇帝?」", e: "normal" }],
    },
    summon: { accept: "行く。……草原では、好きな人のところへは、自分で馬を走らせる", hesitate: "今夜は、故郷の夢を見そう。……あなたの国の言葉で、うまく話せない夜だから", decline: "だめ。今日のあなたは、遠い目をしてる。わたしを見てくれる夜に、また呼んで" },
    morning: "「あなたの国の朝は、静かね。……でも、きらいじゃない」段阿那は窓辺で、小さく草原の歌を口ずさんだ。",
    news: "草原の子と、漢の子。……ふたつの国の子が、ここにいる",
    child: "段阿那は、鮮卑の小さな守り飾りを御子の枕もとに置いた。「この子は、どこへ行っても、帰る場所がある」",
    slur: "胡女、って聞こえた。……平気。でも、あなたが聞いてたなら、少しだけ、平気じゃない",
    episodes: [
      { need: 2, title: "馬乳酒", where: "妃たちの居所", lines: [{ t: "段阿那が、故郷から持ってきた革袋を差し出した。" }, { t: "「馬乳酒。草原では、客にまずこれを出す。……漢の人は、すっぱいって顔をする」", e: "smile" }],
        choices: [ch("drink", "一息に飲み干す", "「……飲んだ! あなた、草原でも生きていける」", "joy", { intimacy: 8, romance: 4 }), ch("word", "鮮卑の言葉で礼を言ってみる", "「……発音、へた。でも、うれしい」", "joy", { trust: 6, intimacy: 4 }), ch("ask", "故郷の話を聞く", "「冬の草原は、星がこぼれてくる。……いつか、見せたい」", "smile", { trust: 8 })] },
      { need: 3, title: "星空の下", cg: "hands", where: "後宮の庭園", lines: [{ t: "庭に敷物を広げて、並んで星を見上げた。" }, { t: "「あの星、草原では『迷わない馬』って呼ぶ。……あなたの国では?」", e: "smile" }, { t: "星を指さす段阿那のもう一方の手が、劉皓の手の上にあった。" }],
        choices: [ch("hold", "その手を握り返す", "「……あたたかい。草原の焚き火みたい」", "shy", { romance: 8 }), ch("name", "漢の星の名を教える", "「北辰。……あなたみたいな名前」", "smile", { trust: 6, romance: 2 }), ch("promise", "いつか草原の星を一緒に見ようと言う", "「約束。わたしの馬を、あなたに貸してあげる」", "joy", { romance: 6, trust: 4 })] },
      { need: 4, title: "篝火のそば", cg: "kiss", where: "宴会場", lines: [{ t: "草原の歌の宴のあと。篝火のそばで、段阿那が背伸びをして、劉皓の胸元の衣をつかんだ。" }, { t: "「草原では、好きなら、言葉より先に動く。……わたし、漢の作法、まだ知らない」", e: "shy" }],
        choices: [ch("near", "そのまま顔を寄せる", "篝火がはぜた。段阿那は、目を閉じなかった。最後まで、まっすぐに見ていた。", "shy", { romance: 10 }), ch("teach", "「漢の作法でも、同じだ」と言う", "「……じゃあ、同じ。よかった」", "joy", { romance: 8, trust: 2 }), ch("song", "歌の続きをせがむ", "「……ずるい。歌のあとで、ね」", "smile", { romance: 6, intimacy: 4 })] },
      { need: 5, title: "ふたつの国", where: "皇帝の寝殿", lines: [{ t: "段部から使者が来た。段阿那は、使者の前で、漢の礼をした。" }, { t: "「わたしは、段部の娘で、漢の妃。……どちらかを捨てない。両方、守る」", e: "normal" }],
        choices: [ch("ally", "段部との友好を約束する", "「……父に、そう伝える。草原と漢が、喧嘩しないように」", "smile", { trust: 10 }), ch("proud", "「おまえは、漢の誇りだ」", "「……うれしい。言葉、ちゃんとわかった」", "joy", { romance: 8, trust: 4 }), ch("home", "いつか故郷へ里帰りさせると言う", "「……泣かせないで。草原の女は、泣かないの」", "sad", { romance: 6, trust: 6 })] },
    ],
  },
  {
    id: "H4", name: "孫若", born: 284, title: "美人", people: "漢", temper: "shy", art: "herbs", artText: "算術と料理", likes: ["sweets", "brush"], dislikes: ["jade"], hope: "family",
    origin: "江陵", bio: "江陵の商家の娘(架空)。楚の兵糧を扱う商人の家に育つ。明るく機転がきき、算術と料理が得意。庶民の出で軽んじられる。", robe: "#a8c070", trim: "#e8a0b0", enterDay: 70, how: "江陵の商人の献納の使いとして宮に来た娘(庭での出会い)",
    meet: {
      title: "合わない帳簿", where: "女官の詰所", ask: "江陵の商家の娘が、献納の使いのまま宮にとどまっている。後宮に迎えたいと伝え、本人の気持ちを聞く。", yes: "わ、わたしが、陛下の……!? 商家の娘ですよ!? ……でも、帳簿じゃなくて、わたしを見てくださったなら。はい。お受けします!", no: "あの……身分が違いすぎて、怖いんです。後宮の方々に笑われるのも。……ごめんなさい。もう少し、考えさせてください",
      lines: [{ t: "女官の詰所で、籌(算木)をはじく音がしていた。帳簿を前にした娘が、顔を上げて、慌てて立ち上がった。" }, { t: "「へ、陛下!? 江陵の孫若です! 献納の品の帳簿が、三つほど合わなくて、つい……!」", e: "surprised" }],
    },
    summon: { accept: "え、わ、わたしですか!? ……は、はい! あの、髪だけ直してきます!", hesitate: "あの……ほかの方々を差し置いて、わたしなんかが……。もう少し、考えさせてください", decline: "今夜は帳簿が合わなくて、気が気じゃないんです。……陛下のせいじゃないですよ?" },
    morning: "「朝餉です! ……あの、陛下。今朝の粥は、ちょっとだけ甘くしておきました。なんとなく、です」",
    news: "帳簿にない、いちばん大きな儲けものです! ……なんて。陛下、わたし、泣きそうです",
    child: "孫若は御子を抱いて、くしゃくしゃの顔で笑った。「勘定が苦手な子でも、いいです。元気なら、それで」",
    episodes: [
      { need: 2, title: "厨房の菓子", where: "女官の詰所", lines: [{ t: "厨房から甘い匂いがした。孫若が、蒸したての菓子を並べている。" }, { t: "「江陵の母の味です。……後宮の方々には、田舎くさいって言われちゃいましたけど」", e: "sad" }],
        choices: [ch("eat", "一つ食べて、うまいと言う", "「ほんとですか!? よかった……母に、手紙に書きます!」", "joy", { intimacy: 8, romance: 4 }), ch("defend", "「田舎くさいのは、悪いことではない」", "「……陛下、そういうこと、さらっと言いますよね」", "shy", { trust: 6, romance: 2 }), ch("books", "帳簿の腕をほめる", "「えへへ……そっちをほめられるのが、いちばんうれしいかも」", "smile", { trust: 8 })] },
      { need: 3, title: "菓子とその手", cg: "hands", where: "女官の詰所", lines: [{ t: "厨房の片隅。孫若が、作ったばかりの菓子を劉皓の口元に差し出した。" }, { t: "「あ、熱いので、気をつけて……」", e: "shy" }],
        choices: [ch("wrist", "その手首をつかんで笑う", "「ひゃっ。……へ、陛下、ずるいです。手、離さないでください」", "shy", { romance: 8 }), ch("feed", "お返しに一つ食べさせる", "「わ、わたしが食べるんですか!? ……あまい」", "joy", { intimacy: 6, romance: 4 }), ch("thanks", "「いつもありがとう」と言う", "「……そんな。わたし、できることをしてるだけで」", "smile", { trust: 8 })] },
      { need: 4, title: "柱の陰", cg: "kiss", where: "回廊", lines: [{ t: "灯籠の並ぶ回廊の柱の陰。孫若が、耳まで赤くして劉皓を見上げた。" }, { t: "「わたし、身分も、作法も、何もないけど……陛下のこと、いちばん好きな自信だけは、あります」", e: "shy" }],
        choices: [ch("near", "そのまま顔を寄せる", "孫若は、ぎゅっと目をつぶった。灯籠の灯が、少しだけ揺れた。", "shy", { romance: 10 }), ch("enough", "「それで十分だ」と言う", "「……十分、ですか。えへへ。帳簿より、合ってます」", "joy", { romance: 8, trust: 4 }), ch("pat", "頭をなでる", "「子ども扱い……でも、いいです。今は」", "smile", { romance: 6, intimacy: 4 })] },
      { need: 5, title: "江陵の母", where: "妃たちの居所", lines: [{ t: "江陵から、母の手紙が届いた。孫若は、読みながら泣いていた。" }, { t: "「娘が陛下に大事にされてるって、町じゅうの噂だって。……恥ずかしい」", e: "sad" }],
        choices: [ch("visit", "江陵へ見舞いの品を送る", "「……陛下。わたし、この御恩、一生かけて返します」", "joy", { trust: 10 }), ch("proud", "「おまえの母に、礼を言いたい」", "「……母、倒れちゃいますよ。でも、伝えます」", "smile", { romance: 6, trust: 6 }), ch("rank", "位を上げると約束する", "「位なんて……。でも、もう誰にも笑われないなら、うれしいです」", "surprised", { trust: 6, romance: 4 })] },
    ],
  },
  {
    id: "H5", name: "秦瑠璃", born: 285, title: "容華", people: "漢", temper: "clever", art: "painting", artText: "ガラス細工と星の知識", likes: ["glass", "wine"], dislikes: ["silk"], hope: "favor",
    origin: "洛陽", bio: "西洋の血を引く混血の娘(架空)。父は大秦(ローマ帝国)から絹の道を渡ってきた玻璃(ガラス)の職人、母は洛陽の漢人。ギリシア語・ソグドの言葉・漢語を話す。洛陽を逃れ、襄陽に流れてきた。襄陽の市で劉皓に出会ったその日から、すっかり心を奪われている。ふだんは理知的で落ち着いているのに、劉皓のこととなると隠しきれず、まっすぐに慕う(ぞっこん)。",
    start: { intimacy: 45, trust: 50, romance: 78, mood: 85 }, eager: true, robe: "#7a4a6a", trim: "#e0c070", enterDay: 90, how: "襄陽の市での出会い(お忍びで見つけた、ガラスの杯をかざす娘)",
    meet: {
      title: "青い杯", where: "回廊", ask: "襄陽の市で出会った娘を、後宮に迎えたいと伝える。本人の気持ちを聞く。", yes: "……はい。あの市で、あなたが杯ではなく、わたしを見てくださったときから、ずっと待っていました。洛陽では胡女と呼ばれたわたしの居場所は、もう陛下のおそばだけです。参ります。何度聞かれても、はい、です", no: "後宮に入れば、海を見る日は来なくなる気がして……。ごめんなさい。いまは、まだ",
      lines: [{ t: "襄陽の市。露店の前で、栗色の波打つ髪の娘が、青いガラスの杯を光にかざしていた。" }, { t: "「……あ。この杯、父の国の色なんです。海の色。見たことはないけれど」", e: "smile" }, { t: "灰緑の瞳が、お忍びの劉皓をまっすぐに見た。「秦瑠璃と申します。父は大秦の玻璃職人でした」" }],
    },
    summon: { accept: "はい! ……あ、いえ。はい。父の国では、こういうとき、何も言わずに手を取るのです。……ずっと、呼ばれるのを待っていました", hesitate: "窯の火を落としてきていないのです。……ああ、もう。陛下に呼ばれたのに、ガラスが憎らしい。すぐ片づけます、明日の夜は必ず", decline: "今夜は、胸が苦しくて、うまく笑えそうにないのです。陛下には、いちばんきれいなわたしを見ていただきたいから……また、呼んでくださいね" },
    morning: "秦瑠璃はガラスの杯を朝日にかざした。「見て、陛下。光が七つに分かれる。……昨夜のわたしの心みたいに」",
    news: "海の向こうの血と、陛下の血。……この子は、きっと遠くまで見る目を持って生まれます",
    child: "枕もとに、小さなガラスの魚の飾りが揺れていた。「父の国の、お守りです。この子が、いつか海を見られますように」",
    slur: "慣れています。……でも、陛下の前でだけは、泣いてもいいですか",
    episodes: [
      { need: 2, title: "宮の工房", where: "女官の詰所", lines: [{ t: "宮の片隅に、小さな窯を作ってもらった。秦瑠璃が、吹き竿の先で赤いガラスを回している。" }, { t: "「父は、砂と灰と火から、空を作れると言っていました」", e: "smile" }],
        choices: [ch("watch", "火の前で、黙って見ている", "「……見られていると、手が震えます。でも、やめないでくださいね」", "shy", { intimacy: 6, romance: 4 }), ch("try", "自分も吹いてみる", "「ふふ、ゆがんだ。……でも、世界に一つだけの杯です」", "joy", { intimacy: 8 }), ch("support", "工房の材料を西域から取り寄せると言う", "「……本当に? 父の国の灰が手に入るなら、もっと青が出せます」", "surprised", { trust: 8 })] },
      { need: 3, title: "父の国の星", cg: "hands", where: "後宮の庭園", lines: [{ t: "夜の露台。秦瑠璃が星図を広げ、父の国の星座を指でなぞった。" }, { t: "「あれは、父の国では『狩人』。……同じ星を、違う名で呼んでいるんです」", e: "smile" }],
        choices: [ch("hand", "その手に、自分の手を重ねる", "「……陛下の国の名でも、父の国の名でも。今夜は、二人の星です」", "shy", { romance: 8 }), ch("han", "漢の名を教える", "「参宿。……覚えました。もう、わたしの名前にもなりました」", "smile", { trust: 6, romance: 2 }), ch("sea", "海の話をせがむ", "「父は、海は空より青いと言いました。……いつか、陛下と見たい」", "smile", { romance: 6, trust: 4 })] },
      { need: 4, title: "窯の火", cg: "kiss", where: "女官の詰所", lines: [{ t: "窯の火の前。吹き竿を置いた秦瑠璃の、火に照らされた灰緑の瞳に、劉皓が映っていた。" }, { t: "「洛陽では、この目を気味が悪いと言われました。……陛下は、どう思われますか」", e: "sad" }],
        choices: [ch("near", "答えのかわりに、顔を寄せる", "秦瑠璃は、ゆっくりと目を閉じた。窯の火が、静かに鳴っていた。", "shy", { romance: 10 }), ch("beautiful", "「海の色だ」と答える", "「……ずるい。いちばん欲しかった言葉です」", "joy", { romance: 8, trust: 4 }), ch("mine", "「その目に、ずっと俺を映せ」", "「……はい。ずっと」", "shy", { romance: 8, trust: 2 })] },
      { need: 5, title: "居場所", where: "皇帝の寝殿", lines: [{ t: "西域の商人が、大秦の海の話を持ってきた。秦瑠璃は、しばらく黙っていた。" }, { t: "「海を見たい気持ちは、消えません。……でも、帰る場所は、ここです」", e: "smile" }],
        choices: [ch("trade", "西域の交易を広げ、海の向こうの品を集めると約束する", "「……陛下の天下が、海まで届く日を、待っています」", "joy", { trust: 10 }), ch("home", "「ここが、おまえの居場所だ」", "「……はい。やっと、言えます。ここが、わたしの国」", "shy", { romance: 10 }), ch("someday", "いつか西の果てまで一緒に行こうと言う", "「約束ですよ。ガラスの杯を、二つ持っていきます」", "smile", { romance: 6, trust: 6 })] },
    ],
  },
];

export const heroDef = (id: string | undefined): HeroDef | undefined => HEROES.find((h) => h.id === id);

/** 暗転の文(初めての夜) */
export const FADE_FIRST = ["灯りがひとつ消され、帳が静かに下りた。", "衣ずれの音。重ねた手のぬくもり。名を呼ぶ、かすかな声。", "――夜は長く、そして短かった。"];
/** 暗転の文(二度目からの夜) */
export const FADE_AGAIN = [
  ["燭の芯が小さくはぜ、やがて、闇と静けさだけが残った。", "帳の向こうで、髪のほどける音がした。", "――夜が、二人をやさしく隠した。"],
  ["窓の外で、夜の鳥が一声鳴いた。", "寄り添う影が、帳にひとつになって映った。", "――燭が尽きるまで、誰も来なかった。"],
  ["香炉の煙が、細く揺れた。", "「……陛下」と、名を呼ぶ声が、ぬくもりにとけた。", "――朝は、まだ遠かった。"],
];
/** 翌朝の文(二度目からの夜・後宮の6人でない妃) */
const MORNING_AGAIN = ["帳越しに、やわらかい朝の光が差していた。少し乱れた寝具のそばに、たたんだ衣と簪が置いてある。", "朝の鐘が遠くで鳴った。{名}は、まだ眠たそうな目で、そっと微笑んだ。", "{名}は夜着に上着をはおり、窓を開けた。「……朝ですね。もう少しだけ、こうしていたかった」"];

export interface Pregnancy { day: number; news: number; birth: number; told: boolean; male: boolean }
export interface HaremScene {
  id: string;
  kind: "meet" | "episode" | "news" | "birth" | "slur" | "neglect";
  hero?: string;
  npc?: string;
  day: number;
  ep?: number;
  /** 出産:名の候補 */
  names?: string[];
  male?: boolean;
  /** 陰口:言った人 */
  by?: string;
}
export interface HeroState { status: "waiting" | "entered" | "declined" | "gone"; npc?: string; tries: number; next: number; ep: number }
export interface HaremSave {
  start: number;
  heroes: Record<string, HeroState>;
  nights: Record<string, number>;
  first: Record<string, number>;
  lastNight: Record<string, number>;
  cool: Record<string, number>;
  preg: Record<string, Pregnancy>;
  scenes: HaremScene[];
  cg: Record<string, string[]>;
  nightLog: { day: number; npc: string }[];
  neglectDay: number;
  slurDay: number;
  nextScene: number;
  visit: Record<string, number>;
  /** Version 89:前の版の記録で、もう後宮にいる人に「入ったときの気持ち」を一度だけ当てた */
  v89?: boolean;
}

export interface NightResult {
  reply: "accept" | "hesitate" | "decline";
  line: string;
  /** 受けたとき:暗転の文・翌朝の文・一枚絵・結果 */
  fade?: string[];
  morning?: string;
  cg?: string;
  first?: boolean;
  effects?: string[];
}

const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));

export class HaremSystem {
  s: HaremSave = HaremSystem.empty();

  static empty(): HaremSave {
    return { start: -1, heroes: {}, nights: {}, first: {}, lastNight: {}, cool: {}, preg: {}, scenes: [], cg: {}, nightLog: [], neglectDay: -1, slurDay: -1, nextScene: 1, visit: {} };
  }

  constructor(private readonly P: PalaceSystem, private readonly c: Campaign) {}

  private get day(): number {
    return Math.floor(this.c.day);
  }

  /** 劉皓の漢の後宮か(仮想シナリオで、後宮の国の君主が劉皓) */
  on(): boolean {
    if (!scenario.virtual || !this.P.factionId) return false;
    return this.P.ruler()?.id === LIU_HAO;
  }

  /** 劉皓が王(皇帝に即位する前)か。王のあいだも後宮に入れる(Version 73 の追加) */
  isKing(): boolean {
    return !!this.P.factionId && this.c.court.rankOf(this.P.factionId) === "king";
  }

  /**
   * 王のあいだの言葉づかい:物語の文は皇帝・皇后として書いてあるので、王の国では
   * 陛下→殿下、皇后→王后、皇帝→王、皇子・皇女→王子・王女 に読み替えて出す。皇帝なら、そのまま。
   */
  word(text: string): string {
    if (!text || !this.isKing()) return text;
    const fn = scenario.factions.find((f) => f.id === this.P.factionId)?.name || "楚";
    return text
      .replace("あのころは楚の王后で……いまは、漢の皇后。呼び名が変わるたび、陛下が少し遠くなる気がいたします", `${fn}の王后と呼ばれるようになって……呼び名が変わるたび、殿下が少し遠くなる気がいたします`)
      .replace(/漢の皇帝/g, `${fn}の王`)
      .replace(/漢の皇后/g, `${fn}の王后`)
      .replace(/皇帝/g, "王")
      .replace(/皇后/g, "王后")
      .replace(/陛下/g, "殿下")
      .replace(/皇子/g, "王子")
      .replace(/皇女/g, "王女")
      .replace(/皇族/g, "王族");
  }

  /** 毎月の出産を、後宮の流れが受け持つ夫婦か(二重に生まれないように) */
  owns(husband: string, wife: string): boolean {
    if (this.s.preg[this.npcIdOf(wife) ?? ""]) return true;
    return this.s.start >= 0 && this.P.active && this.on() && husband === LIU_HAO;
  }

  private npcIdOf(personId: string): string | undefined {
    return this.P.npcs.find((n) => n.personId === personId)?.id;
  }

  ruler(): Person | undefined {
    return this.P.ruler();
  }

  heroOf(n: PalaceNpc): HeroDef | undefined {
    return n.hero ? heroDef(n.hero) : undefined;
  }

  npcOf(id: HeroId): PalaceNpc | undefined {
    const st = this.s.heroes[id];
    return st?.npc ? this.P.npc(st.npc) : undefined;
  }

  /** 恋愛の段階(1 面識・2 親しい・3 想いあう・4 恋仲・5 寵妃) */
  stage(n: PalaceNpc): number {
    let s = 1;
    if (n.intimacy >= 30) s = 2;
    if (s >= 2 && n.romance >= 40 && n.trust >= 35) s = 3;
    if (s >= 3 && n.romance >= 65 && n.trust >= 50) s = 4;
    if (s >= 4 && (this.s.nights[n.id] ?? 0) >= 3 && n.romance >= 85) s = 5;
    return s;
  }

  pregnant(n: PalaceNpc): Pregnancy | undefined {
    return this.s.preg[n.id];
  }

  // ===================== 後宮の始まりと6人 =====================

  /** 皇帝生活に入るとき・毎日:劉皓の漢なら、6人の状態を合わせる */
  begin(): void {
    if (!this.on()) return;
    if (this.s.start < 0) this.s.start = this.day;
    for (const h of HEROES) this.s.heroes[h.id] ??= { status: "waiting", tries: 0, next: this.s.start + h.enterDay, ep: 0 };
    // 謝蓉:すでに正室として後宮にいる
    const st0 = this.s.heroes.H0;
    const xie = this.P.npcs.find((n) => n.personId === "vh_xie_rong" && !n.left);
    if (xie && st0.status === "waiting") {
      st0.status = "entered";
      st0.npc = xie.id;
      xie.hero = "H0";
      xie.artText = HEROES[0].artText;
      Object.assign(xie, { temper: HEROES[0].temper, art: HEROES[0].art, likes: HEROES[0].likes, dislikes: HEROES[0].dislikes, hope: HEROES[0].hope });
      this.queue({ kind: "meet", hero: "H0", npc: xie.id });
    } else if (!xie && st0.status === "waiting" && this.c.personStatus("vh_xie_rong") === "dead") st0.status = "gone";
    // 後宮の6人の肖像は、専用の配役(H0〜H5)
    for (const h of HEROES) {
      const n = this.npcOf(h.id);
      if (n) n.hero = h.id;
    }
  }

  private queue(sc: Omit<HaremScene, "id" | "day">): void {
    if (this.s.scenes.some((x) => x.kind === sc.kind && x.hero === sc.hero && x.npc === sc.npc && x.ep === sc.ep)) return;
    this.s.scenes.push({ ...sc, id: `hs${this.s.nextScene++}`, day: this.day });
  }

  /** 決めることを待っている場面 */
  pending(): HaremScene[] {
    return this.s.scenes;
  }

  /** 段部の国(和親の相手。いなければ undefined) */
  private duanFaction(): string | undefined {
    return scenario.factions.find((f) => !f.fallen && /段/.test(f.name) && f.id !== this.P.factionId)?.id;
  }

  /** 毎日:入る話・懐妊・出産・寵愛の偏り・陰口 */
  daily(): void {
    if (!this.on()) {
      this.tickPregnancies();
      return;
    }
    this.begin();
    const day = this.day;
    for (const h of HEROES) {
      if (h.id === "H0") continue;
      const st = this.s.heroes[h.id];
      if ((st.status === "waiting" || st.status === "declined") && day >= st.next && !this.s.scenes.some((x) => x.kind === "meet" && x.hero === h.id)) {
        // 段部との和親は、段部と戦っているあいだは来ない
        const duan = h.id === "H3" ? this.duanFaction() : undefined;
        if (duan && this.c.atWar(this.P.factionId!, duan)) {
          st.next = day + 30;
          continue;
        }
        this.queue({ kind: "meet", hero: h.id });
      }
    }
    // 物語の次の話(段階が上がったら)
    for (const h of HEROES) {
      const st = this.s.heroes[h.id];
      const n = this.npcOf(h.id);
      if (st?.status !== "entered" || !n || n.left) continue;
      const ep = h.episodes[st.ep];
      if (ep && this.stage(n) >= ep.need && !this.s.scenes.some((x) => x.kind === "episode" && x.hero === h.id)) this.queue({ kind: "episode", hero: h.id, npc: n.id, ep: st.ep });
    }
    this.tickPregnancies();
    this.neglect();
    this.slur();
  }

  /** 後宮に入る場面の答え(H1〜H5):本人の気持ちを聞く。「迎えたい」と伝えても、決めるのは本人 */
  meet(sc: HaremScene, choice: "ask" | "later" | "ok"): { line: string; effect: string; ok: boolean } | string {
    const h = heroDef(sc.hero);
    if (!h) return "その場面はありません";
    const st = this.s.heroes[h.id];
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    if (h.id === "H0") {
      // 謝蓉の場面は思い出(すでに正室)
      const n = this.npcOf("H0");
      if (n) {
        n.intimacy = clamp(n.intimacy + 4);
        n.romance = clamp(n.romance + 3);
        this.addCg("H0", "meet");
        this.P.remember(n, "story", "婚礼の夜の灯りを、陛下と思い出した");
      }
      return { line: "「……ふふ。陛下が覚えていてくださるなら、それでよいのです」", effect: "謝蓉との思い出(一枚絵「出会い」が思い出の絵に残りました)", ok: true };
    }
    if (choice === "later") {
      st.status = "declined";
      st.next = this.day + 90;
      return { line: "", effect: `${h.name}を迎える話は、いまは見送りました(90日ほどのち、また話が来ます)`, ok: false };
    }
    // 本人が決める(1度目は 85%、2度目は 95% で受ける。断られたら60日おく。2度断られたら、別の道を選ぶ)
    // Version 89:心から望んでいる人(秦瑠璃)は、1度目で受ける
    const ok = h.eager || chance(`harem|${h.id}|${st.tries}|${this.s.start}`) < (st.tries === 0 ? 0.85 : 0.95);
    st.tries++;
    if (!ok) {
      st.status = st.tries >= 2 ? "gone" : "declined";
      st.next = this.day + 60;
      this.P.note(`${h.name}は、後宮に入る話を断った(本人の意思を尊重する)`);
      return { line: h.meet.no, effect: st.status === "gone" ? `${h.name}は、別の道を選びました(本人の意思)` : `${h.name}は断りました。その気持ちを尊重し、60日ほど時を置きます`, ok: false };
    }
    const n = this.enter(h);
    if (!n) return "いまは後宮に迎えられません";
    return { line: h.meet.yes, effect: `${h.name}が${h.title}として後宮に入りました(本人の同意による)`, ok: true };
  }

  /** 後宮に入る:人物の台帳に加え、妃に迎える(劉皓の後宮の専用の妃は、側室の数の上限に数えない) */
  private enter(h: HeroDef): PalaceNpc | undefined {
    const f = this.P.factionId!;
    const ct = this.c.court;
    const p = ct.addPalaceLady(f, { name: h.name, born: h.born, people: h.people, seed: `harem|${h.id}`, bio: `${h.bio}劉皓の後宮に入る。架空の人物(ゲームの中の人物。史実の人物ではありません)`, title: h.title });
    const err = ct.palaceConsort(f, p.id, { harem: true });
    if (err) {
      const i = persons.findIndex((x) => x.id === p.id);
      if (i >= 0) persons.splice(i, 1);
      const j = ct.added.findIndex((x) => x.id === p.id);
      if (j >= 0) ct.added.splice(j, 1);
      return undefined;
    }
    const n: PalaceNpc = {
      id: `hr_${h.id}`, personId: p.id, name: h.name, born: h.born, origin: h.origin, rank: "consort", title: h.title, temper: h.temper, art: h.art, artText: h.artText,
      likes: h.likes, dislikes: h.dislikes, hope: h.hope, looks: { robe: h.robe, trim: h.trim, hair: 0, height: 1.6 },
      intimacy: h.start?.intimacy ?? 22, trust: h.start?.trust ?? 28, romance: h.start?.romance ?? (h.id === "H3" ? 22 : 16), regard: 55, jealousy: 0, mood: h.start?.mood ?? 65, bond: "spouse", relations: {}, last: {}, declined: 0, fictional: true, seen: this.day, hero: h.id, portrait: h.id,
    };
    this.P.npcs.push(n);
    const st = this.s.heroes[h.id];
    st.status = "entered";
    st.npc = n.id;
    this.addCg(h.id, "meet");
    this.P.remember(n, "story", `${h.meet.title}:陛下と出会い、後宮に入った`);
    this.P.note(`${h.name}が${h.title}として後宮に入った(本人の同意による)`);
    // Version 90:心と記憶のはじまり。ほかの近しい人(正体を知る人)は、新しい妃のことを知る
    const R = this.P.romance;
    const rm = R.mind(n.id);
    if (rm) { R.heart.meet(rm, R.link(n.id)!); R.heart.first(rm, "palace", `${h.how}。${h.title}として後宮に入った`); }
    R.rivalNews(n.id, `${h.name}という新しい妃`);
    this.P.report("palace", `${h.name}が${h.title}として後宮に入りました`);
    // 段部の姫:段部との友好が深まる
    const duan = h.id === "H3" ? this.duanFaction() : undefined;
    if (duan) this.c.diplo.addAmity(f, duan, 15);
    // ほかの妃は、新しい妃に少し身構える
    for (const o of this.P.present()) if (o !== n && o.bond === "spouse") { o.relations[n.id] = clamp((o.relations[n.id] ?? 0) - 5, -100, 100); o.jealousy = clamp(o.jealousy + 4); }
    // 派閥と相性(設計の5):謝蓉と庾雪は名門どうしで張り合い、衛蘭と庾雪は反りが合わない
    const pair = (a: HeroId, b: HeroId, v: number): void => {
      const x = this.npcOf(a), y = this.npcOf(b);
      if (!x || !y) return;
      x.relations[y.id] = clamp((x.relations[y.id] ?? 0) + v, -100, 100);
      y.relations[x.id] = clamp((y.relations[x.id] ?? 0) + v, -100, 100);
    };
    if (h.id === "H1" || h.id === "H2") pair("H1", "H2", -25);
    if (h.id === "H2") pair("H0", "H2", -10);
    return n;
  }

  /** 物語の話の選択 */
  episode(sc: HaremScene, choiceId: string): { line: string; effect: string; e: Expr; cg?: string } | string {
    const h = heroDef(sc.hero);
    const n = sc.npc ? this.P.npc(sc.npc) : undefined;
    const st = h ? this.s.heroes[h.id] : undefined;
    const ep = h && st ? h.episodes[sc.ep ?? st.ep] : undefined;
    if (!h || !n || !st || !ep) return "その場面はありません";
    const c = ep.choices.find((x) => x.id === choiceId);
    if (!c) return "選択肢がありません";
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    n.romance = clamp(n.romance + (c.romance ?? 0));
    n.trust = clamp(n.trust + (c.trust ?? 0));
    n.intimacy = clamp(n.intimacy + (c.intimacy ?? 0));
    n.mood = clamp(n.mood + 6);
    n.expr = c.e;
    n.seen = this.day;
    st.ep++;
    if (ep.cg) this.addCg(h.id, ep.cg);
    this.P.remember(n, "story", `${ep.title}:${c.label}`);
    this.P.favor(n, 2);
    const parts = [c.romance ? `想い+${c.romance}` : "", c.trust ? `信頼+${c.trust}` : "", c.intimacy ? `親しさ+${c.intimacy}` : ""].filter(Boolean);
    return { line: c.reply, effect: `${h.name}の物語「${ep.title}」(${parts.join("・")})`, e: c.e, cg: ep.cg ? `${h.id}_${ep.cg}` : undefined };
  }

  /** 思い出の絵に残す */
  addCg(hero: string, key: string): void {
    const list = (this.s.cg[hero] ??= []);
    if (!list.includes(key)) list.push(key);
    // Version 90:はじめての出来事を、その人の関係記憶に残す(消えない)
    const FIRST: Record<string, string> = { hands: "はじめて手をつないだ", kiss: "はじめて口づけを交わした", morning: "はじめて二人で朝を迎えた", news: "御子を授かったと知った", child: "御子が生まれた" };
    const n = this.npcOf(hero as HeroId);
    const R = this.P.romance;
    const m = n && FIRST[key] ? R.mind(R.keyOf(n)) : null;
    if (m) R.heart.first(m, key, FIRST[key]);
  }

  // ===================== 寝所に召す =====================

  /** 寝所に召せるか(できないときは理由) */
  canSummon(n: PalaceNpc): string | null {
    if (!this.on()) return "寝所に召すのは、劉皓の漢の後宮だけです";
    const b = this.P.romanceBlock(n);
    if (b) return b;
    if (n.left) return "宮にいません";
    if (n.bond !== "spouse") return "妃(婚姻した人)を召します";
    if (this.P.slot !== 3) return "寝所に召すのは夜です";
    if (this.s.preg[n.id]) return "懐妊のあいだは寝所に召しません(「見舞う」と喜びます)";
    if (this.stage(n) < 4) return `恋愛の段階が「恋仲」になってから(いまは「${STAGE_LABEL[this.stage(n)]}」)`;
    if (n.sickUntil !== undefined && n.sickUntil >= this.day) return "病で休んでいます";
    const cool = this.s.cool[n.id];
    if (cool !== undefined && cool > this.day) return `${n.name}の気持ちを尊重し、${cool - this.day}日ほど時を置きます`;
    if (this.s.nightLog.some((x) => x.day === this.day)) return "今宵は、もう寝所に召しました";
    return null;
  }

  /** 寝所に召す:返事は本人が決める(受ける・ためらう・断る)。受けたら暗転して翌朝へ(時を進めるのは画面の側) */
  summon(n: PalaceNpc): NightResult | string {
    const why = this.canSummon(n);
    if (why) return why;
    const h = this.heroOf(n);
    const day = this.day;
    const lines = h?.summon ?? { accept: "……はい。参ります", hesitate: "今宵は……少し、心の支度を。別の夜に", decline: "今宵は、お許しくださいませ" };
    const score = n.romance * 0.45 + n.trust * 0.35 + (n.mood - 60) * 0.4 - n.jealousy * 0.5 + (chance(`${n.id}|${day}|summon`) - 0.5) * 20;
    if (n.jealousy >= 70 || score < 38) {
      this.s.cool[n.id] = day + 30;
      n.expr = "puzzled";
      this.P.note(`${n.name}は、寝所に召されることを断った(本人の気持ちを尊重し、30日のあいだ誘わない)`);
      return { reply: "decline", line: lines.decline };
    }
    if (score < 50) {
      this.s.cool[n.id] = day + 3;
      n.expr = "shy";
      return { reply: "hesitate", line: lines.hesitate };
    }
    // 受けた
    const nights = (this.s.nights[n.id] = (this.s.nights[n.id] ?? 0) + 1);
    const first = nights === 1;
    if (first) this.s.first[n.id] = day;
    this.s.lastNight[n.id] = day;
    this.s.nightLog.push({ day, npc: n.id });
    if (this.s.nightLog.length > 20) this.s.nightLog.splice(0, this.s.nightLog.length - 20);
    n.romance = clamp(n.romance + 4);
    n.trust = clamp(n.trust + 3);
    n.intimacy = clamp(n.intimacy + 2);
    n.mood = clamp(n.mood + 8);
    n.seen = day;
    n.expr = "shy";
    this.P.favor(n, 4);
    const effects = [`${n.name}の想い+4・信頼+3`];
    // 寵愛の偏り:同じ人を3夜続けて召すと、ほかの妃の嫉妬が上がる
    const last3 = this.s.nightLog.slice(-3);
    if (last3.length === 3 && last3.every((x) => x.npc === n.id)) {
      for (const o of this.P.present()) if (o !== n && o.bond === "spouse") o.jealousy = clamp(o.jealousy + 5);
      effects.push("同じ人が続けて召され、ほかの妃の嫉妬が上がった");
      const jealous = this.P.present().find((o) => o !== n && o.hero && heroDef(o.hero)?.jealous);
      if (jealous) this.P.report("palace", `${jealous.name}:「${heroDef(jealous.hero)!.jealous}」`);
    }
    // 外戚・出身の縁:段部の友好・江陵の商人・西域の商人
    const f = this.P.factionId!;
    const purse = this.c.factionStates[f];
    if (n.hero === "H3") {
      const duan = this.duanFaction();
      if (duan) { this.c.diplo.addAmity(f, duan, 2); effects.push("段部との友好が少し深まった"); }
    } else if (n.hero === "H4" && purse) { purse.gold += 20; effects.push("江陵の商人が献上(金+20)"); }
    else if (n.hero === "H5" && purse) { purse.gold += 15; effects.push("西域の商人との交易が少し増えた(金+15)"); }
    this.conceive(n);
    const name = n.name;
    const morning = first && h ? h.morning : MORNING_AGAIN[Math.floor(chance(`${n.id}|${day}|morn`) * MORNING_AGAIN.length)].replace("{名}", name);
    const fade = first ? FADE_FIRST : FADE_AGAIN[Math.floor(chance(`${n.id}|${day}|fade`) * FADE_AGAIN.length)];
    const cg = first && h ? `${h.id}_morning` : "bed_dawn";
    if (first && h) this.addCg(h.id, "morning");
    this.addCg("common", "bed_veil");
    this.P.remember(n, "story", first ? "初めて寝所に召された夜" : "寝所に召された夜");
    return { reply: "accept", line: lines.accept, fade, morning, cg, first, effects };
  }

  /** 懐妊の見込み(1夜ごと):8% × 女性の年齢 × 皇帝の年齢 × 体調 × 想い */
  conceiveChance(n: PalaceNpc): number {
    const ruler = this.ruler();
    const wa = this.P.ageOf(n);
    const ha = ruler ? this.c.court.age(ruler) ?? 40 : 40;
    const fw = wa < 18 ? 0 : wa < 30 ? 1 : wa < 35 ? 0.7 : wa < 40 ? 0.4 : 0;
    const fh = ha < 60 ? 1 : ha < 65 ? 0.5 : 0;
    const health = n.sickUntil !== undefined && n.sickUntil >= this.day ? 0.5 : 1;
    const love = this.stage(n) >= 5 ? 1.1 : 0.9;
    // 子の上限(1人の母に6人・合わせて12人)は、いまの決まりのまま
    const p = n.personId ? persons.find((x) => x.id === n.personId) : undefined;
    if (!ruler || !p) return 0;
    const kids = this.c.court.childrenOf(ruler.id);
    if (kids.filter((k) => this.c.court.motherOf(k.id) === p.id).length >= 6 || kids.length >= 12) return 0;
    return 0.08 * fw * fh * health * love;
  }

  private conceive(n: PalaceNpc): void {
    if (this.s.preg[n.id]) return;
    const pr = this.conceiveChance(n);
    if (chance(`${n.id}|${this.day}|conceive`) >= pr) return;
    const d = this.day;
    this.s.preg[n.id] = { day: d, news: d + 55 + Math.floor(chance(`${n.id}|${d}|news`) * 10), birth: d + 270 + Math.floor(chance(`${n.id}|${d}|birth`) * 30), told: false, male: chance(`${n.id}|${d}|sex`) < 0.5 };
  }

  /** 懐妊の知らせと出産(後宮の外にいるあいだも、月ごとに進む) */
  tickPregnancies(): void {
    const day = this.day;
    for (const [id, pg] of Object.entries(this.s.preg)) {
      const n = this.P.npc(id);
      if (!n || n.left || !n.personId || this.c.personStatus(n.personId) !== "active") {
        delete this.s.preg[id];
        continue;
      }
      if (!pg.told && day >= pg.news) {
        pg.told = true;
        this.queue({ kind: "news", hero: n.hero, npc: n.id });
        this.P.report("palace", `${n.name}が懐妊しました(太医の見立て)`);
        if (n.hero) this.addCg(n.hero, "news");
      }
      if (day >= pg.birth && !this.s.scenes.some((x) => x.kind === "birth" && x.npc === n.id)) {
        const ruler = persons.find((x) => x.id === LIU_HAO);
        const w = persons.find((x) => x.id === n.personId);
        if (!ruler || !w) { delete this.s.preg[id]; continue; }
        const names = this.c.court.nameCandidates(ruler, pg.male, `${n.id}|${pg.day}`, 3);
        if (this.P.active) this.queue({ kind: "birth", hero: n.hero, npc: n.id, names, male: pg.male });
        else this.born(n, names[0] ?? "", pg.male);
      }
    }
    // 名を選ばないまま10日たったら、最初の候補の名にする(子が生まれないままにしない)
    for (const sc of [...this.s.scenes]) if (sc.kind === "birth" && day - sc.day >= 10 && sc.npc) this.name(sc, sc.names?.[0] ?? "");
  }

  /** 出産の名を選ぶ */
  name(sc: HaremScene, nm: string): { line: string; effect: string } | string {
    const n = sc.npc ? this.P.npc(sc.npc) : undefined;
    if (!n || sc.kind !== "birth") return "その場面はありません";
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    const child = this.born(n, nm, sc.male ?? true);
    if (!child) return "御子の誕生を記せませんでした";
    const h = this.heroOf(n);
    return { line: h?.child ?? `${n.name}は御子を胸に抱き、静かに微笑んだ。`, effect: `${child.gender === "female" ? "皇女" : "皇子"} ${child.name}が生まれました(母 ${n.name})${this.promoted ? `。${n.name}は${n.title}に進みました` : ""}` };
  }

  private promoted = false;

  private born(n: PalaceNpc, nm: string, male: boolean): Person | undefined {
    const ruler = persons.find((x) => x.id === LIU_HAO);
    const w = n.personId ? persons.find((x) => x.id === n.personId) : undefined;
    delete this.s.preg[n.id];
    if (!ruler || !w) return undefined;
    const cal = this.c.calendar();
    const child = this.c.court.bearChild(ruler, w, this.day, cal.year, { male, name: nm || undefined });
    n.romance = clamp(n.romance + 6);
    n.trust = clamp(n.trust + 6);
    n.mood = clamp(n.mood + 15);
    if (n.hero) this.addCg(n.hero, "child");
    this.P.remember(n, "story", `御子 ${child.name}を産んだ`);
    this.promoted = this.promote(n);
    return child;
  }

  /** 位を一つ上げる(漢の位。昭儀は一人だけ)。上げたら true */
  promote(n: PalaceNpc): boolean {
    if (n.rank !== "consort") return false;
    const i = HAN_RANKS.indexOf(n.title);
    if (i < 0 || i >= HAN_RANKS.length - 1) return false;
    let next = HAN_RANKS[i + 1];
    if (next === "昭儀" && this.P.npcs.some((o) => o !== n && !o.left && o.title === "昭儀")) return false;
    n.title = next;
    const p = n.personId ? persons.find((x) => x.id === n.personId) : undefined;
    if (p) p.title = next;
    this.P.note(`${n.name}を${next}に進めた`);
    next = "";
    return true;
  }

  /** 懐妊のあいだ:見舞う(一日一度) */
  visit(n: PalaceNpc): { line: string; effect: string } | string {
    if (!this.s.preg[n.id]) return "見舞うのは、懐妊のあいだです";
    if (this.s.visit[n.id] === this.day) return "今日はもう見舞いました";
    this.s.visit[n.id] = this.day;
    n.romance = clamp(n.romance + 3);
    n.trust = clamp(n.trust + 3);
    n.mood = clamp(n.mood + 5);
    n.seen = this.day;
    n.expr = "smile";
    const pg = this.s.preg[n.id];
    const told = pg.told;
    return { line: told ? "「お腹の子が、陛下の声を聞くと動くのです。……ほら」" : "「陛下が毎日来てくださるので、少し、ずるいくらい幸せです」", effect: `${n.name}を見舞った(想い+3・信頼+3)${told ? `。出産まで、あと${Math.max(0, pg.birth - this.day)}日ほど` : ""}` };
  }

  /** 懐妊の知らせの場面を閉じる */
  closeNews(sc: HaremScene): { line: string; effect: string } {
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    const n = sc.npc ? this.P.npc(sc.npc) : undefined;
    const h = n ? this.heroOf(n) : undefined;
    if (n) { n.romance = clamp(n.romance + 5); n.trust = clamp(n.trust + 4); n.expr = "joy"; }
    return { line: h?.news ?? "陛下。……御子を、授かりました", effect: `${n?.name ?? ""}が懐妊しました。出産まで、寝所には召さず「見舞う」で寄り添えます` };
  }

  // ===================== 後宮の人間関係 =====================

  /** 皇后をひと月以上召さない:謝蓉の信頼が少し下がり、謝氏の一族の忠誠も少し下がる(30日ごとに一度) */
  private neglect(): void {
    const day = this.day;
    if (day - this.s.neglectDay < 30) return;
    const n = this.npcOf("H0");
    if (!n || n.left || n.rank !== "empress" || this.s.preg[n.id] || this.stage(n) < 4) return;
    const recent = this.s.nightLog.filter((x) => day - x.day <= 30);
    if (!recent.length || recent.some((x) => x.npc === n.id)) return;
    const last = this.s.lastNight[n.id] ?? this.s.start;
    if (day - last < 30) return;
    this.s.neglectDay = day;
    n.trust = clamp(n.trust - 3);
    n.regard = clamp(n.regard - 2);
    const p = persons.find((x) => x.id === n.personId);
    if (p) for (const x of persons) if (x.factionId === this.P.factionId && x.role !== "ruler" && x.gender !== "female" && surnameOf(x) === surnameOf(p) && x.people === p.people) this.c.loyalty.add(x.id, -1, "皇后が召されない(謝氏の一族)");
    this.queue({ kind: "neglect", hero: "H0", npc: n.id });
  }

  closeNeglect(sc: HaremScene, choice: "visit" | "later"): { line: string; effect: string } {
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    const n = sc.npc ? this.P.npc(sc.npc) : undefined;
    if (n && choice === "visit") { n.trust = clamp(n.trust + 5); n.mood = clamp(n.mood + 6); n.seen = this.day; n.expr = "smile"; return { line: "「……来てくださった。それだけで、灯りをともしていた甲斐がございました」", effect: `${n.name}を訪ねた(信頼+5)` }; }
    return { line: heroDef("H0")!.neglect!, effect: "皇后の信頼が少し下がり、謝氏の一族の忠誠が少し下がりました" };
  }

  /** 異国の出への陰口:秦瑠璃・段阿那に、女官や名門の妃が「胡女」と陰口を言う(40日に一度ほど) */
  private slur(): void {
    const day = this.day;
    if (day - this.s.slurDay < 40) return;
    const targets = (["H5", "H3"] as HeroId[]).map((id) => this.npcOf(id)).filter((n): n is PalaceNpc => !!n && !n.left);
    if (!targets.length || chance(`harem|${day}|slur`) > 0.04) return;
    this.s.slurDay = day;
    const t = targets[Math.floor(chance(`harem|${day}|slurt`) * targets.length)];
    const by = this.npcOf("H2") && !this.npcOf("H2")!.left ? this.npcOf("H2")! : this.P.present().find((o) => o.rank === "lady" && o.temper === "proud") ?? this.P.present().find((o) => o.rank === "lady");
    this.queue({ kind: "slur", hero: t.hero, npc: t.id, by: by?.id });
  }

  /** 陰口の場面の選択:かばう・聞き流す・あとで二人きりで慰める */
  answerSlur(sc: HaremScene, choice: "defend" | "ignore" | "comfort"): { line: string; effect: string } | string {
    const n = sc.npc ? this.P.npc(sc.npc) : undefined;
    if (!n) return "その場面はありません";
    this.s.scenes = this.s.scenes.filter((x) => x.id !== sc.id);
    const by = sc.by ? this.P.npc(sc.by) : undefined;
    const others = (["H5", "H3"] as HeroId[]).map((id) => this.npcOf(id)).filter((x): x is PalaceNpc => !!x && !x.left);
    if (choice === "defend") {
      // かばう:二人(秦瑠璃・段阿那)の信頼が大きく上がり、名門の妃(謝蓉・庾雪)の嫉妬が少し上がる
      for (const o of others) { o.trust = clamp(o.trust + (o === n ? 12 : 6)); o.romance = clamp(o.romance + (o === n ? 5 : 2)); }
      for (const id of ["H0", "H2"] as HeroId[]) { const o = this.npcOf(id); if (o && !o.left) o.jealousy = clamp(o.jealousy + 6); }
      if (by) by.relations[n.id] = clamp((by.relations[n.id] ?? 0) - 5, -100, 100);
      n.expr = "sad";
      return { line: "「……陛下が、皆の前で。わたし、もう、どこにいても平気です」", effect: `${n.name}をかばった(信頼が大きく上がった。名門の妃の嫉妬が少し上がった)` };
    }
    if (choice === "comfort") {
      n.trust = clamp(n.trust + 6);
      n.romance = clamp(n.romance + 3);
      n.expr = "smile";
      return { line: "「……二人きりのときに、そう言ってくださるのも、うれしいです」", effect: `${n.name}を慰めた(信頼+6)` };
    }
    n.trust = clamp(n.trust - 5);
    n.expr = "sad";
    return { line: "「……はい。聞かなかったことにします」", effect: `${n.name}は、少し寂しそうだった(信頼-5)` };
  }

  // ===================== 表示 =====================

  /** 一覧に出す6人の様子 */
  roster(): { def: HeroDef; st: HeroState; n?: PalaceNpc; stage: number; nights: number; preg?: Pregnancy; cg: string[] }[] {
    return HEROES.map((def) => {
      const st = this.s.heroes[def.id] ?? { status: "waiting" as const, tries: 0, next: 0, ep: 0 };
      const n = this.npcOf(def.id);
      return { def, st, n, stage: n ? this.stage(n) : 0, nights: n ? this.s.nights[n.id] ?? 0 : 0, preg: n ? this.s.preg[n.id] : undefined, cg: this.s.cg[def.id] ?? [] };
    });
  }

  serialize(): HaremSave {
    return JSON.parse(JSON.stringify(this.s)) as HaremSave;
  }

  restore(save: HaremSave | undefined): void {
    this.s = save ? { ...HaremSystem.empty(), ...(JSON.parse(JSON.stringify(save)) as HaremSave) } : HaremSystem.empty();
    // Version 89:前の版の記録で、もう後宮にいる秦瑠璃は、入ったときの気持ち(ぞっこん)より低い値だけを引き上げる(一度だけ。下げはしない)
    if (save && !this.s.v89) {
      for (const h of HEROES) {
        const n = h.start && this.npcOf(h.id);
        if (!n || !h.start) continue;
        n.intimacy = Math.max(n.intimacy, h.start.intimacy);
        n.trust = Math.max(n.trust, h.start.trust);
        n.romance = Math.max(n.romance, h.start.romance);
        if (n.hope === "leave") n.hope = h.hope;
      }
    }
    this.s.v89 = true;
  }
}
