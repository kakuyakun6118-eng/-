// Version 73:劉皓の漢の後宮の画面(後宮の物語の一覧・場面・恋愛の段階・寝所の演出)。PalaceHud から使う。
// 表現の範囲:寝所の場面は、召す → 返事 → 帳が下りる → 暗転(気配だけの3行) → 翌朝。性的な行為・体は描かない。
import type { PalaceNpc } from "../sim/palace";
import { HEROES, heroDef, STAGE_LABEL, type HaremScene, type HeroDef, type NightResult } from "../sim/harem";
import type { Expr } from "../sim/palaceText";
import { eventUrl, nightPortraitUrl, placeholderPortrait, portraitUrl } from "../palace2d/assets";
import type { PalaceHudDeps } from "./PalaceHud";
import { chatifyChoices } from "./chat";
import { personaOf } from "./persona";

const CG_LABEL: Record<string, string> = { meet: "出会い", hands: "手を重ねて", kiss: "顔を寄せて", morning: "翌朝", news: "懐妊の知らせ", child: "御子と", bed_veil: "帳が下りる" };
const STATUS_LABEL: Record<string, string> = { waiting: "まだ後宮に入っていない", entered: "後宮にいる", declined: "断った(時を置いている)", gone: "別の道を選んだ" };

export class HaremHud {
  /** 寝所の演出の進み(確かめ用):reply → veil → dark → morning → 空 */
  nightStep = "";
  /** 演出の待ち時間の倍率(確かめ用に短くできる) */
  speed = 1;
  private timer = 0;
  private readonly el: <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => HTMLElementTagNameMap[K];

  constructor(private readonly root: HTMLElement, private readonly d: PalaceHudDeps, elRaw: <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => HTMLElementTagNameMap[K], private readonly onChange: () => void) {
    // 王のあいだは、出す文を王の言葉づかい(殿下・王后など)に読み替える(Version 73 の追加)
    this.el = (tag, cls, text) => elRaw(tag, cls, text === undefined ? text : this.H.word(text));
    const night = document.createElement("div");
    night.className = "ph-night";
    night.hidden = true;
    night.innerHTML = `<div class="pn-img"></div><div class="pn-veil"></div><div class="pn-text"></div><div class="pn-morning" hidden><p class="pn-mtext"></p><p class="pn-eff"></p><button type="button" class="pn-done">朝を迎える</button></div><p class="pn-skip">押すと先へ進みます</p>`;
    root.append(night);
  }

  private get H() {
    return this.d.palace.harem;
  }

  /** 肖像(後宮の6人は専用の配役。画像が無ければ、仮の絵) */
  face(n: Pick<PalaceNpc, "name" | "portrait" | "looks">, e: Expr): string {
    return portraitUrl(n.portrait, e)?.url ?? placeholderPortrait(n as PalaceNpc, e);
  }

  private heroFace(h: HeroDef, e: Expr): string {
    const n = this.H.npcOf(h.id);
    return this.face(n ?? { name: h.name, portrait: h.id, looks: { robe: h.robe, trim: h.trim, hair: 0, height: 1.6 } }, e);
  }

  // ===================== 人物の欄に足すもの =====================

  /** 恋愛の段階(5つの灯り)と、懐妊の様子 */
  stageBox(n: PalaceNpc): HTMLElement | null {
    if (!this.H.on() || (n.bond !== "spouse" && !n.hero)) return null;
    const s = this.H.stage(n);
    const box = this.el("div", "ph-stage");
    box.dataset.stage = String(s);
    const lamps = this.el("span", "ph-lamps");
    for (let i = 1; i <= 5; i++) lamps.append(this.el("i", i <= s ? "on" : ""));
    box.append(this.el("b", "", `恋愛の段階:${STAGE_LABEL[s]}`), lamps);
    const pg = this.H.pregnant(n);
    if (pg?.told) box.append(this.el("span", "ph-note", `懐妊中(出産まで、あと${Math.max(0, pg.birth - Math.floor(this.d.campaign.day))}日ほど)`));
    const nights = this.H.s.nights[n.id] ?? 0;
    if (nights) box.append(this.el("span", "ph-note", `寝所に召した夜 ${nights}`));
    const next = s < 4 ? (s === 1 ? "親密度30" : s === 2 ? "恋愛感情40・信頼35" : "恋愛感情65・信頼50") : s === 4 ? "寝所に召した夜3・恋愛感情85" : "";
    if (next) box.append(this.el("span", "ph-note", `次の段階へ:${next}`));
    return box;
  }

