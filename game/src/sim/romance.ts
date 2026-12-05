// Version 90:心と記憶(heart.ts)を、街の女性・宮の女性の前からの数値とつなぐ。
// ・鍵:街の女性は街の ID(T1〜T8)。宮に入っても同じ鍵(同じ人の、同じ心と記憶)。宮の女性はその人物の ID。
// ・情報の制限:正体を知らない街の女性は、宮の出来事(ほかの妃のこと)を知らない。
import type { Campaign } from "./Campaign";
import { FEELS, Heart, toneOf, type Feel, type HeartEvent, type Link, type Mem, type Mind, type RomanceSave } from "./heart";
import type { PalaceNpc, PalaceSystem } from "./palace";
import { ART_LABEL, GIFT_LABEL } from "./palaceText";
import { townGirl, type TownId } from "./town";
import { localReply, type Intent, type LocalExpr } from "./converse";

const NPC_FIELD: Partial<Record<Feel, keyof PalaceNpc>> = { love: "romance", trust: "trust", intimacy: "intimacy", jealousy: "jealousy", happiness: "mood", respect: "regard" };

export interface TalkResult {
  /** 感情を動かした出来事 */
  events: HeartEvent[];
  /** 覚えたこと */
  got: string[];
  /** 再会(久しぶりの日数) */
  reunion: number;
  /** 果たされた約束 */
  kept: string[];
  /** 喧嘩・仲直り */
  quarrel: string;
  /** 自分から思い出したこと(季節がめぐって) */
  recall?: string;
}

export class Romance {
  readonly heart: Heart;

  constructor(private readonly P: PalaceSystem, private readonly c: Campaign) {
    const SEASONS = ["春", "夏", "秋", "冬"];
    this.heart = new Heart(() => Math.floor(c.day), () => c.calendar().year, () => Math.max(0, SEASONS.indexOf(c.calendar().season)));
  }

  /** 宮の人物の鍵(街から来た人は街の ID) */
  keyOf(n: PalaceNpc): string {
    return n.town ?? n.id;
  }

  private npcOfKey(key: string): PalaceNpc | undefined {
    return this.P.npcs.find((n) => this.keyOf(n) === key);
  }

  link(key: string): Link | null {
    const n = this.npcOfKey(key);
    if (n && (!/^T\d$/.test(key) || this.P.town.st(key as TownId).status === "palace")) {
      return {
        get: (f) => (f === "suspicion" ? 0 : NPC_FIELD[f] ? (n[NPC_FIELD[f]!] as number) : undefined),
        set: (f, v) => {
          if (f === "suspicion") return true;
          const k = NPC_FIELD[f];
          if (!k) return false;
          (n as unknown as Record<string, number>)[k] = v;
          return true;
        },
        close: () => n.bond !== "none",
        knows: () => true,
      };
    }
    if (/^T\d$/.test(key)) {
      const st = this.P.town.st(key as TownId);
      const map: Partial<Record<Feel, "aff" | "trust" | "sus">> = { love: "aff", trust: "trust", suspicion: "sus" };
      return {
        get: (f) => (map[f] ? st[map[f]!] : undefined),
        set: (f, v) => {
          if (!map[f]) return false;
          st[map[f]!] = v;
          if (f === "suspicion" && v >= 100) st.known = true;
          return true;
        },
        close: () => st.lover,
        knows: () => st.known,
      };
    }
    return null;
  }

  /**
   * 前からの仕組みが動かす数値(好意・信頼・恋心・機嫌 など)は、前からの仕組みに任せる。
   * 前からある行い(話す・歩く・贈り物・告白・約束)では、この部品は「新しい感情」だけを動かし、前からの数値は元に戻す
   */
  private keepOld<T>(l: Link, run: () => T): T {
    const old = FEELS.map((f) => [f, l.get(f)] as const).filter(([, v]) => v !== undefined);
    const r = run();
    for (const [f, v] of old) l.set(f, v!);
    return r;
  }

  mind(key: string): Mind | null {
    const g = /^T\d$/.test(key) ? townGirl(key) : undefined;
    const n = g ? undefined : this.npcOfKey(key);
    if (!g && !n) return null;
    return this.heart.mind(key, g?.name ?? n!.name, g?.temper ?? n!.temper);
  }

