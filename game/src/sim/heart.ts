// Version 90(恋愛没入型の計画の第1段階):心(12の感情)と、長く残る記憶。
// 設計は docs/romance-design.md。
//
// ・感情はゲームの側(この部品)が計算する。Claude は言葉を作るだけで、数値は変えない(AI とゲームの論理の分離)。
// ・前からある数値は、そのまま使う(二重に持たない):
//     街の女性    … 恋愛感情 = 好意(aff)・信頼 = trust・正体への疑い = sus
//     宮の女性    … 恋愛感情 = romance・信頼 = trust・親密度 = intimacy・嫉妬 = jealousy・幸福度 = mood・尊敬 = regard
//   それ以外の感情(安心感・寂しさ・不安・不満・怒り など)は、この部品が持つ。
// ・記憶は女性ごとに別々(ほかの女性との会話は知らない)。街から宮に入っても、同じ心と記憶を引き継ぐ(鍵は街の ID のまま)。
// ・表現の決まり:性的な行為の描写はしない。相手は全員大人(18歳以上)。
import type { Temper } from "./palaceText";

/** Version 90:恋愛の詳しい数値を画面に出すか(設定。はじめは出さず、表情・言葉・態度で伝える) */
export const romanceView = { numbers: false };

export type Feel = "love" | "trust" | "intimacy" | "respect" | "security" | "happiness" | "jealousy" | "loneliness" | "anxiety" | "discontent" | "anger" | "suspicion";
export const FEELS: Feel[] = ["love", "trust", "intimacy", "respect", "security", "happiness", "jealousy", "loneliness", "anxiety", "discontent", "anger", "suspicion"];
export const FEEL_LABEL: Record<Feel, string> = {
  love: "恋愛感情", trust: "信頼", intimacy: "親密度", respect: "尊敬", security: "安心感", happiness: "幸福度",
  jealousy: "嫉妬", loneliness: "寂しさ", anxiety: "不安", discontent: "不満", anger: "怒り", suspicion: "正体への疑い",
};
/** はじめの値(前からの数値に無い感情) */
const BASE: Record<Feel, number> = { love: 0, trust: 10, intimacy: 5, respect: 30, security: 40, happiness: 55, jealousy: 0, loneliness: 10, anxiety: 10, discontent: 0, anger: 0, suspicion: 0 };

/** 性格ごとの感じやすさ(変化量の倍率。書いていない感情は 1) */
export const TEMPER_K: Record<Temper, Partial<Record<Feel, number>>> = {
  gentle: { anger: 0.6, discontent: 0.8, security: 1.2 },
  cheerful: { happiness: 1.3, loneliness: 0.8, anger: 0.8, intimacy: 1.2 },
  shy: { anxiety: 1.3, intimacy: 0.8, love: 1.1, anger: 0.7 },
  clever: { respect: 1.4, anger: 1.1, suspicion: 1.4, love: 0.9 },
  proud: { anger: 1.4, discontent: 1.3, respect: 1.2, happiness: 0.9 },
  devoted: { love: 1.2, loneliness: 1.4, jealousy: 1.2, security: 1.1 },
};

export type MemKind = "short" | "long" | "emotion" | "promise" | "relation" | "knowledge";
export const MEM_LABEL: Record<MemKind, string> = { short: "短期記憶", long: "長期記憶", emotion: "感情記憶", promise: "約束記憶", relation: "関係記憶", knowledge: "人物知識" };

export interface Mem {
  id: number;
  day: number;
  kind: MemKind;
  text: string;
  /** 思い出すときの手がかり(語) */
  tags: string[];
  /** 大事さ(1〜5)。3 以上と関係記憶は消えない */
  w: number;
  pin?: boolean;
  /** 季節(0 春・1 夏・2 秋・3 冬)に結びつく記憶 */
  season?: number;
  /** 自分から思い出して話した年 */
  recalled?: number;
  /** 約束:期限と結果 */
  promise?: { due: number; status: "open" | "kept" | "broken"; kind: "meet" | "other" };
}