  /** 人物の欄の行動:寝所に召す・見舞う・物語の場面 */
  actions(n: PalaceNpc, acts: HTMLElement, sayRaw: (lines: string[], effect?: string) => void, redo: () => void): void {
    if (!this.H.on()) return;
    const say = (lines: string[], effect?: string): void => sayRaw(lines.map((l) => this.H.word(l)), effect === undefined ? effect : this.H.word(effect));
    for (const sc of this.H.pending().filter((x) => x.npc === n.id)) {
      const b = this.el("button", "ph-hscene", `物語:${this.sceneTitle(sc)}`);
      b.type = "button";
      b.dataset.a = "hscene";
      b.dataset.scene = sc.id;
      b.addEventListener("click", () => this.scene(sc));
      acts.prepend(b);
    }
    if (n.bond === "spouse") {
      if (this.H.pregnant(n)) {
        const b = this.el("button", "", "見舞う");
        b.type = "button";
        b.dataset.a = "visit";
        b.addEventListener("click", () => {
          const r = this.H.visit(n);
          redo();
          if (typeof r === "string") say([], r);
          else say([r.line.replace(/^「|」$/g, "")], r.effect);
        });
        acts.append(b);
      } else if (!this.d.palace.romanceBlock(n) && this.H.stage(n) >= 4) {
        // 恋仲より前は「寝所に召す」を出さない(設計の10)。恋仲になってからは、押せないときに理由を示す
        const b = this.el("button", "ph-summon", "寝所に召す");
        b.type = "button";
        b.dataset.a = "summon";
        const why = this.H.canSummon(n);
        if (why) {
          b.disabled = true;
          b.title = why;
        }
        b.addEventListener("click", () => {
          const r = this.H.summon(n);
          if (typeof r === "string") return say([], r);
          if (r.reply !== "accept") {
            redo();
            say([r.line], r.reply === "hesitate" ? "ためらった(3日ほど時を置きます。罰はありません)" : "断った(本人の気持ちを尊重し、30日のあいだ誘いません。罰はありません)");
            return;
          }
          this.night(n, r, redo);
        });
        acts.append(b);
      }
    }
  }

  // ===================== 寝所の演出 =====================

  private nightBox(): HTMLElement {
    return this.root.querySelector(".ph-night") as HTMLElement;
  }

  /** 召す → 返事 → 帳が下りる → 暗転 → 翌朝(時を進める) */
  night(n: PalaceNpc, r: NightResult, done: () => void): void {
    const box = this.nightBox();
    const img = box.querySelector(".pn-img") as HTMLElement;
    const text = box.querySelector(".pn-text") as HTMLElement;
    const morning = box.querySelector(".pn-morning") as HTMLElement;
    const nightFace = nightPortraitUrl(n.portrait, "shy") ?? this.face(n, "shy");
    const setImg = (key: string, fallback: string): void => {
      const url = eventUrl(key);
      img.style.backgroundImage = `url("${url ?? fallback}")`;
      img.dataset.cg = url ? key : "";
    };
    box.hidden = false;
    box.className = "ph-night";
    morning.hidden = true;
    const steps: (() => number)[] = [
      () => {
        // 召す:返事(本人の言葉)
        this.nightStep = "reply";
        setImg("bed_summon", nightFace);
        text.replaceChildren(this.el("p", "pn-reply", `${n.name}「${r.line}」`));
        return 2600;
      },
      () => {
        // 帳が下りる
        this.nightStep = "veil";
        box.classList.add("veil");
        setImg("bed_veil", nightFace);
        text.replaceChildren();
        return 1200;
      },
      () => {
        // 暗転:気配だけの3行
        this.nightStep = "dark";
        box.classList.add("dark");
        text.replaceChildren(...(r.fade ?? []).map((t, i) => {
          const p = this.el("p", "pn-line", t);
          p.style.animationDelay = `${i * 0.9 * this.speed}s`;
          return p;
        }));
        return 3600;
      },
      () => {
        // 翌朝:白く明けて、朝の場面と結果。ここで時を進める(夜 → 次の日の朝)
        this.nightStep = "morning";
        box.classList.remove("dark", "veil");
        box.classList.add("dawn");
        const cg = r.cg ?? "bed_dawn";
        setImg(cg, nightPortraitUrl(n.portrait, "smile") ?? this.face(n, "smile"));
        text.replaceChildren();
        (morning.querySelector(".pn-mtext") as HTMLElement).textContent = this.H.word(r.morning ?? "");
        (morning.querySelector(".pn-eff") as HTMLElement).textContent = this.H.word((r.effects ?? []).join("・"));
        morning.hidden = false;
        this.d.advance(1);
        return -1;
      },
    ];
    let i = 0;
    const next = (): void => {
      window.clearTimeout(this.timer);
      if (i >= steps.length) return;
      const wait = steps[i++]();
      if (wait > 0) this.timer = window.setTimeout(next, wait * this.speed);
    };
    box.onclick = (e) => {
      if ((e.target as HTMLElement).closest(".pn-morning")) return;
      next();
    };
    (morning.querySelector(".pn-done") as HTMLButtonElement).onclick = () => {
      box.hidden = true;
      this.nightStep = "";
      window.clearTimeout(this.timer);
      n.expr = "smile";
      done();
    };
    next();
  }

