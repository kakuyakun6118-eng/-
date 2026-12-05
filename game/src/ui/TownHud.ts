// Version 88:お忍びで街へ(画面)。宮殿の画面の上に、街の画面を重ねて出す。
// 場所を選ぶと、その場所にいる女性と、街の出来事が出る。話は文字で打ちこむ(選択肢は隠して残し、近い答えの結果を使う)。
import type { PalaceNpc } from "../sim/palace";
import { SPOT_LABEL, SPOT_TEXT, SPOTS, STAGE_TOWN, TOWN_EVENTS, TOWN_GIRLS, townGirl, type Spot, type TownEvent, type TownGirl, type TownId, type TScene } from "../sim/town";
import { ART_LABEL, GIFT_LABEL, HOPE_LABEL, TEMPER_LABEL, type Expr } from "../sim/palaceText";
import { bgUrl, placeholderPortrait, portraitUrl, TIME_KEYS } from "../palace2d/assets";
import type { Area } from "../sim/palace";
import type { PalaceHudDeps } from "./PalaceHud";
import { chatifyChoices, chatReply, sayBox, sayInto, softEffect, styleOf, type Persona, type Turn } from "./chat";
import { routineEffect } from "./chatEffect";
import { FEELS, FEEL_LABEL, romanceView } from "../sim/heart";

const SPOT_BG: Record<Spot, string> = {
  market: "linear-gradient(180deg,#d8b070 0%,#a8703a 55%,#5a3a1e 100%)",
  teahouse: "linear-gradient(180deg,#9ab08a 0%,#5a6a42 55%,#2e3420 100%)",
  books: "linear-gradient(180deg,#c8b890 0%,#7a6440 55%,#3a2e1c 100%)",
  herbs: "linear-gradient(180deg,#b8c898 0%,#6a7a4a 55%,#323a22 100%)",
  temple: "linear-gradient(180deg,#e0c8a0 0%,#a06a3a 55%,#4a2a18 100%)",
  ferry: "linear-gradient(180deg,#a8c8d8 0%,#4a7a8a 55%,#1e3440 100%)",
  tavern: "linear-gradient(180deg,#c86a5a 0%,#7a2a2a 55%,#2e1010 100%)",
  caravan: "linear-gradient(180deg,#e8c890 0%,#b07a3a 55%,#4a2e14 100%)",
};

export class TownHud {
  private readonly box: HTMLElement;
  private selected: TownId | null = null;
  private readonly chats = new Map<TownId, Turn[]>();

  constructor(root: HTMLElement, private readonly d: PalaceHudDeps, private readonly onChange: () => void) {
    this.box = document.createElement("section");
    this.box.className = "tw";
    this.box.hidden = true;
    root.append(this.box);
  }

  private get T() {
    return this.d.palace.town;
  }

  private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  /** 出かける(出かけられないときは理由を返す) */
  open(): string | null {
    const why = this.T.go();
    if (why) return why;
    this.selected = null;
    this.box.hidden = false;
    this.render();
    return null;
  }

  /** 宮へ戻る(街で過ごした分、刻が一つ進む) */
  close(): void {
    this.T.back();
    this.box.hidden = true;
    this.selected = null;
    this.d.advance(1);
    this.onChange();
  }

  private face(g: TownGirl, e: Expr): string {
    const cast = portraitUrl(g.id, e);
    if (cast) return cast.url;
    const fake = { name: this.T.st(g.id).met ? g.name : g.job, portrait: g.id, looks: { robe: g.robe, trim: g.trim, hair: 0, height: 1.6 } } as unknown as PalaceNpc;
    return placeholderPortrait(fake, e);
  }