  /** 好み(話題が触れると、尊敬・親密度が上がる) */
  private likesWords(key: string): string[] {
    const g = /^T\d$/.test(key) ? townGirl(key) : undefined;
    const n = g ? undefined : this.npcOfKey(key);
    const likes = g?.likes ?? n?.likes ?? [];
    const art = g?.art ?? n?.art;
    const words = likes.map((x) => GIFT_LABEL[x]).concat(art ? [ART_LABEL[art]] : []);
    if (n?.artText) words.push(...n.artText.split(/[とや・、]/));
    // 「玻璃(ガラス)の器」→「玻璃」「ガラス」も手がかりに
    return words.flatMap((w) => [w, ...w.split(/[()()の]/)]).filter((w) => w.length >= 2);
  }

  /** 相手の呼び名(正体を知らない街の女性には、楊玄) */
  you(key: string): string {
    const l = this.link(key);
    return l && !l.knows() ? this.P.town.s.alias : (this.P.ruler()?.name ?? "皇帝");
  }

  /**
   * 文字の会話の一言:言葉の調子(優しい・乱暴・相手の好み)で感情を動かし、覚えることを拾い、短期記憶に残す。
   * 前からの数値の変化(好意+4 など)は、前からの仕組み(talk)がする。ここは、それ以外の感情と記憶
   */
  talk(key: string, said: string): TalkResult | null {
    const m = this.mind(key);
    const l = this.link(key);
    if (!m || !l) return null;
    // 再会と、会いに来る約束(新しい仕組み)は、前からの数値も動かす
    const meet = this.heart.meet(m, l);
    const you = this.you(key);
    const events = toneOf(said, this.likesWords(key));
    const before = m.quarrel;
    const got = this.keepOld(l, () => {
      for (const e of events) this.heart.feel(m, l, e);
      return this.heart.listen(m, l, said, you);
    });
    this.heart.turn(m, you, said);
    const sp = this.heart.spontaneous(m);
    const quarrel = !!before !== !!m.quarrel ? (m.quarrel ? "言い争いになった" : "仲直りした") : "";
    return { events, got, reunion: meet.days, kept: meet.kept, quarrel, recall: sp ? `${this.heart.when(sp)}、${sp.text.replace(/言っていた$/, "おっしゃっていた")}` : undefined };
  }

  /**
   * Claude が「覚えておきたい」と返したこと(確かめ済みの短い文)。人物知識として残す。
   * 感情や関係は、これでは変わらない(AI とゲームの論理の分離)
   */
  aiNote(key: string, text: string): void {
    const m = this.mind(key);
    if (!m || !text) return;
    if (m.mem.some((x) => x.kind === "knowledge" && x.text === text)) return;
    this.heart.remember(m, "knowledge", text, { w: 2 });
  }

  /**
   * Version 91:手元の返事(Claude を使わないとき、と Claude に渡す気持ちの向き)。
   * 話しかけた言葉の中身・性格・間柄・気持ち・覚えていること・最近の自分の言葉(くり返さない)から作る
   */
  local(key: string, said: string, o: { sire: string; stage: number; topic?: string }): { text: string; expr: LocalExpr; intent: Intent } | null {
    const m = this.mind(key);
    const l = this.link(key);
    if (!m || !l) return null;
    const g = /^T\d$/.test(key) ? townGirl(key) : undefined;
    const n = g ? undefined : this.npcOfKey(key);
    const v = this.heart.all(m, l);
    const likes = (g?.likes ?? n?.likes ?? []).map((x) => GIFT_LABEL[x].replace(/\(.*\)/, ""));
    const art = n?.artText ?? ART_LABEL[(g?.art ?? n?.art)!] ?? "";
    const knows = m.mem.filter((x) => x.kind === "knowledge").map((x) => /「(.+?)」が好き/.exec(x.text)?.[1]).filter((x): x is string => !!x).reverse();
    const recentHer = m.mem.filter((x) => x.kind === "short" && x.text.startsWith(`${m.name}「`)).slice(-6).map((x) => x.text);
    const SEASONS = ["春", "夏", "秋", "冬"];
    return localReply({
      name: m.name, temper: m.temper, stage: o.stage, sire: o.sire, said, likes, art, job: g?.job ?? n?.title ?? "", origin: g?.origin ?? n?.origin ?? "",
      slot: this.P.slot, season: Math.max(0, SEASONS.indexOf(this.c.calendar().season)), feel: v, quarrel: m.quarrel, knows, recentHer, topic: o.topic,
      turn: m.mem.filter((x) => x.kind === "short").length + m.seq,
    });
  }