  // ===================== 後宮の物語の場面 =====================

  sceneTitle(sc: HaremScene): string {
    const h = heroDef(sc.hero);
    const n = sc.npc ? this.d.palace.npc(sc.npc) : undefined;
    const who = h?.name ?? n?.name ?? "";
    if (sc.kind === "meet") return h?.id === "H0" ? `${who}「${h.meet.title}」` : `${who}「${h?.meet.title ?? ""}」(後宮に入る話)`;
    if (sc.kind === "episode") return `${who}「${h?.episodes[sc.ep ?? 0]?.title ?? ""}」`;
    if (sc.kind === "news") return `${who}の懐妊の知らせ`;
    if (sc.kind === "birth") return `${who}の御子の誕生(名を選ぶ)`;
    if (sc.kind === "slur") return `${who}への陰口`;
    return `${who}の宮の灯り`;
  }

  /** 場面を出す(人物の欄に):文と選択肢。選ぶと結果が出る */
  scene(sc: HaremScene): void {
    const H = this.H;
    const P = this.d.palace;
    const h = heroDef(sc.hero);
    const n = sc.npc ? P.npc(sc.npc) : undefined;
    const box = this.root.querySelector(".ph-panel") as HTMLElement;
    (this.root.querySelector(".ph-sheet") as HTMLElement).hidden = true;
    box.hidden = false;
    const wrap = this.el("div", "ph-scene ph-hscene-box");
    wrap.dataset.kind = sc.kind;
    wrap.append(this.el("h4", "", this.sceneTitle(sc)));
    const face = this.el("img", "ph-face ph-scene-face");
    face.alt = "";
    let lines: { t: string; e?: Expr }[] = [];
    if (sc.kind === "meet" && h) lines = [{ t: `(${h.meet.where})` }, ...h.meet.lines, ...(h.meet.ask ? [{ t: h.meet.ask }] : [])];
    else if (sc.kind === "episode" && h) {
      const ep = h.episodes[sc.ep ?? 0];
      lines = ep ? [{ t: `(${ep.where})` }, ...ep.lines] : [];
    } else if (sc.kind === "news") lines = [{ t: `太医が、${n?.name ?? ""}の懐妊を告げた。${n?.name ?? ""}は、そっと陛下の手を取った。`, e: "shy" }];
    else if (sc.kind === "birth") lines = [{ t: `${n?.name ?? ""}が、元気な${sc.male ? "皇子" : "皇女"}を産んだ。母も子も健やかである。`, e: "joy" }, { t: "御子の名を選んでください。" }];
    else if (sc.kind === "slur") {
      const by = sc.by ? P.npc(sc.by) : undefined;
      lines = [{ t: `回廊の陰から、ひそひそ声が聞こえた。${by ? `${by.name}の声だ。` : ""}「……胡女のくせに、陛下のお側に」` }, { t: `${n?.name ?? ""}は聞こえないふりをしている。` }, ...(h?.slur ? [{ t: `${n?.name ?? ""}「${h.slur}」`, e: "sad" as Expr }] : [])];
    } else if (sc.kind === "neglect") lines = [{ t: "皇后の宮殿に、毎晩遅くまで灯りがともっているという。" }, { t: `謝蓉「${heroDef("H0")?.neglect ?? ""}」`, e: "sad" }];
    const e0 = (lines.filter((l) => l.e).pop()?.e ?? "normal") as Expr;
    face.src = h ? this.heroFace(h, e0) : n ? this.face(n, e0) : "";
    face.dataset.expr = e0;
    wrap.append(face);
    for (const l of lines) {
      const p = this.el("p", "", l.t);
      if (l.e) p.dataset.expr = l.e;
      wrap.append(p);
    }
    if (n) {
      n.expr = e0;
      this.d.talking?.(n.id);
    }
    // 一枚絵(あれば)
    const cgKey = sc.kind === "meet" && h ? `${h.id}_meet` : sc.kind === "episode" && h ? (h.episodes[sc.ep ?? 0]?.cg ? `${h.id}_${h.episodes[sc.ep ?? 0].cg}` : "") : sc.kind === "news" && h ? `${h.id}_news` : sc.kind === "slur" ? "jealousy" : sc.kind === "neglect" ? "empress" : "";
    if (cgKey) this.d.showEvent?.(cgKey, this.sceneTitle(sc));
    const acts = this.el("div", "ph-actions");
    const out = this.el("div", "ph-talk");
    const finish = (line: string, effect: string, e: Expr = "smile", cg?: string): void => {
      acts.replaceChildren();
      out.replaceChildren(...(line ? [this.el("p", "", line.startsWith("「") ? line : `「${line}」`)] : []), this.el("p", "ph-effect", effect));
      face.src = h ? this.heroFace(h, e) : n ? this.face(n, e) : face.src;
      face.dataset.expr = e;
      if (cg) this.d.showEvent?.(cg, this.sceneTitle(sc));
      const close = this.el("button", "ph-go", "閉じる");
      close.type = "button";
      close.dataset.a = "hclose";
      close.addEventListener("click", () => {
        box.hidden = true;
        this.d.talking?.(null);
        this.onChange();
      });
      acts.append(close);
      this.onChange();
    };
    const add = (id: string, label: string, run: () => void): void => {
      const b = this.el("button", "ph-choice", label);
      b.type = "button";
      b.dataset.choice = id;
      b.addEventListener("click", run);
      acts.append(b);
    };
    const show = (r: { line: string; effect: string; e?: Expr; cg?: string } | string, e: Expr = "smile"): void => {
      if (typeof r === "string") finish("", r, "normal");
      else finish(r.line, r.effect, r.e ?? e, r.cg);
    };
    if (sc.kind === "meet" && h) {
      if (h.id === "H0") add("ok", "灯りの前で、昔を思い出す", () => show(H.meet(sc, "ok")));
      else {
        add("ask", "迎えたいと伝える(決めるのは本人)", () => {
          const r = H.meet(sc, "ask");
          if (typeof r === "string") return show(r);
          show({ line: r.line, effect: r.effect }, r.ok ? "joy" : "puzzled");
        });
        add("later", "いまは見送る", () => show(H.meet(sc, "later"), "normal"));
      }
    } else if (sc.kind === "episode" && h) {
      for (const c of h.episodes[sc.ep ?? 0]?.choices ?? []) add(c.id, c.label, () => show(H.episode(sc, c.id)));
    } else if (sc.kind === "news") add("joy", "喜びを分かち合う", () => show(H.closeNews(sc), "joy"));
    else if (sc.kind === "birth") for (const nm of sc.names ?? []) add(nm, `「${nm}」と名づける`, () => show(H.name(sc, nm), "joy"));
    else if (sc.kind === "slur") {
      add("defend", "皆の前で、きっぱりとかばう", () => show(H.answerSlur(sc, "defend"), "sad"));
      add("comfort", "あとで、二人きりで慰める", () => show(H.answerSlur(sc, "comfort")));
      add("ignore", "聞き流す", () => show(H.answerSlur(sc, "ignore"), "sad"));
    } else if (sc.kind === "neglect") {
      add("visit", "今夜、皇后の宮殿を訪ねる", () => show(H.closeNeglect(sc, "visit")));
      add("later", "いまは政務が忙しい", () => show(H.closeNeglect(sc, "later"), "sad"));
    }
    wrap.append(out, acts);
    box.replaceChildren(wrap);
    // Version 87:選択肢のかわりに、言葉を打ちこんで答える(前の答えのボタンは隠して残し、近い答えの結果を使う)
    const pn = n ?? (h ? this.H.npcOf(h.id) : undefined);
    const persona = pn ? personaOf(P, pn, (s) => H.word(s)) : h ? { name: h.name, age: P.year() - h.born, title: H.word(h.title), about: H.word(h.bio), bond: "まだ後宮の外の人(はじめて会う)", sire: H.word("陛下"), ruler: P.ruler()?.name ?? "皇帝" } : undefined;
    if (persona) chatifyChoices({ wrap, acts, persona, scene: `${this.sceneTitle(sc)}:${lines.map((l) => l.t).join(" ")}`, replyLine: () => out.querySelector("p:not(.ph-effect)"), word: (s) => H.word(s) });
  }