  persona(g: TownGirl): Persona {
    const P = this.d.palace;
    const st = this.T.st(g.id);
    const alias = this.T.s.alias;
    const about = `${g.bio}性格は${TEMPER_LABEL[g.temper]}。出身は${g.origin}${g.west ? "(西域から来た。漢語は話せる)" : ""}。好きなものは${ART_LABEL[g.art]}、${g.likes.map((x) => GIFT_LABEL[x]).join("・")}。望みは「${HOPE_LABEL[g.hope].replace("陛下", "好きな人")}」。いまは${this.T.cityName()}の街の${SPOT_LABEL[this.T.s.spot]}にいる。`;
    const lvl = (v: number): string => (v >= 80 ? "とても強い" : v >= 55 ? "強い" : v >= 30 ? "ふつう" : v >= 10 ? "弱い" : "ほとんど無い");
    const bond = st.known
      ? `相手が、身分を隠して街に来ていた皇帝(本名は${P.ruler()?.name ?? "皇帝"})だと知っている。間柄は「${STAGE_TOWN[this.T.stage(g.id)]}」。好意${lvl(st.aff)}、信頼${lvl(st.trust)}。`
      : `相手を「${alias}」という、北から来た旅の若旦那(商人)だと思っている。皇帝だとは知らない(少し${st.sus >= 50 ? "怪しんでいる" : "不思議な人だと思っている"})。間柄は「${STAGE_TOWN[this.T.stage(g.id)]}」。好意${lvl(st.aff)}、信頼${lvl(st.trust)}。`;
    const sire = st.known ? P.harem.word("陛下") : `${alias}さま`;
    return { name: g.name, age: P.year() - g.born, title: g.job, about, bond, sire, ruler: st.known ? (P.ruler()?.name ?? "皇帝") : alias, style: styleOf(g.temper, this.T.stage(g.id), sire) };
  }

  render(): void {
    const T = this.T;
    const P = this.d.palace;
    const spot = T.s.spot;
    this.box.replaceChildren();
    // Version 90:街の背景の絵(townMarket_day など)が届いていれば、それを使う。無ければ前からの色
    const bg = bgUrl(`town${spot[0].toUpperCase()}${spot.slice(1)}` as Area, TIME_KEYS[P.slot]);
    this.box.style.background = bg ? `linear-gradient(rgba(0,0,0,.25), rgba(0,0,0,.45)), url("${bg.url}") center / cover` : SPOT_BG[spot];
    const head = this.el("div", "tw-head");
    head.append(this.el("b", "tw-city", `${T.cityName()}の街`), this.el("span", "tw-spot", `${SPOT_LABEL[spot]}・${["朝", "昼", "夕", "夜"][P.slot]}`), this.el("span", "tw-alias", `お忍び:旅の若旦那「${T.s.alias}」`));
    const back = this.el("button", "tw-back", "宮へ戻る");
    back.type = "button";
    back.addEventListener("click", () => this.close());
    head.append(back);
    this.box.append(head);
    const nav = this.el("nav", "tw-nav");
    for (const s of SPOTS) {
      const b = this.el("button", s === spot ? "here" : "", SPOT_LABEL[s]);
      b.type = "button";
      b.dataset.spot = s;
      b.addEventListener("click", () => this.moveTo(s));
      nav.append(b);
    }
    this.box.append(nav);
    this.box.append(this.el("p", "tw-text", SPOT_TEXT[spot]));
    const people = this.el("div", "tw-people");
    const here = T.here();
    if (!here.length) people.append(this.el("p", "tw-empty", "いまは、知った顔は見えない。ほかの場所や、ほかの刻に来てみよう。"));
    for (const g of here) {
      const st = T.st(g.id);
      const card = this.el("button", `tw-card${this.selected === g.id ? " on" : ""}`);
      card.type = "button";
      card.dataset.girl = g.id;
      const img = this.el("img");
      img.alt = "";
      img.src = this.face(g, "normal");
      card.append(img, this.el("b", "", st.met ? g.name : `見知らぬ娘`), this.el("small", "", `${g.job}${g.west ? "・西域" : ""}`));
      if (st.met) {
        const meter = (label: string, v: number, cls: string): HTMLElement => {
          const m = this.el("span", `tw-meter ${cls}`);
          const bar = this.el("i");
          bar.style.width = `${Math.round(v)}%`;
          m.append(this.el("em", "", label), bar);
          return m;
        };
        card.append(this.el("small", "tw-stage", STAGE_TOWN[T.stage(g.id)] + (st.known ? "・正体を知る" : "")), meter("好意", st.aff, "aff"), ...(st.known ? [] : [meter("疑い", st.sus, "sus")]));
      }
      card.addEventListener("click", () => this.openGirl(g.id));
      people.append(card);
    }
    this.box.append(people);
    const panel = this.el("section", "tw-panel");
    panel.hidden = true;
    this.box.append(panel);
    if (this.selected && here.some((g) => g.id === this.selected)) this.openGirl(this.selected);
    else this.selected = null;
  }

