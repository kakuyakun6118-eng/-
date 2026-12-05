// Version 88:お忍びで街へ(遊ぶ人の指示「お忍びで街に繰り出せ、そこで複数のイベント用意。会話可能で皇帝と悟られずに恋愛可能。
// 街で会える登場する女性を増やす。西域の女性も追加可能」)。
//
// ・皇帝は身分を隠し、「旅の若旦那」として都の街に出る。街の女性たちは、相手が皇帝だと知らない。
// ・街の女性(8人。うち4人は西域の出)と出会い、話し(文字の会話)、一緒に歩き、贈り物をし、想いを告げられる。
// ・話の中で「朕」「後宮」などと口をすべらせると、相手の「疑い」が上がる。疑いが満ちると正体が知れる。
//   正体を知られずに恋人になることができる(悟られずに結ばれた、と記録に残る)。
// ・恋人になったあと、自分から正体を明かし、本人が望めば宮に迎えられる(決めるのは本人)。
// ・街の出来事(酔漢・詩会・隊商の到着・灯籠・役人の不正 など)が、場所と刻によって起こる。
//
// すべての女性は架空の人物で、大人(18歳以上)。表現は、口づけの直前・抱擁まで。
import { persons } from "../data";
import type { Campaign } from "./Campaign";
import type { PalaceNpc, PalaceSystem } from "./palace";
import type { Art, Expr, Gift, Hope, Temper } from "./palaceText";
import { chance } from "./spoils";

export type TownId = "T1" | "T2" | "T3" | "T4" | "T5" | "T6" | "T7" | "T8";
export const TOWN_IDS: TownId[] = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"];
export type Spot = "market" | "teahouse" | "books" | "ferry" | "herbs" | "tavern" | "caravan" | "temple";
export const SPOTS: Spot[] = ["market", "teahouse", "books", "herbs", "temple", "ferry", "tavern", "caravan"];
export const SPOT_LABEL: Record<Spot, string> = {
  market: "東の市", teahouse: "茶館", books: "書肆(本屋)", herbs: "薬舗", temple: "仏寺", ferry: "渡し場", tavern: "胡人の酒楼", caravan: "西市の隊商宿",
};
export const SPOT_TEXT: Record<Spot, string> = {
  market: "野菜売りの声、鍛冶の槌の音。人いきれの中を、身分を隠して歩く。",
  teahouse: "湯気と茶の香り。文人たちが詩を論じ、碁を打っている。",
  books: "墨と紙の匂い。竹簡と紙の書が、天井まで積まれている。",
  herbs: "乾いた薬草の束が軒に下がる。奥で薬研を挽く音がする。",
  temple: "読経の声と香の煙。西域から来た僧が、経を訳しているという。",
  ferry: "川風が強い。荷を積んだ舟が、ゆっくりと岸を離れてゆく。",
  tavern: "葡萄酒の甘い香り。琵琶と胡旋舞の拍子が、夜まで絶えない。",
  caravan: "駱駝の鈴。ソグドの言葉、于闐の言葉、波斯の言葉が飛びかう。",
};

export const STAGE_TOWN = ["見知らぬ人", "顔見知り", "友", "想い合う", "恋人"];

export interface TLine { t: string; e?: Expr }
export interface TChoice { id: string; label: string; reply: string; e: Expr; aff?: number; trust?: number; sus?: number }
export interface TScene { title: string; lines: TLine[]; choices: TChoice[] }

export interface TownGirl {
  id: TownId;
  name: string;
  /** 読み(ふりがな) */
  kana: string;
  born: number;
  origin: string;
  people: string;
  west: boolean;
  job: string;
  temper: Temper;
  art: Art;
  likes: Gift[];
  dislikes: Gift[];
  hope: Hope;
  bio: string;
  robe: string;
  trim: string;
  spots: Spot[];
  /** 会える刻(0 朝・1 昼・2 夕) */
  slots: number[];
  meet: TScene;
  /** 段階 1・2・3 で起きる話 */
  episodes: TScene[];
  confess: { yes: string; no: string };
  /** 正体を明かしたとき(恋人なら yes 寄り) */
  reveal: { warm: string; cold: string };
  invite: { yes: string; no: string };
}

const c = (id: string, label: string, reply: string, e: Expr, eff: { aff?: number; trust?: number; sus?: number; gold?: number; note?: string } = {}): TChoice & { gold?: number; note?: string } => ({ id, label, reply, e, ...eff });