export interface Mind {
  key: string;
  name: string;
  temper: Temper;
  /** 前からの数値に無い感情 */
  extra: Partial<Record<Feel, number>>;
  mem: Mem[];
  seq: number;
  /** 最後に会った日(-1 はまだ会っていない) */
  lastSeen: number;
  /** はじめての出来事(出会い・手をつなぐ・口づけ など)の日 */
  firsts: Record<string, number>;
  /** 喧嘩のさなか */
  quarrel?: boolean;
  /** 遠征を案じている */
  worried?: boolean;
}

export interface RomanceSave {
  v: 1;
  minds: Record<string, Mind>;
}

/** 心と前からの数値をつなぐ(ある感情を前からの数値で持つときだけ get/set が働く) */
export interface Link {
  get(f: Feel): number | undefined;
  set(f: Feel, v: number): boolean;
  /** 恋人(または妃) */
  close(): boolean;
  /** 相手の正体を知っている */
  knows(): boolean;
}

export type HeartEvent =
  | "kind" | "harsh" | "values" | "gift" | "gift_liked" | "gift_disliked" | "promise_kept" | "promise_broken"
  | "rival_learned" | "campaign_away" | "campaign_return" | "walk" | "slip" | "confess_yes" | "confess_no" | "reveal_warm" | "reveal_cold";

const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v));
const SEASON = ["春", "夏", "秋", "冬"];
/** 季節に結びつく語 */
const SEASON_WORDS: [string, number][] = [
  ["桃", 0], ["梅", 3], ["桜", 0], ["花見", 0], ["春", 0], ["柳", 0], ["菜の花", 0], ["燕", 0],
  ["蓮", 1], ["舟遊び", 1], ["夕涼み", 1], ["夏", 1], ["蛍", 1], ["瓜", 1],
  ["月見", 2], ["月", 2], ["紅葉", 2], ["菊", 2], ["秋", 2], ["栗", 2], ["稲", 2],
  ["雪", 3], ["冬", 3], ["炉", 3], ["火鉢", 3],
];

export const KIND_WORDS = ["綺麗", "きれい", "美しい", "素敵", "ありがとう", "好き", "会いたかった", "楽しい", "可愛い", "かわいい", "すごい", "上手", "優しい", "やさしい", "うれしい", "嬉しい", "似合う", "大切", "愛して", "ごめん", "すまない", "悪かった"];
export const HARSH_WORDS = ["黙れ", "うるさい", "醜い", "馬鹿", "ばか者", "下がれ", "命令", "従え", "卑しい", "胡の女", "つまらない", "邪魔", "消えろ"];
const APOLOGY = ["ごめん", "すまない", "悪かった", "許して", "謝る"];

export class Heart {
  s: RomanceSave = Heart.empty();

  constructor(private readonly day: () => number, private readonly year: () => number, private readonly season: () => number) {}

  static empty(): RomanceSave {
    return { v: 1, minds: {} };
  }

  mind(key: string, name: string, temper: Temper): Mind {
    const m = (this.s.minds[key] ??= { key, name, temper, extra: {}, mem: [], seq: 0, lastSeen: -1, firsts: {} });
    m.name = name;
    return m;
  }

  has(key: string): boolean {
    return !!this.s.minds[key];
  }

  /** 感情の値(前からの数値があれば、そちら) */
  get(m: Mind, link: Link, f: Feel): number {
    const v = link.get(f);
    if (v !== undefined) return v;
    return m.extra[f] ?? BASE[f];
  }

  private put(m: Mind, link: Link, f: Feel, v: number): void {
    v = clamp(v);
    if (!link.set(f, v)) m.extra[f] = Math.round(v * 10) / 10;
  }

  /** 変化を加える(性格の倍率をかける)。実際に動いた量を返す */
  add(m: Mind, link: Link, f: Feel, d: number): number {
    if (!d) return 0;
    const k = TEMPER_K[m.temper]?.[f] ?? 1;
    const before = this.get(m, link, f);
    this.put(m, link, f, before + d * k);
    return this.get(m, link, f) - before;
  }

  all(m: Mind, link: Link): Record<Feel, number> {
    return Object.fromEntries(FEELS.map((f) => [f, Math.round(this.get(m, link, f))])) as Record<Feel, number>;
  }