  private panel(): HTMLElement {
    return this.box.querySelector(".tw-panel") as HTMLElement;
  }

  moveTo(s: Spot): void {
    const ev = this.T.moveTo(s);
    this.selected = null;
    this.render();
    if (ev) this.showEvent(ev);
  }

  /** 街の出来事 */
  showEvent(ev: TownEvent): void {
    const g = ev.needGirl ? this.T.eventGirl() : undefined;
    const panel = this.panel();
    panel.hidden = false;
    const wrap = this.el("div", "ph-scene tw-event");
    wrap.dataset.ev = ev.id;
    wrap.append(this.el("h4", "", `街の出来事:${ev.title}`));
    if (g) {
      const img = this.el("img", "ph-face ph-scene-face");
      img.alt = "";
      img.src = this.face(g, "normal");
      wrap.append(img);
    }
    for (const l of ev.lines) wrap.append(this.el("p", "", l.replace(/\{girl\}/g, g?.name ?? "娘")));
    const out = this.el("div", "ph-talk");
    const acts = this.el("div", "ph-actions");
    for (const ch of ev.choices) {
      const b = this.el("button", "ph-choice", ch.label.replace(/\{girl\}/g, g?.name ?? "娘"));
      b.type = "button";
      b.dataset.choice = ch.id;
      b.addEventListener("click", () => {
        const r = this.T.answerEvent(ev, ch.id, g?.id);
        acts.replaceChildren();
        if (typeof r === "string") out.replaceChildren(this.el("p", "ph-effect", r));
        else out.replaceChildren(this.el("p", "", r.line.startsWith("「") ? r.line : `「${r.line}」`), this.el("p", "ph-effect", r.effect));
        const ok = this.el("button", "ph-go", "閉じる");
        ok.type = "button";
        ok.dataset.a = "twclose";
        ok.addEventListener("click", () => {
          this.render();
        });
        acts.append(ok);
        this.onChange();
      });
      acts.append(b);
    }
    wrap.append(out, acts);
    panel.replaceChildren(wrap);
    const persona: Persona = g ? this.persona(g) : { name: "街の人", age: 30, title: "街の人", about: `${this.T.cityName()}の街の人々。`, bond: `相手を旅の若旦那「${this.T.s.alias}」だと思っている`, sire: `${this.T.s.alias}さま`, ruler: this.T.s.alias };
    chatifyChoices({ wrap, acts, persona, scene: `${ev.title}:${ev.lines.join(" ")}`, replyLine: () => out.querySelector("p:not(.ph-effect)") });
  }

  /** 女性を選ぶ:場面(出会い・話)があれば場面、なければ会話の欄 */
  openGirl(id: TownId): void {
    const g = townGirl(id);
    if (!g) return;
    this.selected = id;
    for (const c of this.box.querySelectorAll<HTMLElement>(".tw-card")) c.classList.toggle("on", c.dataset.girl === id);
    const sc = this.T.scene(id);
    if (sc) return this.showScene(g, sc.kind, sc.sc);
    this.showChat(g);
  }