export const TOWN_GIRLS: TownGirl[] = [
  {
    id: "T1", name: "柳青娥", kana: "りゅう・せいが", born: 282, origin: "襄陽", people: "漢", west: false, job: "茶館の看板娘", temper: "cheerful", art: "music", likes: ["sweets", "flowers"], dislikes: ["jade"], hope: "family",
    bio: "茶館の主人の娘(架空)。よく笑い、よくしゃべる。客の噂話に詳しく、笛が上手。", robe: "#c8604a", trim: "#f0d890", spots: ["teahouse", "market"], slots: [0, 1, 2],
    meet: { title: "こぼれた茶", lines: [{ t: "茶館に入ったとたん、盆を持った娘とぶつかった。熱い茶が、袖にかかる。" }, { t: "「わっ、ごめんなさい! やけどしてない? ……見ない顔ね。旅のお方?」", e: "surprised" }],
      choices: [c("laugh", "「大丈夫。いい香りの茶だ」と笑う", "「ふふっ、変わった人。じゃあ、おわびに一杯ごちそうするわ」", "smile", { aff: 8, trust: 4 }), c("merchant", "「北から来た商人の楊玄だ」と名のる", "「楊玄さまね。商人さんにしては、手がきれいだこと」", "puzzled", { aff: 6, sus: 5 }), c("order", "「気をつけろ」とたしなめる", "「……はいはい。気をつけますよーだ」", "angry", { aff: 1 })] },
    episodes: [
      { title: "噂話", lines: [{ t: "青娥が、身を乗り出して小声で言った。" }, { t: "「ねえ聞いた? 今の天子さまって、若くて、すごく怖い顔のお方なんですって」", e: "smile" }],
        choices: [c("agree", "「そうらしいな。会ってみたいか?」", "「まさか! あたしなんか、お顔を見たら気絶しちゃう」", "joy", { aff: 6 }), c("defend", "「怖い人ではないと思う」とかばう", "「……あら、くわしいのね。楊玄さま、宮仕えでもしてたの?」", "puzzled", { aff: 5, sus: 10 }), c("change", "笑って話をそらす", "「もう。すぐ、はぐらかすんだから」", "smile", { aff: 4, trust: 2 })] },
      { title: "笛の音", lines: [{ t: "店じまいのあと。青娥が、裏庭で笛を吹いていた。" }, { t: "「……聞いてたの? 母さんに習った曲。母さん、去年亡くなったの」", e: "sad" }],
        choices: [c("listen", "黙って隣に座り、もう一曲を頼む", "「……うん。楊玄さまのために、吹くね」", "smile", { aff: 10, trust: 6 }), c("praise", "「いい音だ。宮の楽人よりうまい」", "「宮の楽人を聞いたことがあるの? ……ふうん」", "puzzled", { aff: 6, sus: 8 })] },
      { title: "雨の夕暮れ", lines: [{ t: "通り雨。軒下で、青娥と二人きりになった。" }, { t: "「……ねえ。楊玄さまは、いつか遠くへ帰っちゃうんでしょう?」", e: "sad" }],
        choices: [c("stay", "「この街には、また来る。おまえに会いに」", "「……ほんと? 約束よ。破ったら、茶を浴びせてやるんだから」", "shy", { aff: 12, trust: 6 }), c("hand", "答えのかわりに、そっと手を取る", "青娥は、手を振りほどかなかった。雨の音だけがしていた。", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……ばか。気づくのが遅いのよ。あたし、ずっと前から待ってたんだから」", no: "「……ごめんなさい。楊玄さまのこと、好きよ。でも、まだ怖いの。いつかいなくなる人を好きになるのが」" },
    reveal: { warm: "「……え。天子さま? あの、怖いお顔の? ……ううん、怖くなんかない。あたしの知ってる楊玄さまは、ずっと優しかったもの」", cold: "「……天子さまが、身分を隠して、あたしをからかってたの? ……しばらく、顔を見たくない」" },
    invite: { yes: "「宮に? あたしが? ……父さんに、ちゃんと挨拶してくれるなら。行く」", no: "「ごめんなさい。この茶館は、母さんの残した店なの。父さん一人にはできない。……でも、会いに来てくれたら、いつでも茶を淹れるわ」" },
  },
  {
    id: "T2", name: "沈月娘", kana: "しん・げつじょう", born: 281, origin: "建康", people: "漢", west: false, job: "書肆の娘・詩人", temper: "clever", art: "poetry", likes: ["books", "brush"], dislikes: ["wine"], hope: "study",
    bio: "書肆(本屋)の娘(架空)。江南から来た。女の身で詩を書き、男の名を借りて詩会に出している。物言いが鋭い。", robe: "#4a6a8a", trim: "#e0e0d0", spots: ["books", "teahouse"], slots: [0, 1],
    meet: { title: "取り合った一冊", lines: [{ t: "書肆の棚の、最後の一冊。手を伸ばすと、細い指が同時に触れた。" }, { t: "「……その『左伝』、わたしが先に見つけたのですけれど」", e: "angry" }],
      choices: [c("yield", "「どうぞ。読み終えたら、感想を聞かせてくれ」", "「……感想を? ふふ、面白い方。では三日後に、ここで」", "smile", { aff: 8, trust: 5 }), c("debate", "「どの章が好きか、言えたら譲ろう」", "「宣公の章です。……あなたは? 答えられなければ、ただの見栄っ張りね」", "smile", { aff: 7 }), c("buy", "店主に倍の値を払って買う", "「……お金で横取りなさるのね。品のない方」", "angry", { aff: -3, sus: 6 })] },
    episodes: [
      { title: "男の名の詩", lines: [{ t: "茶館の詩会で、「沈郎」という名の詩が一番になった。月娘が、こちらを見て小さく笑った。" }, { t: "「……誰にも言わないでくださいね。あれは、わたしの詩」", e: "shy" }],
        choices: [c("keep", "「秘密は守る。おまえの詩が、一番よかった」", "「……ありがとう。あなたに褒められるのが、一番うれしい」", "joy", { aff: 10, trust: 8 }), c("why", "「なぜ自分の名で出さない」", "「女の詩など、誰も読みません。……世の中を変えられる人でもいない限り」", "sad", { aff: 6, trust: 4 })] },
      { title: "政の論", lines: [{ t: "月娘が、税の重さを嘆く詩を見せた。" }, { t: "「この国の天子は、民の暮らしを知っているのかしら。宮の奥にいて、見えるものなんて」", e: "angry" }],
        choices: [c("listen", "黙って、最後まで聞く", "「……ごめんなさい、熱くなって。あなたは、ちゃんと聞いてくださるのね」", "smile", { aff: 9, trust: 6 }), c("promise", "「その詩、天子に届くかもしれないぞ」", "「まさか。……でも、あなたが言うと、本当にそうなる気がする。不思議」", "puzzled", { aff: 8, sus: 12 })] },
      { title: "月の下で", lines: [{ t: "書肆の屋根の上。月娘が、月を見上げていた。" }, { t: "「月の字が、わたしの名。……満ちたり欠けたり。あなたの心は、どちら?」", e: "shy" }],
        choices: [c("full", "「おまえの前では、いつも満ちている」", "「……詩人でもないくせに。でも、悪くない句です」", "shy", { aff: 12, trust: 4 }), c("near", "答えのかわりに、肩を寄せる", "月娘は、何も言わずに、肩をあずけた。", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……論破できない告白なんて、ずるいわ。はい。わたしも、あなたが好きです」", no: "「あなたのこと、まだ半分しか知らない気がするの。残りの半分を知るまで、待って」" },
    reveal: { warm: "「……天子さま。では、あの詩は、本当に届いていたのね。……ばかね、わたし。気づいていたのかもしれない」", cold: "「天子が、身分を偽って民の娘をもてあそぶ。……詩の題には、ちょうどいいわね」" },
    invite: { yes: "「宮の書庫を、自由に読ませてくださるなら。……いいえ、それだけじゃない。あなたのそばにいたいの」", no: "「宮に入れば、わたしの詩は籠の鳥の歌になる。……街から、あなたに詩を送ります」" },
  },
  {
    id: "T3", name: "葉小蓮", kana: "よう・しょうれん", born: 285, origin: "江陵", people: "漢", west: false, job: "渡し舟の船頭の娘", temper: "shy", art: "music", likes: ["flowers", "sweets"], dislikes: ["incense"], hope: "quiet",
    bio: "渡し場の船頭の娘(架空)。人見知りで口数が少ないが、舟歌を歌うと、川の向こうまで声が届く。", robe: "#5a8a6a", trim: "#f0e0b0", spots: ["ferry", "market"], slots: [0, 2],
    meet: { title: "舟歌", lines: [{ t: "渡し舟の上。舳先で櫂をこぐ娘が、小さな声で歌っていた。" }, { t: "目が合うと、娘は真っ赤になって、歌をやめた。「……き、聞かないでください」", e: "shy" }],
      choices: [c("ask", "「続きを聞かせてくれないか」と頼む", "「……少しだけ、なら」\n小蓮の歌声が、川面に広がった。", "smile", { aff: 9, trust: 4 }), c("quiet", "黙って、川を眺める", "小蓮は、ほっとしたように、また小さく歌い出した。", "smile", { aff: 6, trust: 6 })] },
    episodes: [
      { title: "川の花", lines: [{ t: "小蓮が、岸に咲いた白い蓮を指さした。" }, { t: "「わたしの名前、あの花なんです。……泥の中から咲くからって、父が」", e: "smile" }],
        choices: [c("pretty", "「よく似合う名だ」", "「……そ、そんなこと、ないです」", "shy", { aff: 9 }), c("pick", "舟を寄せ、一輪摘んで渡す", "小蓮は、両手で蓮を受け取り、ずっと胸に抱いていた。", "joy", { aff: 10, trust: 4 })] },
      { title: "嵐の夜", lines: [{ t: "急な嵐。舟が大きく揺れ、小蓮の父が足を痛めた。" }, { t: "「……櫂を、お願いできますか。わたし一人じゃ、向こう岸まで」", e: "sad" }],
        choices: [c("row", "櫂を取り、一緒にこぐ", "嵐の中、二人で舟を岸につけた。小蓮は、震える手で袖をつかんでいた。", "surprised", { aff: 12, trust: 8 }), c("guards", "「すぐに人を呼ぶ」と、隠れた護衛に合図する", "たちまち屈強な男たちが現れ、舟を引き上げた。小蓮は、目を丸くしてこちらを見ていた。", "puzzled", { aff: 6, sus: 18 })] },
      { title: "夕焼けの川", lines: [{ t: "夕焼けの川。舟の上で、小蓮が、初めて自分から口を開いた。" }, { t: "「……あなたが来る日は、朝から、歌が上手に歌えるんです」", e: "shy" }],
        choices: [c("sing", "「その歌を、ずっと聞いていたい」", "「……はい。ずっと、歌います」", "shy", { aff: 12, trust: 4 }), c("hold", "揺れる舟の上で、そっと肩を抱く", "小蓮は、目を閉じて、頬を寄せた。", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……わ、わたしなんかで、いいんですか。……はい。うれしい、です」", no: "「……ごめんなさい。父を一人にできなくて。気持ちは、うれしいです。ほんとうに」" },
    reveal: { warm: "「……天子さま。だから、あの時、護衛の人が。……でも、櫂を一緒にこいでくれたのは、あなたです。それは、変わりません」", cold: "「……そんな、偉い方だったなんて。わたし、どうしたら……。しばらく、ひとりにしてください」" },
    invite: { yes: "「父も、宮の舟の番をさせていただけるなら。……はい。あなたのそばで、歌います」", no: "「わたしは、川の娘です。宮の池じゃ、声が出ない気がして。……ごめんなさい」" },
  },
  {
    id: "T4", name: "顧香蘭", kana: "こ・こうらん", born: 278, origin: "会稽", people: "漢", west: false, job: "薬舗の女医", temper: "devoted", art: "herbs", likes: ["books", "flowers"], dislikes: ["silk"], hope: "serve",
    bio: "薬舗を営む女医(架空)。父に医術を学び、貧しい者からは薬代を取らない。落ち着いていて、面倒見がよい。", robe: "#6a5a3a", trim: "#c8d8a0", spots: ["herbs", "temple"], slots: [0, 1, 2],
    meet: { title: "手当て", lines: [{ t: "市で、荷車にぶつかり、腕をすりむいた。薬舗の女が、手早く布を巻いてくれた。" }, { t: "「じっとして。……ほら、もう大丈夫。お代はいりません。次から、前を見て歩くこと」", e: "smile" }],
      choices: [c("thank", "「ありがとう。せめて薬代を払わせてくれ」", "「では、貧しい患者の薬代に回します。……ありがとう」", "smile", { aff: 8, trust: 8 }), c("joke", "「美しい医者に診てもらえるなら、また怪我をしよう」", "「……軽口の多い患者は、苦い薬を出しますよ」", "smile", { aff: 6 })] },
    episodes: [
      { title: "疫病の噂", lines: [{ t: "香蘭が、疲れた顔で薬を煎じていた。" }, { t: "「南の村で、熱病が出たそうです。薬が足りない。……お上は、何もしてくださらない」", e: "sad" }],
        choices: [c("help", "「薬草を買う金を出そう」と金を渡す(国庫の金20)", "「……こんなに? あなた、いったい何者なの」", "surprised", { aff: 10, trust: 10, sus: 10 }), c("carry", "「薬を運ぶのを手伝う」と、荷を背負う", "一日じゅう、村をまわった。香蘭は、何度も「ありがとう」と言った。", "smile", { aff: 10, trust: 8 })] },
      { title: "夜の薬舗", lines: [{ t: "夜更けの薬舗。香蘭が、机で居眠りをしていた。" }, { t: "目を覚ました香蘭は、肩にかけられた上着に気づいた。「……あなたの、ですか」", e: "shy" }],
        choices: [c("rest", "「少しは休め。おまえが倒れたら、皆が困る」", "「……そんなこと、言われたの、初めてです」", "shy", { aff: 11, trust: 6 }), c("stay", "黙って、隣で薬草を刻む", "二人で、明け方まで薬を作った。", "smile", { aff: 10, trust: 8 })] },
      { title: "寺の桃", lines: [{ t: "仏寺の桃の木の下。香蘭が、花びらを手のひらで受けていた。" }, { t: "「人を診るばかりで、自分の心は診たことがなかった。……あなたに会うと、脈が速くなるんです」", e: "shy" }],
        choices: [c("same", "「俺も同じだ。診てくれるか」と手首を差し出す", "香蘭は、手首を取り、そのまま、離さなかった。", "shy", { aff: 12, trust: 4 }), c("embrace", "黙って、そっと抱き寄せる", "「……医者のくせに、治し方が分かりません」香蘭は、小さく笑った。", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……はい。わたしの薬では治らない病に、かかってしまいました。あなたのせいです」", no: "「患者さんたちを置いては、どこへも行けません。……ごめんなさい。でも、嫌いになったのではないの」" },
    reveal: { warm: "「……あの時の金は、国の金だったのですね。……天子さまが、村の荷を背負ってくださった。その方を、わたしは好きになったのです」", cold: "「……身分を隠して、人の心を診るおつもりでしたか。少し、時間をください」" },
    invite: { yes: "「宮の太医署で、貧しい人の薬も作らせてくださるなら。……喜んで、お仕えします」", no: "「この街の患者さんには、わたししかいないのです。……宮には、行けません」" },
  },
  {
    id: "T5", name: "安娜蜜", kana: "あん・なみつ", born: 283, origin: "サマルカンド(康国)", people: "ソグド", west: true, job: "胡旋舞の踊り子", temper: "cheerful", art: "dance", likes: ["wine", "silk"], dislikes: ["books"], hope: "leave",
    bio: "ソグド(康国)の隊商の娘(架空)。名はソグドの言葉でアナーミチ。酒楼で胡旋舞を踊る。明るく大胆で、漢語に少しなまりがある。", robe: "#c83a5a", trim: "#f0c040", spots: ["tavern", "caravan", "market"], slots: [1, 2],
    meet: { title: "胡旋舞", lines: [{ t: "酒楼の真ん中で、赤い衣の娘が、くるくると回っていた。裾が花のように開く。" }, { t: "踊り終えた娘が、まっすぐこちらに来た。「あなた、ずっと見てたね。一緒に踊る? 踊らないなら、一杯おごって」", e: "joy" }],
      choices: [c("dance", "手を取って、一緒に回ってみる", "「あはは! 下手! でも、楽しいね!」", "joy", { aff: 10, trust: 4 }), c("wine", "葡萄酒を一杯おごる", "「ありがと。あなた、いい人。名前は? ……ヤンゲン? 変な名前!」", "smile", { aff: 7 })] },
    episodes: [
      { title: "故郷の話", lines: [{ t: "安娜蜜が、杯を手に、遠い目をした。" }, { t: "「サマルカンドはね、果物がいっぱい。父さんの隊商で、ここまで二年かかった」", e: "smile" }],
        choices: [c("ask", "「いつか、その町を見てみたい」", "「ほんと? じゃあ、わたしが案内する! 約束!」", "joy", { aff: 10, trust: 4 }), c("trade", "「ソグドの商人とは、もっと交易したいものだ」", "「……あなた、ただの商人の言い方じゃないね。役人みたい」", "puzzled", { aff: 6, sus: 12 })] },
      { title: "からまれた夜", lines: [{ t: "酔った客が、安娜蜜の腕をつかんだ。「胡の女は、黙って酌をしろ」" }, { t: "安娜蜜は笑っていたが、指先が震えていた。", e: "sad" }],
        choices: [c("stand", "間に入り、客の手を払う", "客は舌打ちして去った。「……ありがと。ほんとは、こわかった」", "sad", { aff: 12, trust: 8 }), c("order", "「無礼者、下がれ!」と一喝する", "客は、その声の威に縮みあがって逃げた。安娜蜜は、目を丸くしてこちらを見ていた。", "surprised", { aff: 9, sus: 15 })] },
      { title: "星の下の踊り", lines: [{ t: "隊商宿の中庭。焚き火のそばで、安娜蜜が、ゆっくりと踊っていた。" }, { t: "「この踊りはね、好きな人にだけ見せる踊り。……誰のためか、わかる?」", e: "shy" }],
        choices: [c("me", "「俺のため、だといい」", "「……ばか。決まってるでしょ」", "shy", { aff: 12, trust: 4 }), c("join", "焚き火のそばで、そっと手を取る", "安娜蜜は、踊りをやめて、腕の中に飛びこんできた。", "joy", { aff: 12 })] },
    ],
    confess: { yes: "「わたしも! ずっと、好き! ……ソグドの女は、好きな人に、うそはつかないよ」", no: "「好きだよ。でも、隊商は春に西へ帰るの。……あなたを、置いていくのがこわい」" },
    reveal: { warm: "「……てんし? この国の、王さま? あはは! だから、あの声! ……いいよ。王さまでも、ヤンゲンでも。わたしの好きな人は、同じ人」", cold: "「王さまが、身分を隠して、胡の女と遊んでたの? ……ソグドの女は、うそが嫌い」" },
    invite: { yes: "「宮で、踊っていいなら! ……父さんに、ちゃんと言ってね。隊商の皆にも、葡萄酒をごちそうして!」", no: "「わたしは、隊商の娘。道の上で生きてきた。……宮の壁の中では、息ができないよ」" },
  },
  {
    id: "T6", name: "白蘇芸", kana: "はく・そうん", born: 281, origin: "亀茲(クチャ)", people: "亀茲", west: true, job: "亀茲の琵琶弾き", temper: "proud", art: "music", likes: ["score", "jade"], dislikes: ["sweets"], hope: "favor",
    bio: "亀茲(クチャ)の楽人の家の娘(架空)。白は亀茲の王族に多い姓。五弦の琵琶の名手で、誇り高く、めったに笑わない。", robe: "#e8e0f0", trim: "#6a4a9a", spots: ["tavern", "temple"], slots: [1, 2],
    meet: { title: "五弦の琵琶", lines: [{ t: "酒楼の奥。白い衣の女が、五弦の琵琶を弾いていた。音が、店の喧騒を黙らせる。" }, { t: "弾き終えた女は、冷たくこちらを見た。「……拍手は結構。あなたに、この曲が分かるとは思えないわ」", e: "normal" }],
      choices: [c("honest", "「分からない。だが、胸が痛くなった」と正直に言う", "「……そう。それなら、少しは分かっているのかもしれないわね」", "puzzled", { aff: 9, trust: 5 }), c("expert", "「亀茲の楽だな。宮廷でも聞いたことがある」", "「宮廷で? ……あなた、何者?」", "surprised", { aff: 6, sus: 12 })] },
    episodes: [
      { title: "誇り", lines: [{ t: "蘇芸が、楽譜を見せた。亀茲の文字で書かれている。" }, { t: "「この国の人は、わたしたちの楽を『胡の騒ぎ』と言うの。……わたしの祖父は、亀茲の王の前で弾いたのに」", e: "angry" }],
        choices: [c("respect", "「おまえの楽は、この国の誰の楽より美しい」", "「……あなたにそう言われると、腹が立たないのは、なぜかしら」", "shy", { aff: 10, trust: 6 }), c("teach", "「その楽を、この国に広めてはどうだ」", "「……広める? 誰が聞いてくれるというの」", "puzzled", { aff: 7, trust: 4 })] },
      { title: "切れた弦", lines: [{ t: "演奏の途中、弦が切れた。客が笑う。蘇芸は、唇を噛んでいた。" }, { t: "「……替えの弦は、亀茲にしかないの」", e: "sad" }],
        choices: [c("find", "西市を駆けまわり、亀茲の弦を探して渡す", "「……一日じゅう、探してくれたの? ……ばかな人」\n蘇芸は、初めて笑った。", "joy", { aff: 12, trust: 8 }), c("buy", "「宮の楽府から取り寄せよう」", "「楽府から? ……あなた、本当に商人なの?」", "puzzled", { aff: 8, sus: 15 })] },
      { title: "月の曲", lines: [{ t: "仏寺の境内。蘇芸が、月の下で、静かな曲を弾いていた。" }, { t: "「……この曲は、誰にも聞かせたことがない。母が、父に贈った曲」", e: "shy" }],
        choices: [c("listen", "目を閉じて、最後まで聞く", "曲が終わると、蘇芸は琵琶を置き、こちらの胸に額をあずけた。", "shy", { aff: 12, trust: 4 }), c("words", "「その曲を、俺に贈ってくれるのか」", "「……言わせないで。分かるでしょう」", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……亀茲の女は、一度決めたら、二度と心を変えないわ。それでも、いいのね」", no: "「わたしの誇りが、まだ許さないの。……あなたが、本当は何者なのか、分からないうちは」" },
    reveal: { warm: "「……やはり。宮廷の楽を知っていて、楽府から弦を取り寄せられる商人なんて、いないもの。……天子さま。わたしの楽を、宮で聞いてくださる?」", cold: "「天子さまが、亀茲の楽人を試していらしたの? ……わたしの誇りは、安くないわ」" },
    invite: { yes: "「宮の楽府で、亀茲の楽を弾かせてくださるなら。……いいえ。あなたのために弾きたいの」", no: "「宮の楽人になれば、わたしの楽は命じられて弾くものになる。……それは、できないわ」" },
  },
  {
    id: "T7", name: "尉遅玉", kana: "うっち・ぎょく", born: 284, origin: "于闐(ホータン)", people: "于闐", west: true, job: "于闐の玉商人の娘", temper: "clever", art: "go", likes: ["jade", "books"], dislikes: ["flowers"], hope: "study",
    bio: "于闐(ホータン)の玉商人の娘(架空)。尉遅は于闐の名門の姓。玉の目利きで、算術と囲碁が得意。商売には厳しいが、根は優しい。", robe: "#3a8a7a", trim: "#f0f0e0", spots: ["caravan", "market"], slots: [0, 1],
    meet: { title: "玉の目利き", lines: [{ t: "西市の露店。緑の衣の娘が、玉を光にかざしていた。" }, { t: "「その玉、偽物よ。買うならやめなさい。……本物は、こっち。値は三倍だけど」", e: "smile" }],
      choices: [c("trust", "「おまえの目を信じる。本物をもらおう」", "「いい判断。商人なら、目利きを信じなきゃね」", "smile", { aff: 8, trust: 6 }), c("haggle", "値切ってみる", "「あら、なかなかやるわね。……じゃあ、碁で勝ったら半値にしてあげる」", "joy", { aff: 8 })] },
    episodes: [
      { title: "碁の勝負", lines: [{ t: "隊商宿の一室。尉遅玉と、碁盤をはさんで向かい合った。" }, { t: "「本気で打ってよ。手加減されるのは、大嫌い」", e: "normal" }],
        choices: [c("serious", "本気で打ち、僅差で負ける", "「……いい碁だった。あなたの碁は、国を治める人の碁ね」", "smile", { aff: 10, trust: 6, sus: 6 }), c("lose", "わざと負ける", "「……今、わざと負けたでしょう。分かるのよ」", "angry", { aff: 2 })] },
      { title: "盗賊の噂", lines: [{ t: "尉遅玉が、帳簿を前に、ため息をついた。" }, { t: "「河西の道に、盗賊が出るの。隊商が二つ襲われた。……誰か、守ってくれればいいのに」", e: "sad" }],
        choices: [c("promise", "「その道は、きっと安全になる」と請け合う", "数日後、河西に官軍が出たという噂が流れた。尉遅玉は、じっとこちらを見ていた。", "puzzled", { aff: 10, trust: 6, sus: 15 }), c("comfort", "「隊商が帰るまで、ここにいろ」と励ます", "「……ありがとう。あなたがいると、少し安心する」", "smile", { aff: 10, trust: 6 })] },
      { title: "玉の約束", lines: [{ t: "尉遅玉が、小さな白玉を差し出した。" }, { t: "「于闐では、白玉は、心を渡すしるし。……受け取るか、返すか。今、決めて」", e: "shy" }],
        choices: [c("take", "白玉を受け取り、手を握る", "「……受け取ったわね。もう返品はできないわよ」尉遅玉は、真っ赤な顔で笑った。", "shy", { aff: 12, trust: 4 }), c("give", "白玉を受け取り、自分の帯の飾りを渡す", "「……交換ね。いい取引だわ」", "joy", { aff: 12 })] },
    ],
    confess: { yes: "「……計算では、こうなる確率は低かったのに。はい。わたしの負けよ」", no: "「あなたのこと、まだ帳簿に書ききれないの。……もう少し、見ていたい」" },
    reveal: { warm: "「……知ってた、とは言わないけれど。河西に官軍が出た時、まさか、と思ったの。……天子さま。玉は、返さないわよ」", cold: "「……天子さまが、商人のふりをして値切っていたの? 取引の相手を偽るのは、一番の罪よ」" },
    invite: { yes: "「宮で、西域との交易を任せてくださるなら。……いいえ、それは口実。あなたのそばにいたいの」", no: "「わたしは、于闐と、この国の間に立つ商人でいたい。……宮に入ったら、それができなくなる」" },
  },
  {
    id: "T8", name: "薩薇", kana: "さつ・び", born: 280, origin: "波斯(ペルシア)", people: "波斯", west: true, job: "波斯の香料商の娘", temper: "devoted", art: "herbs", likes: ["incense", "glass"], dislikes: ["bow"], hope: "family",
    bio: "波斯(ペルシア)の香料商の娘(架空)。名は波斯の言葉でサヴィー。薔薇水と乳香を商う。星と詩を愛し、穏やかで情が深い。", robe: "#2a3a7a", trim: "#d0a040", spots: ["caravan", "temple"], slots: [1, 2],
    meet: { title: "薔薇の香り", lines: [{ t: "隊商宿の一角に、甘い香りが漂っていた。青い衣の女が、小瓶を並べている。" }, { t: "「薔薇の水です。……あなたの国には、この花はないでしょう? 手首に、一滴どうぞ」", e: "smile" }],
      choices: [c("smell", "手首を差し出し、香りをかぐ", "「ふふ。いい顔。あなたの国の人は、香りを知ると、皆その顔をするの」", "smile", { aff: 8, trust: 5 }), c("buy", "小瓶を一つ買う", "「ありがとう。……贈る方がいるの? それとも、ご自分に?」", "puzzled", { aff: 6 })] },
    episodes: [
      { title: "星の名", lines: [{ t: "夜の中庭。薩薇が、星を指さした。" }, { t: "「あの赤い星を、わたしの国では『ティシュトリヤ』と呼ぶの。雨を呼ぶ星」", e: "smile" }],
        choices: [c("ask", "「この国では、あれを何と呼ぶか知っているか」と教える", "「……天狼? 狼の星。同じ星なのに、違う物語。素敵」", "joy", { aff: 10, trust: 4 }), c("listen", "「おまえの国の物語を、もっと聞かせてくれ」", "薩薇は、夜が更けるまで、遠い国の物語を語った。", "smile", { aff: 10, trust: 6 })] },
      { title: "父の病", lines: [{ t: "薩薇が、隊商宿の戸口で泣いていた。" }, { t: "「父が、熱を出して……。この国の医者は、胡の者は診ないと」", e: "sad" }],
        choices: [c("doctor", "街の薬舗の女医(顧香蘭)のもとへ連れていく", "香蘭は、何も聞かずに診てくれた。父の熱は、三日で下がった。", "joy", { aff: 12, trust: 8 }), c("court", "「宮の太医を呼ぼう」", "太医が来た。薩薇は、深く頭を下げたあと、じっとこちらを見ていた。", "puzzled", { aff: 10, trust: 6, sus: 18 })] },
      { title: "香炉の煙", lines: [{ t: "仏寺の回廊。薩薇が、乳香を焚いていた。煙が、ゆっくりと二人を包む。" }, { t: "「波斯の詩に、こういう句があるの。『あなたは、わたしの夜の灯』……意味、分かる?」", e: "shy" }],
        choices: [c("answer", "「おまえも、俺の灯だ」", "薩薇は、香炉を置いて、そっと胸に寄りそった。", "shy", { aff: 12, trust: 4 }), c("hand", "答えのかわりに、手を取って指をからめる", "「……言葉より、ずっと分かりやすい答えね」", "shy", { aff: 12 })] },
    ],
    confess: { yes: "「……はい。遠い国から来たのは、あなたに会うためだったのかもしれない」", no: "「父が国へ帰ると言ったら、わたしはついていかなければならない。……だから、まだ、はいと言えないの」" },
    reveal: { warm: "「……太医を呼べる商人なんて、いないもの。分かっていたわ、少しだけ。……あなたが誰でも、わたしの灯であることは変わらない」", cold: "「……天子さま。わたしは、遠い国の女です。からかわれるのには、慣れていないの」" },
    invite: { yes: "「父も、この国で商いを続けられるなら。……はい。あなたの宮に、薔薇を植えさせてくださいね」", no: "「わたしの国では、娘は父のもとを離れられないの。……ごめんなさい」" },
  },
];

export function townGirl(id: string): TownGirl | undefined {
  return TOWN_GIRLS.find((g) => g.id === id);
}

// ===================== 街の出来事 =====================

export interface TownEvent {
  id: string;
  title: string;
  spots: Spot[];
  slots: number[];
  /** その場にいる女性が関わるとき、その人の名で文を差しかえる({girl}) */
  needGirl?: boolean;
  lines: string[];
  choices: (TChoice & { gold?: number; note?: string })[];
}

export const TOWN_EVENTS: TownEvent[] = [
  { id: "drunk", title: "酔漢", spots: ["market", "tavern"], slots: [1, 2], needGirl: true, lines: ["酔った男が、{girl}にからんでいる。「いいから、酌をしろ」", "周りの者は、見て見ぬふりをしている。"],
    choices: [c("stop", "間に入って、男を止める", "男はよろめいて去った。{girl}は、ほっと息をついた。「……ありがとう」", "smile", { aff: 10, trust: 6 }), c("guards", "隠れた護衛に、目で合図する", "男は、どこからか現れた男たちに、たちまち連れて行かれた。{girl}は、不思議そうにこちらを見ている。", "puzzled", { aff: 6, sus: 15 })] },
  { id: "beggar", title: "物乞いの子", spots: ["market", "temple"], slots: [0, 1], lines: ["痩せた子どもが、袖を引いた。「……旦那さま、何か食べるものを」", "聞けば、北の戦から逃げてきたという。"],
    choices: [c("feed", "饅頭を買って、分けてやる", "子どもは、むさぼるように食べた。北の民の暮らしの苦しさを、肌で知った。", "sad", { gold: -2, note: "北から逃れた民の暮らしを、街で見た" }), c("order", "「流民の救済を考えねばならぬ」とつぶやく", "そばで聞いていた男が、「役人みたいな口ぶりだ」と笑った。", "puzzled", { gold: 0, sus: 5, note: "流民の救済について、街の声を聞いた" })] },
  { id: "poem", title: "茶館の詩会", spots: ["teahouse"], slots: [1, 2], needGirl: true, lines: ["茶館で、詩会が開かれていた。題は「春の川」。{girl}も、客の後ろから見ている。", "「そこの旅の方も、一首いかがです?」"],
    choices: [c("plain", "素朴な句を詠む", "「……飾り気がないのに、景色が見える」と{girl}が小さく言った。", "smile", { aff: 7 }), c("court", "宮廷風の、きらびやかな句を詠む", "座がしんとした。「……まるで、宮中の詩人のような」誰かがつぶやいた。", "surprised", { aff: 5, sus: 12 }), c("pass", "「下手なので」と遠慮する", "「残念」と{girl}が笑った。", "smile", { aff: 2 })] },
  { id: "caravan", title: "隊商の到着", spots: ["caravan", "market"], slots: [0, 1], lines: ["駱駝の鈴の音。西から、大きな隊商が着いた。", "玻璃の器、葡萄酒、香料、玉。見たことのない品が並ぶ。"],
    choices: [c("ask", "隊長に、西の道のことを聞く", "隊長は、河西の道と、さらに西の国々のことを詳しく語った。", "smile", { note: "西域の道と国々の話を、隊商から聞いた" }), c("buy", "玻璃の器を買う(金15)", "日の光を通すと、器は七色に光った。", "joy", { gold: -15, note: "西域の隊商から、玻璃の器を買った" })] },
  { id: "lantern", title: "灯籠の夕べ", spots: ["market", "ferry", "temple"], slots: [2], needGirl: true, lines: ["夕暮れ。街じゅうに灯籠がともり、川には灯籠が流れていく。", "{girl}が、灯籠を手に、こちらを見つけた。「……一緒に、流しませんか」"],
    choices: [c("float", "一緒に灯籠を流し、願いをかける", "二つの灯りが、寄りそうように流れていった。「……何を願ったの?」「秘密だ」", "shy", { aff: 12, trust: 4 }), c("watch", "並んで、流れる灯りを眺める", "言葉はなくても、肩が触れていた。", "smile", { aff: 8 })] },
  { id: "official", title: "役人の不正", spots: ["market"], slots: [0, 1], lines: ["市の役人が、野菜売りの老婆から、決まり以上の税を取り立てている。", "「払えぬなら、店をたたんでもらおう」"],
    choices: [c("later", "顔を覚え、あとで宮から調べさせる", "数日後、その役人は職を解かれたという。誰がやったのか、街の者は知らない。", "smile", { note: "市の役人の不正を、宮から調べさせた" }), c("reveal", "「その者を捕らえよ!」と命じる(正体が知れるかもしれない)", "護衛が役人を捕らえた。市じゅうが、こちらを見ている。「……あのお方は、いったい」", "surprised", { sus: 30, note: "市で、役人の不正をその場で裁いた" }), c("pay", "老婆のかわりに、税を払ってやる(金5)", "老婆は、何度も頭を下げた。", "sad", { gold: -5, note: "市の老婆を助けた" })] },
  { id: "rain", title: "通り雨", spots: ["ferry", "books", "herbs"], slots: [0, 1, 2], needGirl: true, lines: ["急な雨。軒下に駆けこむと、{girl}も雨宿りをしていた。", "「……ひどい雨。しばらく、やみそうにないですね」"],
    choices: [c("talk", "雨がやむまで、とりとめのない話をする", "雨の音の中、いつもより長く話した。", "smile", { aff: 8, trust: 4 }), c("coat", "上着を脱いで、{girl}の肩にかける", "「……あなたが濡れてしまう」「いいんだ」", "shy", { aff: 10 })] },
  { id: "monk", title: "西域の僧", spots: ["temple"], slots: [0, 1], lines: ["仏寺で、亀茲から来たという僧が、経を漢語に訳していた。", "「この国の言葉は難しい。……あなた、筆は立ちますか」"],
    choices: [c("help", "一緒に、経の言葉を考える", "僧は喜び、西域の国々の話をしてくれた。", "smile", { note: "西域の僧の訳経を手伝った" }), c("donate", "寺に寄進する(金10)", "僧は、深く合掌した。", "smile", { gold: -10, note: "仏寺に寄進した" })] },
];

// ===================== 状態 =====================

export interface GirlState {
  met: boolean;
  aff: number;
  trust: number;
  /** 疑い(皇帝ではないかという)。100 で正体が知れる */
  sus: number;
  /** 済ませた話の数(0〜3) */
  ep: number;
  lover: boolean;
  /** 正体を知っている */
  known: boolean;
  /** 正体を知られないまま恋人になった */
  secret?: boolean;
  /** 宮に入った・断った・街を去った */
  status: "town" | "palace" | "gone";
  npc?: string;
  /** 行いをした外出の番号(同じ外出で何度も上げられない) */
  done: Record<string, number>;
  tries: number;
  /** 想いを告げて断られた日(この日から20日は、また告げられない) */
  coolUntil?: number;
}

export interface TownSave {
  out: boolean;
  outing: number;
  spot: Spot;
  alias: string;
  /** 最後に出た刻(日×4+刻)。同じ刻に二度は出られない */
  lastOut: number;
  girls: Partial<Record<TownId, GirlState>>;
  /** 外出ごとに起きた出来事(同じ外出で同じ出来事は起きない) */
  evDone: Record<string, number>;
  log: string[];
}

const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));

/** 口をすべらせる言葉(皇帝だと悟られる) */
export const SLIP_WORDS = ["朕", "陛下", "皇帝", "天子", "後宮", "宮中", "妃", "勅", "詔", "玉座", "朝廷", "わが国", "国庫", "臣下", "皇后", "宮廷", "殿下", "王宮"];
const GOOD_WORDS = ["綺麗", "きれい", "美しい", "素敵", "ありがとう", "好き", "会いたかった", "楽しい", "可愛い", "かわいい", "すごい", "上手", "優しい", "やさしい", "うれしい", "嬉しい", "似合う"];
const BAD_WORDS = ["黙れ", "うるさい", "醜い", "馬鹿", "ばか者", "下がれ", "命令", "従え", "卑しい", "胡の女"];

export class TownSystem {
  s: TownSave = TownSystem.empty();

  constructor(private readonly P: PalaceSystem, private readonly c: Campaign) {}

  static empty(): TownSave {
    return { out: false, outing: 0, spot: "market", alias: "楊玄", lastOut: -1, girls: {}, evDone: {}, log: [] };
  }

  private get day(): number {
    return Math.floor(this.c.day);
  }

  private stamp(): number {
    return this.day * 4 + this.P.slot;
  }

  /** 都の名(街の名) */
  cityName(): string {
    const f = this.P.factionId;
    return (f && this.c.capitalCityOf(f)?.name) || "都";
  }

  st(id: TownId): GirlState {
    return (this.s.girls[id] ??= { met: false, aff: 0, trust: 10, sus: 0, ep: 0, lover: false, known: false, status: "town", done: {}, tries: 0 });
  }

  stage(id: TownId): number {
    const g = this.st(id);
    if (g.lover) return 4;
    return g.aff >= 60 ? 3 : g.aff >= 35 ? 2 : g.aff >= 15 ? 1 : 0;
  }

  canGo(): string | null {
    if (!this.P.active) return "皇帝生活の画面から出かけられます";
    if (this.s.out) return "いま、街に出ています";
    if (this.P.slot === 3) return "夜は宮門が閉じています(朝・昼・夕に出かけられます)";
    if (this.s.lastOut === this.stamp()) return "この刻は、もう街へ出ました(時を進めると、また出かけられます)";
    return null;
  }

  go(): string | null {
    const why = this.canGo();
    if (why) return why;
    this.s.out = true;
    this.s.outing++;
    this.s.spot = "market";
    this.s.lastOut = this.stamp();
    this.P.note(`身分を隠し、「${this.s.alias}」として${this.cityName()}の街に出た`);
    return null;
  }

  /** 宮へ戻る(街で過ごした分、刻が一つ進む。進めるのは画面の側) */
  back(): void {
    this.s.out = false;
  }

  /** いまの場所にいる女性(会える刻で、日によって来ないこともある) */
  here(spot: Spot = this.s.spot): TownGirl[] {
    const slot = this.P.slot;
    return TOWN_GIRLS.filter((g) => {
      const st = this.st(g.id);
      if (st.status !== "town" || !g.spots.includes(spot) || !g.slots.includes(slot)) return false;
      // いちばん来やすい場所(はじめの場所)には、たいていいる。ほかの場所は日による
      const home = g.spots[0] === spot;
      return home ? chance(`town|${g.id}|${this.day}|${slot}`) < 0.85 : chance(`town|${g.id}|${spot}|${this.day}|${slot}`) < 0.4;
    });
  }

  /** 場所を移る。出来事が起きれば返す */
  moveTo(spot: Spot): TownEvent | null {
    this.s.spot = spot;
    return this.eventAt(spot);
  }

  eventAt(spot: Spot): TownEvent | null {
    const slot = this.P.slot;
    const girls = this.here(spot).filter((g) => this.st(g.id).met);
    const cands = TOWN_EVENTS.filter((e) => e.spots.includes(spot) && e.slots.includes(slot) && this.s.evDone[e.id] !== this.s.outing && (!e.needGirl || girls.length));
    if (!cands.length) return null;
    const r = chance(`townev|${spot}|${this.day}|${slot}|${this.s.outing}`);
    if (r > 0.45) return null;
    return cands[Math.floor(chance(`townevp|${spot}|${this.day}|${this.s.outing}`) * cands.length)];
  }

  /** 出来事に関わる女性(その場にいる、出会った人の一人) */
  eventGirl(): TownGirl | undefined {
    return this.here().filter((g) => this.st(g.id).met)[0];
  }

  /** 出来事の答え */
  answerEvent(ev: TownEvent, choiceId: string, girlId?: TownId): { line: string; effect: string; e: Expr } | string {
    const ch = ev.choices.find((x) => x.id === choiceId);
    if (!ch) return "選択肢がありません";
    if (this.s.evDone[ev.id] === this.s.outing) return "その出来事は、もう済みました";
    const purse = this.P.factionId ? this.c.factionStates[this.P.factionId] : undefined;
    if (ch.gold && ch.gold < 0 && (!purse || purse.gold < -ch.gold)) return `手持ちの金が足りません(金${-ch.gold})`;
    this.s.evDone[ev.id] = this.s.outing;
    if (ch.gold && purse) purse.gold += ch.gold;
    const g = girlId ? townGirl(girlId) : undefined;
    const effects: string[] = [];
    if (g) {
      const st = this.st(g.id);
      if (ch.aff) { st.aff = clamp(st.aff + ch.aff); effects.push(`${g.name}の好意+${ch.aff}`); }
      if (ch.trust) { st.trust = clamp(st.trust + ch.trust); effects.push(`信頼+${ch.trust}`); }
    }
    if (ch.sus) effects.push(this.raiseSus(ch.sus, g?.id));
    if (ch.gold) effects.push(`金${ch.gold}`);
    if (ch.note) { this.P.note(ch.note); effects.push(ch.note); }
    this.log(`${ev.title}:${ch.label}`);
    const name = g?.name ?? "娘";
    return { line: ch.reply.replace(/\{girl\}/g, name), effect: effects.filter(Boolean).join("・") || "街の出来事が済みました", e: ch.e };
  }

  /** 疑いを上げる(その場にいる、出会った人みんな。名を指せばその人は多めに) */
  raiseSus(v: number, main?: TownId): string {
    const out: string[] = [];
    for (const g of this.here()) {
      const st = this.st(g.id);
      if (!st.met || st.known) continue;
      const add = g.id === main ? v : Math.round(v / 2);
      st.sus = clamp(st.sus + add);
      if (st.sus >= 100) {
        st.known = true;
        out.push(`${g.name}に正体が知れた`);
        this.log(`${g.name}に、皇帝であることが知れた`);
      }
    }
    return out.length ? out.join("・") : `疑い+${v}`;
  }

  /** 次に出る場面(出会い、または段階の話) */
  scene(id: TownId): { kind: "meet" | "ep"; sc: TScene } | null {
    const g = townGirl(id);
    if (!g) return null;
    const st = this.st(id);
    if (st.status !== "town") return null;
    if (!st.met) return { kind: "meet", sc: g.meet };
    if (st.ep < 3 && this.stage(id) >= st.ep + 1) return { kind: "ep", sc: g.episodes[st.ep] };
    return null;
  }

  answer(id: TownId, kind: "meet" | "ep", choiceId: string): { line: string; effect: string; e: Expr } | string {
    const g = townGirl(id);
    const cur = this.scene(id);
    if (!g || !cur || cur.kind !== kind) return "その場面はありません";
    const ch = cur.sc.choices.find((x) => x.id === choiceId);
    if (!ch) return "選択肢がありません";
    const st = this.st(id);
    if (kind === "meet") st.met = true;
    else st.ep++;
    st.aff = clamp(st.aff + (ch.aff ?? 0));
    st.trust = clamp(st.trust + (ch.trust ?? 0));
    const effects = [ch.aff ? `好意${ch.aff > 0 ? "+" : ""}${ch.aff}` : "", ch.trust ? `信頼+${ch.trust}` : ""];
    if (ch.sus) {
      st.sus = clamp(st.sus + ch.sus);
      effects.push(`疑い+${ch.sus}`);
      if (st.sus >= 100 && !st.known) { st.known = true; effects.push(`${g.name}に正体が知れた`); }
    }
    this.log(`${g.name}:${cur.sc.title}(${ch.label})`);
    if (kind === "meet") this.P.note(`街で${g.name}(${g.job})と出会った`);
    // Version 90:記憶(出会い・話)。出会いの場所と刻も覚える
    const R = this.P.romance;
    const m = R.mind(id);
    if (m) {
      if (kind === "meet") { R.heart.meet(m, R.link(id)!); R.heart.remember(m, "relation", `${this.cityName()}の${SPOT_LABEL[this.s.spot]}で、${this.s.alias}とはじめて言葉を交わした(${cur.sc.title})`, { w: 5, tags: ["出会い", SPOT_LABEL[this.s.spot]] }); }
      else R.heart.remember(m, "long", `${cur.sc.title}:${this.s.alias}は「${ch.label}」`, { w: 3, tags: [cur.sc.title] });
    }
    return { line: ch.reply, effect: effects.filter(Boolean).join("・") || "話が進んだ", e: ch.e };
  }

  /** 文字の会話の一言。好意・疑いの変化と、台本の返事(気持ちの向き) */
  talk(id: TownId, said: string): { gist: string; effect: string; slip: string[]; recall?: string; expr?: Expr } {
    const g = townGirl(id)!;
    const st = this.st(id);
    const first = st.done.talk !== this.s.outing;
    st.done.talk = this.s.outing;
    let aff = first ? 4 : 1;
    const good = GOOD_WORDS.some((w) => said.includes(w));
    const bad = BAD_WORDS.some((w) => said.includes(w));
    if (good) aff += 2;
    if (bad) aff = -6;
    st.aff = clamp(st.aff + aff);
    const slip = st.known ? [] : SLIP_WORDS.filter((w) => said.includes(w));
    const effects = [`${g.name}の好意${aff >= 0 ? "+" : ""}${aff}`];
    if (slip.length) {
      st.sus = clamp(st.sus + 20 * slip.length);
      effects.push(`口がすべった(「${slip.join("」「")}」)。疑い+${20 * slip.length}`);
      if (st.sus >= 100) { st.known = true; effects.push(`${g.name}に正体が知れた`); this.log(`${g.name}に、皇帝であることが知れた(口がすべった)`); }
    }
    const stage = this.stage(id);
    let gist = bad ? "……そういう言い方は、好きじゃないです。" : slip.length ? "……え? 今、なんて? あなた、いったい……" : stage >= 3 ? "……あなたと話していると、時間がたつのを忘れます。" : stage >= 1 ? "ふふ。また会えましたね。" : "……あの、どちらさまでしょう。";
    // Version 90:心と記憶(怒り・寂しさ・再会・覚えたこと・季節の思い出)
    const h = this.P.romance.talk(id, said);
    if (h) {
      if (h.reunion >= 10) { effects.push(`${h.reunion}日ぶりの再会`); if (!bad && !slip.length) gist = `……${h.reunion >= 30 ? "ずいぶん" : ""}お久しぶりです。もう来てくださらないのかと思っていました。`; }
      if (h.kept.length) effects.push("会いに来る約束を守った");
      if (h.got.includes("約束")) effects.push(`${g.name}は約束を覚えている`);
      for (const x of h.got.filter((x) => x !== "約束" && x !== "謝罪")) effects.push(`${g.name}は「${x}」と覚えた`);
      if (h.quarrel) effects.push(h.quarrel);
      if (h.recall && !bad && !slip.length) gist = `そういえば……${h.recall.replace(/^.*?、/, "")}ね。覚えていますよ。`;
    }
    // Version 91:決まった一言ではなく、話しかけた言葉の中身に応じた返事(口のすべり・再会・季節の思い出のときは、その返事を優先)
    let expr: Expr | undefined;
    const special = bad || slip.length > 0 || (h && (h.reunion >= 10 || !!h.recall));
    if (!special) {
      const loc = this.P.romance.local(id, said, { sire: st.known ? this.P.harem.word("陛下") : `${this.s.alias}さま`, stage });
      if (loc) { gist = loc.text; expr = loc.expr; }
    }
    return { gist, effect: effects.join("・"), slip, recall: h?.recall, expr };
  }

  /** 一緒に歩く(顔見知りから。外出に一度) */
  walk(id: TownId): { line: string; effect: string } | string {
    const g = townGirl(id)!;
    const st = this.st(id);
    if (this.stage(id) < 1) return "まだ、一緒に歩くほどの仲ではありません";
    if (st.done.walk === this.s.outing) return "今日は、もう一緒に歩きました";
    st.done.walk = this.s.outing;
    st.aff = clamp(st.aff + 6);
    st.trust = clamp(st.trust + 3);
    const where = SPOT_LABEL[g.spots[1] ?? g.spots[0]];
    this.P.romance.event(id, "walk", { kind: "long", text: `${this.s.alias}と並んで、${where}のあたりまで歩いた`, first: "walk" });
    return { line: `${g.name}と並んで、${where}のあたりまで歩いた。`, effect: `好意+6・信頼+3` };
  }

  /** 小さな贈り物(金10。外出に一度。好きなものなら多め) */
  gift(id: TownId): { line: string; effect: string } | string {
    const g = townGirl(id)!;
    const st = this.st(id);
    if (st.done.gift === this.s.outing) return "今日は、もう贈り物をしました";
    const purse = this.P.factionId ? this.c.factionStates[this.P.factionId] : undefined;
    if (!purse || purse.gold < 10) return "手持ちの金が足りません(金10)";
    purse.gold -= 10;
    st.done.gift = this.s.outing;
    const aff = 5;
    st.aff = clamp(st.aff + aff);
    this.P.romance.event(id, "gift", { kind: "long", text: `${this.s.alias}から、街の小間物屋の品を贈られた` });
    return { line: `街の小間物屋で選んだ品を、${g.name}に贈った。`, effect: `好意+${aff}・金-10` };
  }

  /** 想いを告げる(想い合う段階で、好意85以上)。決めるのは本人 */
  confess(id: TownId): { line: string; effect: string; ok: boolean } | string {
    const g = townGirl(id)!;
    const st = this.st(id);
    if (st.lover) return "もう恋人です";
    if (this.stage(id) < 3 || st.ep < 3) return "まだ、想いを告げる時ではありません(三つの話を済ませ、想い合う仲になってから)";
    if (st.aff < 85) return `もう少し、心が近づいてから(好意${Math.round(st.aff)}/85)`;
    if (st.coolUntil !== undefined && this.day < st.coolUntil) return "断られたばかりです。少し時を置きましょう";
    // Version 90:恋心が強くても、信頼が低い・怒りや不満が強い・喧嘩のさなかなら、受けない(本人の気持ち)
    const R = this.P.romance;
    const hv = R.values(id);
    const heartNo = !!hv && (hv.trust < 30 || hv.anger >= 60 || hv.discontent >= 60 || !!R.mind(id)?.quarrel);
    const ok = !heartNo && chance(`townconf|${id}|${st.tries}|${this.s.outing}`) < 0.55 + st.trust / 200;
    st.tries++;
    if (!ok) {
      R.event(id, "confess_no", { kind: "relation", text: `${this.s.alias}に想いを告げられたが、${heartNo ? "まだ心から信じきれず" : ""}答えられなかった` });
      st.coolUntil = this.day + 20;
      return { line: g.confess.no, effect: `${g.name}は、まだ答えられないと言った(本人の気持ちを尊重する。20日ほど時を置く)`, ok: false };
    }
    st.lover = true;
    st.secret = !st.known;
    R.event(id, "confess_yes", { kind: "relation", text: `${this.s.alias}に想いを告げられ、恋人になった`, first: "confess" });
    if (st.known) R.rivalNews(id, `${g.name}という街の娘`);
    this.log(`${g.name}と恋人になった${st.secret ? "(正体を知られないまま)" : ""}`);
    this.P.note(`街で${g.name}と想いを通わせた${st.secret ? `(${this.s.alias}として。正体は知られていない)` : ""}`);
    return { line: g.confess.yes, effect: st.secret ? `${g.name}と恋人になった。皇帝だとは、悟られていない` : `${g.name}と恋人になった`, ok: true };
  }

  /** 正体を明かす */
  reveal(id: TownId): { line: string; effect: string; warm: boolean } | string {
    const g = townGirl(id)!;
    const st = this.st(id);
    if (st.known) return "もう、正体を知られています";
    if (this.stage(id) < 2) return "まだ、そこまでの仲ではありません";
    st.known = true;
    const warm = st.lover || st.trust >= 50;
    if (!warm) {
      st.aff = clamp(st.aff - 10);
      st.trust = clamp(st.trust - 10);
    }
    this.log(`${g.name}に、自分から正体を明かした`);
    this.P.romance.event(id, warm ? "reveal_warm" : "reveal_cold", { kind: "relation", text: `${this.s.alias}が、じつは皇帝だと打ち明けた(${warm ? "受け入れた" : "傷ついた"})`, first: "reveal" });
    return { line: warm ? g.reveal.warm : g.reveal.cold, effect: warm ? `${g.name}は、正体を受け入れた` : `${g.name}は傷ついた(好意-10・信頼-10)`, warm };
  }

  /** 宮に迎えたいと伝える(恋人で、正体を知っている人)。決めるのは本人 */
  invite(id: TownId): { line: string; effect: string; ok: boolean; npc?: PalaceNpc } | string {
    const g = townGirl(id)!;
    const st = this.st(id);
    if (!st.lover) return "まず、恋人になってから";
    if (!st.known) return "宮に迎えるには、正体を明かす必要があります";
    if (st.status !== "town") return "その人は、もう街にいません";
    const ok = chance(`towninv|${id}|${st.tries}|${this.s.outing}`) < 0.6 + st.trust / 250;
    st.tries++;
    if (!ok) {
      st.coolUntil = this.day + 20;
      return { line: g.invite.no, effect: `${g.name}は、街に残ることを選んだ(恋人のまま。本人の意思を尊重する)`, ok: false };
    }
    const n = this.enterPalace(g);
    if (typeof n === "string") return n;
    return { line: g.invite.yes, effect: `${g.name}が、${n.title}として宮に入った(本人の同意による)`, ok: true, npc: n };
  }

  private enterPalace(g: TownGirl): PalaceNpc | string {
    const f = this.P.factionId;
    if (!f) return "国がありません";
    const ct = this.c.court;
    const title = "才人";
    const p = ct.addPalaceLady(f, { name: g.name, born: g.born, people: g.people, seed: `town|${g.id}`, bio: `${g.bio}街で出会い、宮に入る。架空の人物(ゲームの中の人物。史実の人物ではありません)`, title });
    const err = ct.palaceConsort(f, p.id, { harem: this.P.harem.on() });
    if (err) {
      // 迎えられないとき(側室の上限など)は、人物を取り消し、街に残る
      const i = persons.findIndex((x) => x.id === p.id);
      if (i >= 0) persons.splice(i, 1);
      const j = ct.added.findIndex((x) => x.id === p.id);
      if (j >= 0) ct.added.splice(j, 1);
      return `いまは宮に迎えられません(${err})。${g.name}は、街で待つと言った`;
    }
    const st = this.st(g.id);
    const n: PalaceNpc = {
      id: `tw_${g.id}`, personId: p.id, name: g.name, born: g.born, origin: g.origin, rank: "consort", title, temper: g.temper, art: g.art,
      likes: g.likes, dislikes: g.dislikes, hope: g.hope, looks: { robe: g.robe, trim: g.trim, hair: 0, height: 1.6 },
      intimacy: clamp(st.aff * 0.5), trust: clamp(st.trust), romance: clamp(st.aff * 0.7), regard: 60, jealousy: 0, mood: 70, bond: "spouse", relations: {}, last: {}, declined: 0, fictional: true, seen: this.day,
      portrait: g.id, bio: g.bio, town: g.id,
    };
    this.P.npcs.push(n);
    st.status = "palace";
    st.npc = n.id;
    this.P.remember(n, "story", `街で「${this.s.alias}」と出会い、恋をして、宮に入った`);
    // Version 90:街での心と記憶は、そのまま引き継ぐ(鍵は街の ID のまま)
    const R = this.P.romance;
    const m = R.mind(g.id);
    if (m) R.heart.first(m, "palace", `皇帝の求めに応じ、${title}として宮に入った`);
    R.rivalNews(g.id, `${g.name}という新しい妃`);
    this.P.note(`${g.name}が${title}として宮に入った(街で出会い、本人の同意による)`);
    this.P.report("palace", `${g.name}が${title}として宮に入りました(街で出会った人)`);
    for (const o of this.P.present()) if (o !== n && o.bond === "spouse") { o.relations[n.id] = clamp((o.relations[n.id] ?? 0) - 5, -100, 100); o.jealousy = clamp(o.jealousy + 3); }
    return n;
  }

  log(t: string): void {
    this.s.log.push(`${this.c.dateText()} ${t}`);
    if (this.s.log.length > 60) this.s.log.splice(0, this.s.log.length - 60);
  }

  serialize(): TownSave {
    return JSON.parse(JSON.stringify(this.s)) as TownSave;
  }

  restore(save: TownSave | undefined): void {
    this.s = save ? { ...TownSystem.empty(), ...(JSON.parse(JSON.stringify(save)) as TownSave) } : TownSystem.empty();
    // 宮で保存したときは街にいないことにする(読み込んだら宮から始まる)
    this.s.out = false;
  }
}