  /** 相手の返事も短期記憶に残す */
  herTurn(key: string, text: string): void {
    const m = this.mind(key);
    if (m) this.heart.turn(m, m.name, text);
  }

  /** 行いによる出来事(一緒に歩く・贈り物・告白 など) */
  event(key: string, ev: HeartEvent, memo?: { kind: "relation" | "long" | "emotion"; text: string; first?: string }): void {
    const m = this.mind(key);
    const l = this.link(key);
    if (!m || !l) return;
    if (ev === "walk" || ev === "gift" || ev === "gift_liked") this.heart.meet(m, l);
    this.keepOld(l, () => this.heart.feel(m, l, ev));
    if (memo) {
      if (memo.first) this.heart.first(m, memo.first, memo.text);
      else this.heart.remember(m, memo.kind, memo.text, { w: memo.kind === "relation" ? 5 : 3 });
    }
  }

  /**
   * ほかの女性との仲を知る(恋人・妃の誕生など)。知るのは、正体を知っていて、近しい人だけ。
   * 正体を知らない街の女性には伝わらない(情報の制限)
   */
  rivalNews(exceptKey: string, who: string): void {
    for (const key of Object.keys(this.heart.s.minds)) {
      if (key === exceptKey) continue;
      const m = this.mind(key);
      const l = this.link(key);
      if (!m || !l || !l.knows() || !l.close()) continue;
      this.heart.feel(m, l, "rival_learned");
      this.heart.remember(m, "emotion", `${who}のことを知って、胸がざわついた`, { w: 2, tags: ["嫉妬", ...who.split("")] });
    }
  }

  /** 毎日(政務の画面にいるときも動く):会わない日の気持ち、遠征の心配と帰還 */
  daily(): void {
    const minds = Object.keys(this.heart.s.minds);
    if (!minds.length) return;
    const r = this.P.ruler();
    const away = !!r && this.c.armies.some((a) => a.army.commanderId === r.id);
    for (const key of minds) {
      const m = this.mind(key);
      const l = this.link(key);
      if (!m || !l) continue;
      // 遠征:正体を知っていて、近しい人だけが案じる(知らない街の女性は、旅に出たと思う)
      if (l.knows() && (l.close() || this.heart.get(m, l, "love") >= 40)) {
        if (away && !m.worried) {
          m.worried = true;
          this.heart.feel(m, l, "campaign_away");
          this.heart.remember(m, "emotion", `${this.you(key)}が戦に出た。無事を祈っている`, { w: 3, tags: ["遠征", "戦"] });
        } else if (!away && m.worried) {
          m.worried = false;
          this.heart.feel(m, l, "campaign_return");
          this.heart.remember(m, "emotion", `${this.you(key)}が戦から無事に帰ってきた`, { w: 3, tags: ["遠征", "帰還"] });
        }
      }
      this.heart.daily(m, l);
    }
  }

  /** Claude に渡す文脈:気持ちの言葉・関わる記憶・約束・自分から思い出すこと(全部の会話は送らない) */
  context(key: string, said: string): { feel: string; memories: string[]; recent: string[]; looks: ReturnType<Heart["looks"]> } | null {
    const m = this.mind(key);
    const l = this.link(key);
    if (!m || !l) return null;
    const mems = this.heart.recall(m, said);
    const ruler = this.P.ruler()?.name;
    const guard = (t: string): string => (l.knows() || !ruler ? t : t.split(ruler).join(this.P.town.s.alias));
    return {
      feel: this.heart.feelWords(m, l),
      memories: mems.map((x: Mem) => guard(`${this.heart.when(x)}:${x.text}`)),
      recent: m.mem.filter((x) => x.kind === "short").slice(-6).map((x) => guard(x.text)),
      looks: this.heart.looks(m, l),
    };
  }

  looks(key: string): ReturnType<Heart["looks"]> | null {
    const m = this.mind(key);
    const l = this.link(key);
    return m && l ? this.heart.looks(m, l) : null;
  }

  values(key: string): Record<Feel, number> | null {
    const m = this.mind(key);
    const l = this.link(key);
    return m && l ? this.heart.all(m, l) : null;
  }

  serialize(): RomanceSave {
    return this.heart.serialize();
  }

  restore(s: RomanceSave | undefined): void {
    this.heart.restore(s);
  }
}