  // ===================== 後宮の物語の一覧 =====================

  sheet(body: HTMLElement, reopen: () => void): void {
    const H = this.H;
    if (!H.on()) {
      body.append(this.el("p", "", "後宮の6人の物語は、劉皓の漢の後宮だけにあります"));
      return;
    }
    const pend = H.pending();
    body.append(this.el("h4", "", `決めることを待っている場面(${pend.length})`));
    if (!pend.length) body.append(this.el("p", "ph-note", "いまはありません。日がたつと、後宮に入る話や物語の次の話が来ます"));
    for (const sc of pend) {
      const b = this.el("button", "ph-row ph-hpend", this.sceneTitle(sc));
      b.type = "button";
      b.dataset.scene = sc.id;
      b.addEventListener("click", () => this.scene(sc));
      body.append(b);
    }
    body.append(this.el("h4", "", "後宮の6人(すべて架空の人物)"));
    for (const r of H.roster()) {
      const row = this.el("div", "ph-row ph-hero");
      row.dataset.hero = r.def.id;
      const img = this.el("img", "ph-face-s");
      img.alt = "";
      img.src = this.heroFace(r.def, "normal");
      const st = r.n ? `${r.n.title}・恋愛の段階「${STAGE_LABEL[r.stage]}」・寝所 ${r.nights}夜${r.preg?.told ? "・懐妊中" : ""}・物語 ${r.st.ep}/${r.def.episodes.length}` : `${STATUS_LABEL[r.st.status]}(${r.def.how})`;
      row.append(img, this.el("b", "", r.def.name), this.el("span", "", `${r.def.people}・${r.def.born}年生まれ・${st}`));
      if (r.n && !r.n.left) {
        const go = this.el("button", "", "会いに行く");
        go.type = "button";
        go.addEventListener("click", () => this.d.walkToNpc(r.n!.id));
        row.append(go);
      }
      body.append(row);
    }
    body.append(this.el("h4", "", "思い出の絵"));
    const gal = this.el("div", "ph-gallery");
    let any = false;
    for (const id of [...HEROES.map((h) => h.id), "common"]) {
      for (const k of H.s.cg[id] ?? []) {
        any = true;
        const key = id === "common" ? k : `${id}_${k}`;
        const b = this.el("button", "ph-cg", `${id === "common" ? "" : `${heroDef(id)?.name}・`}${CG_LABEL[k] ?? k}${eventUrl(key) ? "" : "(絵は未登録)"}`);
        b.type = "button";
        b.dataset.cg = key;
        b.addEventListener("click", () => {
          if (!this.d.showEvent?.(key, b.textContent ?? "")) b.textContent = `${b.textContent}:絵が届くと見られます(ev_${key})`;
        });
        gal.append(b);
      }
    }
    if (!any) gal.append(this.el("p", "ph-note", "物語が進むと、ここに場面の絵が残ります"));
    body.append(gal);
    body.append(this.el("p", "ph-note", "後宮に入ること・寝所に召されることは、本人が決めます。断られても罰はありません。夜の場面は、帳が下りて暗転し、翌朝へ移ります"));
    void reopen;
  }
}