  /**
   * 出来事による感情の変化。いまの間柄・過去の出来事・性格・状況を組み合わせる。
   * 返すのは、目に見える言葉の説明(数値は出さない)
   */
  feel(m: Mind, link: Link, ev: HeartEvent): string {
    const g = (f: Feel): number => this.get(m, link, f);
    const love = g("love");
    const recentBroken = m.mem.some((x) => x.promise?.status === "broken" && this.day() - x.day < 60);
    const d: Partial<Record<Feel, number>> = {};
    switch (ev) {
      case "kind":
        // 怒っているときは、まず怒りがほどける(恋心はあまり動かない)
        if (g("anger") >= 50) Object.assign(d, { anger: -8, discontent: -3, love: 0.5 });
        else Object.assign(d, { happiness: 3, anger: -4, discontent: -2, love: 1, security: 1 });
        if (recentBroken) d.trust = 0; // 約束を破られたばかりだと、優しい言葉だけでは信じきれない
        break;
      case "harsh":
        Object.assign(d, { anger: 12, happiness: love >= 70 ? -10 : -6, trust: -4, discontent: 6, love: -3, security: -4 });
        break;
      case "values":
        Object.assign(d, { respect: 3, intimacy: 3, love: 1.5, happiness: 2 });
        break;
      case "gift": Object.assign(d, { happiness: 4, love: 1 }); break;
      case "gift_liked": Object.assign(d, { happiness: 8, love: 3, intimacy: 1 }); break;
      case "gift_disliked": Object.assign(d, { discontent: 3, happiness: -2 }); break;
      case "promise_kept": Object.assign(d, { trust: 8, security: 6, happiness: 4 }); break;
      case "promise_broken": Object.assign(d, { trust: -12, discontent: 12, happiness: -8, security: -6, anger: 6 }); break;
      case "rival_learned":
        Object.assign(d, { jealousy: love >= 50 ? 15 : 5, anxiety: 5, discontent: 4, security: -5 });
        break;
      case "campaign_away": Object.assign(d, { anxiety: love >= 40 ? 15 : 5, loneliness: 5 }); break;
      case "campaign_return": Object.assign(d, { anxiety: -30, happiness: 10, love: 2, security: 5 }); break;
      case "walk": Object.assign(d, { intimacy: 3, happiness: 3, security: 2 }); break;
      case "slip": Object.assign(d, { anxiety: 4 }); break;
      case "confess_yes": Object.assign(d, { happiness: 15, security: 10, anxiety: -10, loneliness: -15 }); break;
      case "confess_no": Object.assign(d, { anxiety: 5 }); break;
      case "reveal_warm": Object.assign(d, { respect: 8, anxiety: 6 }); break;
      case "reveal_cold": Object.assign(d, { anger: 15, security: -15, discontent: 10, anxiety: 10 }); break;
    }
    let total = 0;
    for (const [f, v] of Object.entries(d) as [Feel, number][]) total += Math.abs(this.add(m, link, f, v));
    // 喧嘩:親しくても、不満がたまると言い争いになる。不満が下がると仲直り
    const words = this.checkQuarrel(m, link);
    if (total >= 18 && (ev === "harsh" || ev === "promise_broken" || ev === "reveal_cold")) this.remember(m, "emotion", `${ev === "harsh" ? "心ない言葉を言われ、傷ついた" : ev === "promise_broken" ? "約束を破られ、がっかりした" : "身分を隠されていたと知り、裏切られた気がした"}`, { w: 3 });
    if (total >= 14 && (ev === "gift_liked" || ev === "campaign_return" || ev === "confess_yes")) this.remember(m, "emotion", `${ev === "gift_liked" ? "好きな物を贈られ、とてもうれしかった" : ev === "campaign_return" ? "無事に帰ってきてくれて、心からほっとした" : "想いが通じて、胸がいっぱいになった"}`, { w: 3 });
    return words;
  }

  private checkQuarrel(m: Mind, link: Link): string {
    const dis = this.get(m, link, "discontent");
    const anger = this.get(m, link, "anger");
    if (!m.quarrel && (dis >= 70 || anger >= 80) && this.get(m, link, "intimacy") >= 20) {
      m.quarrel = true;
      this.remember(m, "relation", "言い争いになった(喧嘩)", { w: 4, tags: ["喧嘩"] });
      return "言い争いになった";
    }
    if (m.quarrel && dis < 40 && anger < 30) {
      m.quarrel = false;
      this.remember(m, "relation", "喧嘩のあと、仲直りした", { w: 4, tags: ["仲直り", "喧嘩"] });
      return "仲直りした";
    }
    return "";
  }