  private showScene(g: TownGirl, kind: "meet" | "ep", sc: TScene): void {
    const panel = this.panel();
    panel.hidden = false;
    const wrap = this.el("div", "ph-scene tw-scene");
    wrap.dataset.kind = kind;
    wrap.dataset.girl = g.id;
    wrap.append(this.el("h4", "", `${kind === "meet" ? "出会い" : "物語"}:${sc.title}`));
    const face = this.el("img", "ph-face ph-scene-face");
    face.alt = "";
    const e0 = (sc.lines.filter((l) => l.e).pop()?.e ?? "normal") as Expr;
    face.src = this.face(g, e0);
    wrap.append(face);
    for (const l of sc.lines) wrap.append(this.el("p", "", l.t));
    const out = this.el("div", "ph-talk");
    const acts = this.el("div", "ph-actions");
    for (const ch of sc.choices) {
      const b = this.el("button", "ph-choice", ch.label);
      b.type = "button";
      b.dataset.choice = ch.id;
      b.addEventListener("click", () => {
        const r = this.T.answer(g.id, kind, ch.id);
        acts.replaceChildren();
        if (typeof r === "string") out.replaceChildren(this.el("p", "ph-effect", r));
        else {
          out.replaceChildren(...r.line.split("\n").map((t) => this.el("p", "", t)), this.el("p", "ph-effect", r.effect));
          face.src = this.face(g, r.e);
        }
        const ok = this.el("button", "ph-go", "続ける");
        ok.type = "button";
        ok.dataset.a = "twnext";
        ok.addEventListener("click", () => this.render());
        acts.append(ok);
        this.onChange();
      });
      acts.append(b);
    }
    wrap.append(out, acts);
    panel.replaceChildren(wrap);
    chatifyChoices({ wrap, acts, persona: this.persona(g), scene: `${sc.title}:${sc.lines.map((l) => l.t).join(" ")}`, replyLine: () => out.querySelector("p:not(.ph-effect)") });
  }

  private showChat(g: TownGirl): void {
    const T = this.T;
    const st = T.st(g.id);
    const panel = this.panel();
    panel.hidden = false;
    const wrap = this.el("div", "tw-chat");
    wrap.dataset.girl = g.id;
    const head = this.el("div", "ph-head");
    const img = this.el("img", "ph-face");
    img.alt = "";
    // Version 90:顔と態度は、心(12の感情)から。数値は、設定で「数値も見る」のときだけ
    const R = this.d.palace.romance;
    const looks = R.mind(g.id) && st.met ? R.looks(g.id) : null;
    img.src = this.face(g, looks?.expr ?? "smile");
    const nums = romanceView.numbers;
    head.append(img, this.el("div", "ph-name", g.name), this.el("span", "ph-title", `${g.job}・${g.origin}${g.west ? "(西域)" : ""}`), this.el("span", "ph-doing", nums ? `${STAGE_TOWN[T.stage(g.id)]}・好意${Math.round(st.aff)}・信頼${Math.round(st.trust)}${st.known ? "・正体を知っている" : `・疑い${Math.round(st.sus)}`}${st.secret ? "・悟られずに結ばれた" : ""}` : `${STAGE_TOWN[T.stage(g.id)]}${st.known ? "・正体を知っている" : ""}${st.secret ? "・悟られずに結ばれた" : ""}`));
    if (looks) head.append(this.el("span", "ph-looks", looks.text));
    const vals = nums ? R.values(g.id) : null;
    if (vals) head.append(this.el("span", "ph-feels", FEELS.map((f) => `${FEEL_LABEL[f]}${vals[f]}`).join("・")));
    const close = this.el("button", "ph-close", "×");
    close.type = "button";
    close.addEventListener("click", () => {
      panel.hidden = true;
      this.selected = null;
      for (const c of this.box.querySelectorAll<HTMLElement>(".tw-card")) c.classList.remove("on");
    });
    head.append(close);
    wrap.append(head);
    const log = this.el("div", "ph-chatlog");
    const hist = this.chats.get(g.id) ?? [];
    const you = st.known ? (this.d.palace.ruler()?.name ?? "皇帝") : T.s.alias;
    for (const t of hist.slice(-6)) log.append(this.el("p", t.who === "you" ? "ph-you" : "ph-her", t.who === "you" ? `${you}「${t.text}」` : `${g.name}「${t.text}」`));
    wrap.append(log);
    wrap.append(this.el("p", "ph-sub", st.known ? "言葉を打ちこんで話せます" : `言葉を打ちこんで話せます。「朕」「後宮」などと口をすべらせると、正体を疑われます`));
    wrap.append(sayBox(`${g.name}に話しかける言葉`, (said) => this.chat(g, said)));
    const acts = this.el("div", "ph-actions");
    const add = (a: string, label: string, run: () => { line: string; effect: string } | string, why?: string): void => {
      const b = this.el("button", "", label);
      b.type = "button";
      b.dataset.a = a;
      if (why) { b.disabled = true; b.title = why; }
      b.addEventListener("click", () => {
        const r = run();
        this.render();
        this.openGirlResult(g, r);
      });
      acts.append(b);
    };
    add("walk", "一緒に歩く", () => T.walk(g.id), T.stage(g.id) < 1 ? "まだ、一緒に歩くほどの仲ではありません" : st.done.walk === T.s.outing ? "今日は、もう一緒に歩きました" : undefined);
    add("gift", "小さな贈り物(金10)", () => T.gift(g.id), st.done.gift === T.s.outing ? "今日は、もう贈り物をしました" : undefined);
    if (!st.lover) add("confess", "想いを告げる", () => T.confess(g.id), T.stage(g.id) < 3 || st.ep < 3 ? "三つの話を済ませ、想い合う仲になってから" : st.aff < 85 ? `もう少し心が近づいてから(好意${Math.round(st.aff)}/85)` : undefined);
    if (!st.known) add("reveal", "正体を明かす", () => T.reveal(g.id), T.stage(g.id) < 2 ? "まだ、そこまでの仲ではありません" : undefined);
    if (st.lover) add("invite", "宮に迎えたいと伝える(決めるのは本人)", () => T.invite(g.id), !st.known ? "宮に迎えるには、正体を明かす必要があります" : undefined);
    wrap.append(acts);
    panel.replaceChildren(wrap);
  }