  /** 毎日:会わない日の寂しさ、怒りや不安のおさまり */
  daily(m: Mind, link: Link): void {
    if (m.lastSeen < 0) return;
    const away = this.day() - m.lastSeen;
    const love = this.get(m, link, "love");
    const close = link.close() || love >= 40;
    if (close && away >= 3) {
      this.add(m, link, "loneliness", 0.6);
      if (away >= 10) this.add(m, link, "happiness", -0.15);
      if (away >= 20) this.add(m, link, "security", -0.1);
      if (away >= 30 && this.get(m, link, "loneliness") >= 60) this.add(m, link, "discontent", 0.2);
    }
    // おさまっていく気持ち(前からの数値は動かさない:嫉妬・幸福度は前からの仕組みが動かす宮の女性もいる)
    this.add(m, link, "anger", -1.5);
    if (!m.worried) this.add(m, link, "anxiety", -0.5);
    if (this.get(m, link, "happiness") >= 60) this.add(m, link, "discontent", -0.3);
    if (link.get("jealousy") === undefined) this.add(m, link, "jealousy", -0.4);
    this.checkQuarrel(m, link);
    // 約束の期限
    for (const x of m.mem) {
      if (x.promise?.status === "open" && this.day() > x.promise.due) {
        x.promise.status = "broken";
        x.text += "(果たされなかった)";
        this.feel(m, link, "promise_broken");
      }
    }
  }

  /** 会った:久しぶりなら再会の喜び。会いに来る約束は果たされる。返すのは、再会の言葉の手がかり */
  meet(m: Mind, link: Link): { days: number; kept: string[] } {
    const days = m.lastSeen < 0 ? -1 : this.day() - m.lastSeen;
    const kept: string[] = [];
    if (days >= 10) {
      this.add(m, link, "happiness", Math.min(20, days / 2));
      this.add(m, link, "loneliness", -40);
      if (days >= 60 && (m.temper === "proud" || m.temper === "devoted")) this.add(m, link, "discontent", 5);
      if (days >= 30) this.remember(m, "emotion", `${days}日ぶりに会えた`, { w: 2, tags: ["再会"] });
    } else if (days >= 0) this.add(m, link, "loneliness", -10);
    for (const x of m.mem) {
      if (x.promise?.status === "open" && x.promise.kind === "meet" && days !== 0) {
        x.promise.status = "kept";
        x.text += "(果たされた)";
        kept.push(x.text);
        this.feel(m, link, "promise_kept");
      }
    }
    if (m.lastSeen < 0) this.first(m, "meet", "はじめて出会った");
    m.lastSeen = this.day();
    return { days, kept };
  }

  /** はじめての出来事(一度だけ。関係記憶として残り、消えない) */
  first(m: Mind, tag: string, text: string): boolean {
    if (m.firsts[tag] !== undefined) return false;
    m.firsts[tag] = this.day();
    this.remember(m, "relation", text, { w: 5, tags: [tag], pin: true });
    return true;
  }

  remember(m: Mind, kind: MemKind, text: string, o: { tags?: string[]; w?: number; pin?: boolean; season?: number; promise?: Mem["promise"] } = {}): Mem {
    const x: Mem = { id: ++m.seq, day: this.day(), kind, text: text.slice(0, 120), tags: o.tags ?? tagsOf(text), w: o.w ?? (kind === "short" ? 1 : 2), pin: o.pin || kind === "relation" || (o.w ?? 0) >= 3 || undefined, season: o.season, promise: o.promise };
    m.mem.push(x);
    this.prune(m);
    return x;
  }

  /** 上限:短期記憶は12、ほかは合わせて120。消えない記憶(大事なもの・関係記憶)は残し、軽い古いものから消す */
  private prune(m: Mind): void {
    const short = m.mem.filter((x) => x.kind === "short");
    if (short.length > 12) {
      const drop = new Set(short.slice(0, short.length - 12).map((x) => x.id));
      m.mem = m.mem.filter((x) => !drop.has(x.id));
    }
    const rest = m.mem.filter((x) => x.kind !== "short");
    if (rest.length > 120) {
      const cand = rest.filter((x) => !x.pin && x.promise?.status !== "open").sort((a, b) => a.w - b.w || a.day - b.day);
      const drop = new Set(cand.slice(0, rest.length - 120).map((x) => x.id));
      m.mem = m.mem.filter((x) => !drop.has(x.id));
    }
  }

  /**
   * 相手(皇帝・楊玄)の言葉から、覚えておくこと(好きなもの・苦手なもの・約束・謝罪)を拾う。
   * 返すのは、拾ったことの説明
   */
  listen(m: Mind, link: Link, said: string, you: string): string[] {
    const got: string[] = [];
    for (const r of said.matchAll(/([^\s、。!?!?「」]{1,10}?)(?:が|は|も)(?:大|一番|いちばん)?好き/g)) {
      const what = r[1].replace(/^(俺|私|わたし|僕|朕|わし)(は|も)?/, "");
      if (!what || /あなた|君|きみ|お前|おまえ|そなた/.test(what)) continue;
      const season = SEASON_WORDS.find(([w]) => what.includes(w))?.[1];
      if (m.mem.some((x) => x.kind === "knowledge" && x.tags.includes(what))) continue;
      this.remember(m, "knowledge", `${you}は「${what}」が好きだと言っていた`, { tags: [what, ...tagsOf(what)], w: 3, season });
      got.push(`${what}が好き`);
    }
    for (const r of said.matchAll(/([^\s、。!?!?「」]{1,10}?)(?:が|は)(?:嫌い|苦手)/g)) {
      const what = r[1].replace(/^(俺|私|わたし|僕|朕|わし)(は|も)?/, "");
      if (!what) continue;
      this.remember(m, "knowledge", `${you}は「${what}」が苦手だと言っていた`, { tags: [what], w: 2 });
      got.push(`${what}が苦手`);
    }
    const promiseMeet = /(また|必ず|きっと|明日|次)[^。!?!?]{0,8}(会いに|来る|来よう|行く|戻る|帰る)/.exec(said) || /約束(する|しよう|だ)/.test(said);
    if (promiseMeet && !m.mem.some((x) => x.promise?.status === "open")) {
      this.remember(m, "promise", `${you}が「${said.slice(0, 40)}」と約束した`, { w: 4, promise: { due: this.day() + 30, status: "open", kind: "meet" }, tags: ["約束"] });
      got.push("約束");
    }
    if (APOLOGY.some((w) => said.includes(w)) && (m.quarrel || this.get(m, link, "anger") >= 30)) {
      this.add(m, link, "anger", -10);
      this.add(m, link, "discontent", -10);
      got.push("謝罪");
    }
    return got;
  }

  /** 会話の一言(短期記憶) */
  turn(m: Mind, who: string, text: string): void {
    this.remember(m, "short", `${who}「${text.slice(0, 60)}」`, { w: 1, tags: tagsOf(text) });
  }

  /** いまの会話に関わる記憶を選ぶ(全部は送らない)。関係の大事な記憶・言葉の手がかり・季節・約束 */
  recall(m: Mind, said: string, max = 6): Mem[] {
    const sg = new Set(tagsOf(said));
    const now = this.day();
    const season = this.season();
    const score = (x: Mem): number => {
      let s = x.w;
      for (const t of x.tags) if (sg.has(t) || said.includes(t)) s += 4;
      if (x.season === season) s += 2;
      if (x.promise?.status === "open") s += 5;
      if (x.kind === "relation") s += 1;
      s -= Math.min(3, (now - x.day) / 120);
      return s;
    };
    return m.mem.filter((x) => x.kind !== "short").map((x) => [x, score(x)] as const).sort((a, b) => b[1] - a[1]).slice(0, max).map(([x]) => x);
  }

  /** 季節がめぐって、自分から思い出すこと(去年の今ごろの話。一年に一度) */
  spontaneous(m: Mind): Mem | null {
    const season = this.season();
    const year = this.year();
    const x = m.mem.find((k) => k.kind === "knowledge" && k.season === season && this.day() - k.day >= 200 && k.recalled !== year);
    if (!x) return null;
    x.recalled = year;
    return x;
  }