  private openGirlResult(g: TownGirl, r: { line: string; effect: string } | string): void {
    if (!this.T.here().some((x) => x.id === g.id)) {
      // 宮に入った人は、街の画面から消える
      const panel = this.panel();
      panel.hidden = false;
      panel.replaceChildren(this.el("p", "", typeof r === "string" ? r : r.line), ...(typeof r === "string" ? [] : [this.el("p", "ph-effect", r.effect)]));
      return;
    }
    this.selected = g.id;
    for (const c of this.box.querySelectorAll<HTMLElement>(".tw-card")) c.classList.toggle("on", c.dataset.girl === g.id);
    this.showChat(g);
    const log = this.box.querySelector(".tw-panel .ph-chatlog");
    if (!log) return;
    if (typeof r === "string") log.append(this.el("p", "ph-effect", r));
    else log.append(this.el("p", "ph-her", r.line), this.el("p", "ph-effect", softEffect(r.effect, romanceView.numbers)));
    if (this.T.scene(g.id)) log.append(this.el("p", "ph-sub tw-next", `${g.name}との間に、何か起きそうです(人物をもう一度押すと、話が進みます)`));
  }

  /** 文字の会話 */
  async chat(g: TownGirl, said: string): Promise<void> {
    const T = this.T;
    const hist = this.chats.get(g.id) ?? [];
    this.chats.set(g.id, hist);
    const persona = this.persona(g);
    const r = T.talk(g.id, said);
    hist.push({ who: "you", text: said });
    // 会話の途中では、場面(次の話)に切りかえない。話し終えてから、もう一度押すと場面が出る
    this.showChat(g);
    const log = this.box.querySelector(".tw-panel .ph-chatlog");
    const line = this.el("p", "ph-her", `${g.name}「……」`);
    log?.append(line);
    const extra = r.slip.length ? `(相手は今、「${r.slip.join("」「")}」という言葉を聞いて、この男は宮中の人ではないかと怪しんだ。そのことに触れて返事をする)` : "";
    // Version 90:心と記憶の文脈(関わる記憶だけを選んで渡す)
    const R = this.d.palace.romance;
    const ctx = R.context(g.id, said);
    const mind = ctx ? { feel: ctx.feel, memories: ctx.memories, recent: ctx.recent.slice(0, -1), recall: r.recall } : undefined;
    line.classList.add("ph-typing");
    const rep = await chatReply(persona, hist.slice(0, -1), said + extra, r.gist, (t) => sayInto(line, g.name, t), mind);
    line.classList.remove("ph-typing");
    R.herTurn(g.id, rep.text);
    if (rep.remember) R.aiNote(g.id, rep.remember);
    const face = this.box.querySelector<HTMLImageElement>(".tw-panel .ph-face");
    const ex = rep.expr ?? (rep.byClaude ? undefined : r.expr) ?? R.looks(g.id)?.expr;
    if (face && ex) face.src = this.face(g, ex);
    hist.push({ who: "her", text: rep.text });
    if (hist.length > 16) hist.splice(0, hist.length - 16);
    sayInto(line, g.name, rep.text);
    if (rep.byClaude) line.dataset.claude = "1";
    // Version 91:数値を見せないとき、ふだんの小さな変化(好意が少し上がった)は、相手の様子の言葉にする
    const quiet = !romanceView.numbers && routineEffect(r.effect);
    log?.append(this.el("p", quiet ? "ph-effect ph-mood" : "ph-effect", quiet ? `(${g.name}は${R.looks(g.id)?.text ?? "楽しそうだ"})` : softEffect(r.effect, romanceView.numbers)));
    if (log) log.scrollTop = log.scrollHeight;
    if (T.scene(g.id)) log?.append(this.el("p", "ph-sub tw-next", `${g.name}との間に、何か起きそうです(人物をもう一度押すと、話が進みます)`));
    this.onChange();
  }