  /** 記憶の言い方(「去年の春」「20日前」など) */
  when(x: Mem): string {
    const d = this.day() - x.day;
    if (d <= 0) return "今日";
    if (d < 60) return `${d}日前`;
    if (d < 360) return `${Math.round(d / 30)}か月前`;
    return `${Math.floor(d / 360)}年前の${SEASON[seasonOfDayDiff(x, this.season(), d)]}`;
  }

  /** 数値を見せないときの、表情や態度の言葉 */
  looks(m: Mind, link: Link): { text: string; expr: "normal" | "smile" | "joy" | "sad" | "angry" | "puzzled" | "surprised" | "shy" } {
    const g = (f: Feel): number => this.get(m, link, f);
    if (m.quarrel || g("anger") >= 60) return { text: "目を合わせてくれない。怒っているようだ", expr: "angry" };
    if (g("discontent") >= 60) return { text: "どこか不満そうに、口をとがらせている", expr: "puzzled" };
    if (m.worried || g("anxiety") >= 60) return { text: "落ち着かない様子で、こちらを案じている", expr: "sad" };
    if (g("loneliness") >= 60) return { text: "寂しげな目で、こちらを見つめている", expr: "sad" };
    if (g("jealousy") >= 60) return { text: "ほかの誰かのことが気にかかっている様子だ", expr: "puzzled" };
    if (g("suspicion") >= 60 && !link.knows()) return { text: "何かを探るように、じっとこちらを見ている", expr: "puzzled" };
    if (g("love") >= 70 && g("happiness") >= 55) return { text: "頬を染めて、うれしそうに寄ってくる", expr: "shy" };
    if (g("happiness") >= 70) return { text: "明るく笑っている", expr: "joy" };
    if (g("intimacy") >= 30 || g("love") >= 30) return { text: "穏やかにほほえんでいる", expr: "smile" };
    return { text: "少し距離を置いて、礼儀正しくしている", expr: "normal" };
  }

  /** Claude に渡す、気持ちの言葉(数値は渡さない) */
  feelWords(m: Mind, link: Link): string {
    const v = this.all(m, link);
    const lv = (n: number): string => (n >= 80 ? "とても強い" : n >= 55 ? "強い" : n >= 30 ? "少しある" : "ほとんど無い");
    const parts = (["love", "trust", "intimacy", "respect", "security", "happiness"] as Feel[]).map((f) => `${FEEL_LABEL[f]}は${lv(v[f])}`);
    for (const f of ["jealousy", "loneliness", "anxiety", "discontent", "anger"] as Feel[]) if (v[f] >= 30) parts.push(`${FEEL_LABEL[f]}が${lv(v[f])}`);
    if (!link.knows() && v.suspicion >= 30) parts.push(`相手の素性を${v.suspicion >= 60 ? "強く" : "少し"}怪しんでいる`);
    if (m.quarrel) parts.push("いま喧嘩のさなかで、まだ許していない");
    return parts.join("、");
  }

  serialize(): RomanceSave {
    return JSON.parse(JSON.stringify(this.s)) as RomanceSave;
  }

  restore(save: RomanceSave | undefined): void {
    this.s = save && save.minds ? (JSON.parse(JSON.stringify(save)) as RomanceSave) : Heart.empty();
  }
}

function seasonOfDayDiff(x: Mem, now: number, d: number): number {
  if (x.season !== undefined) return x.season;
  return (((now - Math.round((d % 360) / 90)) % 4) + 4) % 4;
}

/** 手がかりの語:2文字ずつの組(記憶を選ぶときに使う) */
export function tagsOf(s: string): string[] {
  const t = s.replace(/[\s「」『』、。!?!?…・(())]/g, "");
  const g = new Set<string>();
  for (let i = 0; i < t.length - 1 && g.size < 24; i++) g.add(t.slice(i, i + 2));
  return [...g];
}

/** 言葉が、優しいか・乱暴か・相手の好みに触れたか */
export function toneOf(said: string, likesWords: string[]): HeartEvent[] {
  const ev: HeartEvent[] = [];
  if (HARSH_WORDS.some((w) => said.includes(w))) ev.push("harsh");
  else if (KIND_WORDS.some((w) => said.includes(w))) ev.push("kind");
  if (likesWords.some((w) => w && said.includes(w))) ev.push("values");
  return ev;
}