  /** 街で出会った人の一覧(宮の「宮廷 ▾」の欄から) */
  sheet(body: HTMLElement): void {
    const T = this.T;
    body.append(this.el("p", "ph-note", `身分を隠し、旅の若旦那「${T.s.alias}」として街へ出ます(朝・昼・夕に一度ずつ。戻ると刻が一つ進みます)。街の女性たちは、あなたが皇帝だと知りません。`));
    const go = this.el("button", "ph-go", "お忍びで街へ出る");
    go.type = "button";
    go.dataset.a = "towngo";
    const why = T.canGo();
    if (why) { go.disabled = true; go.title = why; body.append(go, this.el("p", "ph-why", why)); } else body.append(go);
    go.addEventListener("click", () => {
      (body.closest(".ph-sheet") as HTMLElement).hidden = true;
      this.open();
    });
    body.append(this.el("h4", "", "街で出会った人"));
    const met = TOWN_GIRLS.filter((g) => T.st(g.id).met);
    if (!met.length) body.append(this.el("p", "ph-note", "まだ誰とも出会っていません。街のいろいろな場所を、いろいろな刻に訪ねてみましょう(8人。うち4人は西域の出)。"));
    for (const g of met) {
      const st = T.st(g.id);
      const row = this.el("div", "ph-row");
      row.append(this.el("b", "", g.name), this.el("span", "", `${g.job}${g.west ? "(西域)" : ""}・${STAGE_TOWN[T.stage(g.id)]}・好意${Math.round(st.aff)}${st.known ? "・正体を知る" : `・疑い${Math.round(st.sus)}`}${st.secret ? "・悟られずに結ばれた" : ""}${st.status === "palace" ? "・宮に入った" : ""}・よくいる所:${g.spots.map((s) => SPOT_LABEL[s]).join("/")}`));
      body.append(row);
    }
    if (T.s.log.length) {
      body.append(this.el("h4", "", "街の思い出"));
      for (const t of T.s.log.slice(-10).reverse()) body.append(this.el("p", "ph-note", t));
    }
  }
}

// 試験用の入口(街の女性と出来事の一覧を、自動の試験から読む)
(window as unknown as { __gokoTown?: unknown }).__gokoTown = { TOWN_GIRLS, TOWN_EVENTS };
