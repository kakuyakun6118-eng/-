// 皇室の画面(PC向け):君主・正室と側室・子女・皇太子・家系図・後継順位・皇室の安定・宮廷費・宮廷の出来事。
// 人物を選ぶと、年齢・血縁・役目・能力・忠誠を表示する。プレイヤーの国では、婚姻・立太子・冊立・即位・慰撫ができる。
import { factionById, personById, persons, scenario } from "../data";
import type { Person } from "../data/types";
import type { Campaign } from "../sim/Campaign";
import { fillPortrait } from "./portrait";
import { AREA_WEIGHTS, CAUSE_LABEL, EDU_LABEL, gradeOf, type EduPolicy, type EmperorRecord } from "../sim/court";
import { INDEX_KEYS, REFORMS, RELIEF_LABEL, type IndexKey, type ReliefChoice } from "../sim/empire";
import { factionFlat, factionMult, factionTraitEffects, HAN_LEGITIMACY, incomeMult, LIMITS, prodOf, sumOf, TRAITS } from "../sim/virtualTraits";

export interface CourtActions {
  campaign: () => Campaign;
  /** 天下の歴史(Version 69)を開く */
  openWorldHistory?: () => void;
  playerFactionId: () => string | null;
  onChanged: () => void;
}

export class CourtScreen {
  private faction: string | null = null;
  private focus: string | null = null;
  private selected: string | null = null;
  /** 歴代皇帝一覧で詳しく見る代 */
  private emperorDetail: number | null = null;
  /** Version 69:王朝の記録の見出し(漢朝実録・歴代皇帝・皇統譜・盛世)と、絞り込み */
  private histTab: "emperors" | "annals" | "royals" | "golden" | "empire" = "emperors";
  /** 国家の発展のグラフで選んだ指標(Version 70) */
  private chartKey: IndexKey = "人口";
  private annalFilter: { gen: string; era: string; kind: string } = { gen: "", era: "", kind: "" };
  private royalFilter: { gen: string; house: string; alive: string; page: number } = { gen: "", house: "", alive: "", page: 0 };
  private message = "";

  constructor(private readonly root: HTMLElement, private readonly actions: CourtActions) {
    (root.querySelector(".court-close") as HTMLElement).addEventListener("click", () => (this.root.hidden = true));
    (root.querySelector(".court-faction") as HTMLSelectElement).addEventListener("change", (e) => {
      this.faction = (e.target as HTMLSelectElement).value;
      this.focus = null;
      this.selected = null;
      this.render();
    });
  }

  /** 開く。人物を渡すと、その人物を中心にした家系図を出す */
  open(personId?: string): void {
    const c = this.actions.campaign();
    const sel = this.root.querySelector(".court-faction") as HTMLSelectElement;
    const p = personId ? persons.find((x) => x.id === personId) : undefined;
    // 観戦のモード(Version 68)では、プレイヤーの国の印がどの国でもないので、最初の国を出す
    const pf = this.actions.playerFactionId();
    const real = (id: string | null | undefined) => (id && scenario.factions.some((f) => f.id === id && !f.fallen) ? id : null);
    this.faction = p?.factionId ?? real(this.faction) ?? real(pf) ?? scenario.factions.find((f) => !f.passive && !f.fallen)?.id ?? null;
    sel.replaceChildren(...scenario.factions.filter((f) => !f.passive && !f.fallen).map((f) => new Option(f.name, f.id)));
    if (this.faction) sel.value = this.faction;
    this.focus = p?.id ?? null;
    this.selected = p?.id ?? null;
    this.message = "";
    this.root.hidden = false;
    void c;
    this.render();
  }

  private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  private button(label: string, onClick: () => void, cls = ""): HTMLButtonElement {
    const b = this.el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  private act(text: string): void {
    this.message = text;
    (this.root.querySelector(".court-message") as HTMLElement).textContent = text;
    this.actions.onChanged();
    this.render();
  }

  /** 人物の札(肖像・名前・身分・年齢) */
  private card(p: Person, note = ""): HTMLElement {
    const c = this.actions.campaign();
    const k = this.el("button", "court-card");
    k.type = "button";
    k.dataset.id = p.id;
    if (p.id === this.selected) k.classList.add("selected");
    const st = c.personStatus(p.id);
    if (st === "dead") k.classList.add("dead");
    const img = this.el("img");
    img.alt = "";
    fillPortrait(img, p, "court");
    const age = c.court.age(p);
    const t = this.el("span", "court-card-text");
    const cause = c.court.causeOf(p.id);
    t.append(this.el("b", "", p.name), this.el("small", "", [c.court.royalTitle(p) || note, age !== null ? `${age}歳` : "年齢不明", st === "dead" ? `故人${cause ? `(${CAUSE_LABEL[cause.cause]})` : ""}` : st !== "active" ? { wounded: "負傷", captured: "捕虜", protected: "保護" }[st] ?? "" : ""].filter(Boolean).join("・")));
    // 史実の人物か、架空の人物か(伝承・推定も区別する)
    const badge = this.el("i", "court-badge", p.fictional ? "架" : p.certainty === "伝承" ? "伝" : p.certainty === "推定" ? "推" : "史");
    badge.dataset.kind = p.fictional ? "fiction" : p.certainty === "伝承" || p.certainty === "推定" ? "uncertain" : "history";
    badge.title = p.fictional ? "架空の人物" : p.certainty ?? "史実の人物";
    k.append(badge, img, t);
    k.addEventListener("click", () => {
      this.selected = p.id;
      this.render();
    });
    k.addEventListener("dblclick", () => {
      this.focus = p.id;
      this.selected = p.id;
      this.render();
    });
    return k;
  }

  private render(): void {
    const c = this.actions.campaign();
    const ct = c.court;
    const f = this.faction;
    const body = this.root.querySelector(".court-body") as HTMLElement;
    (this.root.querySelector(".court-message") as HTMLElement).textContent = this.message;
    const fac = f ? factionById(f) : undefined;
    const ruler = f ? c.rulerOf(f) : undefined;
    if (!f || !fac || !ruler) {
      body.replaceChildren(this.el("p", "", "君主のいる国を選んでください"));
      return;
    }
    const mine = f === this.actions.playerFactionId();
    const focus = persons.find((x) => x.id === this.focus) ?? ruler;

    // ---- 左:君主と妃・皇太子・宮廷 ----
    const left = this.el("div", "court-col court-left");
    const head = this.el("div", "court-ruler");
    const face = this.el("img", "court-face");
    face.alt = ruler.name;
    fillPortrait(face, ruler, "court");
    const info = this.el("div");
    // 漢の皇帝(仮想シナリオ)は「漢皇帝・劉皓」と元号を出す
    const era = ct.eraText(f);
    info.append(this.el("h3", "", ruler.title === "漢皇帝" ? `漢皇帝・${ruler.name}` : `${ct.rankLabel(f)} ${ruler.name}`), this.el("p", "", `${fac.name}・${ct.age(ruler) !== null ? `${ct.age(ruler)}歳` : "年齢不明"}・威信${c.loyalty.prestige(f)}${era ? `・${era}` : ""}`));
    head.append(face, info);
    left.append(head);
    const stab = Math.round(ct.stability[f] ?? 60);
    const bar = this.el("div", "court-bar");
    const fill = this.el("b");
    fill.style.width = `${stab}%`;
    fill.dataset.level = stab < 30 ? "low" : stab < 55 ? "mid" : "high";
    bar.append(fill, this.el("em", "", `${stab}`));
    const dl = this.el("dl", "court-stats");
    const add = (k: string, v: string | HTMLElement): void => {
      const dd = this.el("dd");
      if (typeof v === "string") dd.textContent = v;
      else dd.append(v);
      dl.append(this.el("dt", "", k), dd);
    };
    add("皇室の安定", bar);
    add("宮廷費", `毎月 ${ct.courtCost(f)}(皇室分。宮廷の維持費とは別)`);
    add("側室の上限", `${ct.concubinesOf(ruler.id).length} / ${ct.maxConcubines(f)}人(威信・国力・魅力で決まる)`);
    const risk = ct.disputeRisk(f, ct.heirOf(f) ?? ruler);
    add("継承争いの危険", `${Math.round(risk.value * 100)}%${risk.parts.length ? `(${risk.parts.join("・")})` : ""}`);
    const reg = ct.regentOf(f);
    add("摂政", reg ? `${reg.name}(政治${reg.politics}・名声${Math.round(c.loyalty.fame[reg.id] ?? 0)}・忠誠${Math.round(c.loyalty.loyalty[reg.id] ?? 0)}) 政務の効率×${ct.adminFactor(f).toFixed(2)}` : ct.isMinor(ruler) ? "なし(政務の効率が下がっています)" : "なし(親政)");
    const dw = ct.dowagers(f);
    add("皇太后など", dw.length ? dw.map((d) => `${d.title} ${d.p.name}`).join("、") : "なし");
    left.append(dl);
    // 外戚の影響力と、宮廷の勢力
    left.append(this.el("h4", "", "外戚の影響力"));
    const il = this.el("div", "court-meters");
    for (const x of ct.inLaws(f)) il.append(this.meter(`${x.clan}氏`, x.influence, x.why.join("・")));
    if (!il.children.length) il.append(this.el("p", "court-empty", "外戚はいません"));
    left.append(il, this.el("h4", "", "宮廷の勢力"));
    const pt = this.el("div", "court-meters");
    for (const g of ct.courtParties(f)) pt.append(this.meter(g.name, Math.min(100, g.power), `${g.count}人・平均の忠誠${g.loyalty}`));
    left.append(pt);

    left.append(this.el("h4", "", "正室・側室"));
    const wives = this.el("div", "court-cards");
    const pri = ct.primaryOf(ruler.id);
    if (pri) wives.append(this.card(pri, "正室"));
    for (const w of ct.concubinesOf(ruler.id)) wives.append(this.card(w, "側室"));
    if (!wives.children.length) wives.append(this.el("p", "court-empty", "妃はいません"));
    left.append(wives);
    const heir = ct.heirOf(f);
    left.append(this.el("h4", "", "後継者"), heir ? this.card(heir) : this.el("p", "court-empty", "未指名(継承争いが起こりやすくなります)"));

    if (mine) left.append(this.actionsPanel(c, f, ruler));

    // ---- 中央:家系図 ----
    const mid = this.el("div", "court-col court-tree");
    mid.append(this.el("h4", "", `家系図(${focus.name}を中心に。札を2回押すと、その人物を中心にします)`));
    const row = (label: string, list: Person[]): HTMLElement => {
      const r = this.el("div", "tree-row");
      r.append(this.el("span", "tree-label", label));
      const cards = this.el("div", "court-cards");
      for (const p of list) cards.append(this.card(p));
      if (!list.length) cards.append(this.el("span", "court-empty", "記録なし"));
      r.append(cards);
      return r;
    };
    const parents = [ct.fatherOf(focus.id), ct.motherOf(focus.id)].map((id) => persons.find((x) => x.id === id)).filter((x): x is Person => !!x);
    const note = ct.parentNote(focus.id);
    mid.append(row("父・母", parents));
    if (note) mid.append(this.el("p", "court-note", `注:${note}`));
    mid.append(row("本人", [focus]), row("配偶者", ct.spousesOf(focus.id)), row("兄弟姉妹", ct.siblingsOf(focus.id)), row("子女", ct.childrenOf(focus.id)));
    const grand = ct.childrenOf(focus.id).flatMap((k) => ct.childrenOf(k.id));
    if (grand.length) mid.append(row("孫", grand));
    mid.append(this.el("p", "court-note", "札の印:史=史実の人物・推=推定・伝=伝承・架=架空の人物(ゲームの中で生まれた・迎えた人物)。史料にない親子は書いていません。"));
    // 王朝の記録(仮想シナリオの漢。Version 69):漢朝実録・歴代皇帝・皇統譜・盛世
    if (scenario.virtual && (ct.emperors.some((r) => r.factionId === f) || (ct.annals[f] ?? []).length)) mid.append(this.dynastyPanel(c, f));

    // ---- 右:後継順位・選んだ人物・出来事 ----
    const right = this.el("div", "court-col court-right");
    right.append(this.el("h4", "", "後継順位"));
    const ol = this.el("ol", "court-order");
    for (const o of ct.successionOrder(f).slice(0, 8)) {
      const li = this.el("li");
      // Version 68:後継の候補の能力・忠誠・得意・政治の経験(役目)・家
      const K = ["leadership", "war", "intelligence", "politics", "charisma"] as const;
      const JP: Record<string, string> = { leadership: "統率", war: "武力", intelligence: "知力", politics: "政治", charisma: "魅力" };
      const best = K.reduce((m, k) => (o.p[k] > o.p[m] ? k : m), K[0]);
      const house = ct.houseOf(o.p.id);
      const extra = `能力計${K.reduce((n, k) => n + o.p[k], 0)}・得意${JP[best]}・忠誠${Math.round(c.loyalty.loyalty[o.p.id] ?? 0)}・役目${c.postOf(o.p.id)?.label ?? "なし"}${house ? `・${house}` : ""}`;
      const b = this.button(`${o.p.name}(${o.reason}${ct.age(o.p) !== null ? `・${ct.age(o.p)}歳` : ""}・${extra})`, () => {
        this.selected = o.p.id;
        this.render();
      }, "court-link");
      li.append(b);
      ol.append(li);
    }
    if (!ol.children.length) ol.append(this.el("li", "", "候補がいません"));
    right.append(ol);
    const sp = persons.find((x) => x.id === this.selected);
    if (sp) right.append(this.personPanel(c, sp));
    if (sp && ct.age(sp) !== null && ct.age(sp)! < 20 && sp.factionId === f) right.append(this.eduPanel(c, sp, mine));
    right.append(this.el("h4", "", "宮廷の出来事"));
    const log = this.el("ul", "court-log");
    for (const e of [...(ct.log[f] ?? [])].reverse().slice(0, 14)) log.append(this.el("li", "", e.text));
    if (!log.children.length) log.append(this.el("li", "", "まだありません"));
    right.append(log);
    body.replaceChildren(left, mid, right);
  }

  /** 王朝の記録(Version 69):見出しを押して切り替える */
  private dynastyPanel(c: Campaign, f: string): HTMLElement {
    const box = this.el("div", "court-dynasty");
    const tabs = this.el("div", "court-tabs");
    const T: [typeof this.histTab, string][] = [["emperors", "歴代皇帝"], ["annals", "漢朝実録"], ["royals", "皇統譜"], ["golden", "盛世"], ["empire", "国家の発展"]];
    for (const [k, label] of T) tabs.append(this.button(label, () => { this.histTab = k; this.render(); }, this.histTab === k ? "court-tab on" : "court-tab"));
    if (this.actions.openWorldHistory) tabs.append(this.button("天下の歴史", () => this.actions.openWorldHistory!(), "court-tab"));
    box.append(tabs);
    if (this.histTab === "emperors") box.append(this.emperorList(c, f));
    else if (this.histTab === "annals") box.append(this.annalList(c, f));
    else if (this.histTab === "royals") box.append(this.royalList(c, f));
    else if (this.histTab === "empire") box.append(this.empirePanel(c, f));
    else box.append(this.goldenList(c, f));
    return box;
  }

  /**
   * 国家の発展(Version 70):13の指標のいま・年ごとのグラフ・制度の改革(プレイヤーの楚・漢は押して行う)・災害と救済の選択・宮廷政治の記録
   */
  private empirePanel(c: Campaign, f: string): HTMLElement {
    const box = this.el("div", "court-empire");
    const em = c.empire;
    const ix = em.indices(f);
    box.append(this.table(INDEX_KEYS.map((k) => k), [INDEX_KEYS.map((k) => String(ix[k]))], "court-emperors court-index"));
    // グラフ:選んだ指標の年ごとの値(0〜100)
    const sel = document.createElement("select");
    sel.className = "court-chart-key";
    sel.setAttribute("aria-label", "グラフの指標");
    for (const k of INDEX_KEYS) { const o = document.createElement("option"); o.value = k; o.textContent = k; o.selected = k === this.chartKey; sel.append(o); }
    sel.addEventListener("change", () => { this.chartKey = sel.value as IndexKey; this.render(); });
    box.append(this.el("p", "", "国家の発展の推移:"), sel);
    const hist = em.st[f]?.history ?? [];
    const i = INDEX_KEYS.indexOf(this.chartKey);
    if (hist.length >= 2) {
      const W = 640, H = 160, x0 = hist[0].y, x1 = hist[hist.length - 1].y;
      const pts = hist.map((h) => `${(((h.y - x0) / Math.max(1, x1 - x0)) * (W - 40) + 30).toFixed(1)},${(H - 20 - (h.v[i] / 100) * (H - 30)).toFixed(1)}`).join(" ");
      const svg = `<svg class="court-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${this.chartKey}の推移"><rect x="30" y="10" width="${W - 40}" height="${H - 30}" class="court-chart-bg"/>`
        + `<line x1="30" y1="${H - 20 - (H - 30) / 2}" x2="${W - 10}" y2="${H - 20 - (H - 30) / 2}" class="court-chart-grid"/><polyline points="${pts}" class="court-chart-line"/>`
        + `<text x="2" y="16" class="court-chart-text">100</text><text x="8" y="${H - 18}" class="court-chart-text">0</text><text x="30" y="${H - 4}" class="court-chart-text">${x0}年</text><text x="${W - 50}" y="${H - 4}" class="court-chart-text">${x1}年</text></svg>`;
      const wrap = this.el("div", "court-chart-wrap");
      wrap.innerHTML = svg;
      box.append(wrap);
    } else box.append(this.el("p", "court-empty", "記録が2年分たまると、グラフが出ます"));
    // 制度の改革
    const y = c.calendar().year;
    const mine = f === c.playerFactionId;
    box.append(this.el("h5", "", "国家制度の改革(その時代にある制度だけ。30年に1度まで)"));
    const rows = REFORMS.map((r) => {
      const last = em.st[f]?.reforms[r.id];
      const can = y >= r.from && (last === undefined || y - last >= 30);
      const cell: string | HTMLElement = mine && can ? this.button(`行う(金${em.costOf(f, r)})`, () => { const why = em.doReform(f, r.id); if (why) alert(why); this.render(); }, "court-reform") : can ? `金${em.costOf(f, r)}` : y < r.from ? `${r.from}年から` : `${last}年に実施`;
      return [r.label(y), cell];
    });
    box.append(this.table(["改革", mine ? "実施" : "状態(AIの皇帝が選ぶ)"], rows, "court-emperors"));
    // 災害と救済
    box.append(this.el("h5", "", "災害と救済"));
    const ds = em.disasters.filter((d) => d.f === f).slice(-15).reverse();
    if (!ds.length) box.append(this.el("p", "court-empty", "まだ災害はありません"));
    else box.append(this.table(["年月", "災害", "都市", "対応", "失われた人口"], ds.map((d) => {
      const names = d.cities.map((id) => c.cities.find((k) => k.id === id)?.name ?? id).join("・");
      let cell: string | HTMLElement = d.choice ? `${RELIEF_LABEL[d.choice]}${d.cost ? `(金${d.cost})` : ""}` : "(決めていない)";
      if (!d.choice && mine) {
        const span = this.el("span");
        for (const ch of ["relief", "tax", "none"] as ReliefChoice[]) span.append(this.button(`${RELIEF_LABEL[ch]}${em.reliefCost(d, ch) ? `(金${em.reliefCost(d, ch)})` : ""}`, () => { const why = em.resolve(d.id, ch); if (why) alert(why); this.render(); }, "court-relief"));
        cell = span;
      }
      return [d.date, `${d.label}(強さ${d.severity})`, names, cell, d.choice ? d.popLost.toLocaleString("ja-JP") : "—"];
    }), "court-emperors"));
    // 宮廷政治
    box.append(this.el("h5", "", "宮廷政治"));
    const ps = em.politics.filter((p) => p.f === f).slice(-15).reverse();
    if (!ps.length) box.append(this.el("p", "court-empty", "まだ記録はありません"));
    else box.append(this.table(["年月", "出来事", "内容"], ps.map((p) => [p.date, p.kind, p.text]), "court-emperors"));
    return box;
  }

  private table(head: string[], rows: (string | HTMLElement)[][], cls: string): HTMLElement {
    const tb = this.el("table", cls);
    const tr = (cells: (string | HTMLElement)[], th = false): HTMLElement => {
      const r = this.el("tr");
      for (const x of cells) { const d = this.el(th ? "th" : "td"); if (typeof x === "string") d.textContent = x; else d.append(x); r.append(d); }
      return r;
    };
    tb.append(tr(head, true));
    for (const r of rows) tb.append(tr(r));
    const wrap = this.el("div", "court-emperors-wrap");
    wrap.append(tb);
    return wrap;
  }

  /** 歴代皇帝(Version 69):肖像・代・名・廟号諡号・元号・生没・即位の年齢・在位・型・能力・特性・皇后皇太子・領土・国力の変化・功績・失政・評価 */
  private emperorList(c: Campaign, f: string): HTMLElement {
    const ct = c.court;
    const box = this.el("div");
    const reigns = ct.emperors.filter((r) => r.factionId === f);
    if (!reigns.length) { box.append(this.el("p", "court-empty", "まだ漢の皇帝に即位した人はいません")); return box; }
    const num = (v?: number | null) => (v === undefined || v === null ? "記録なし" : Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}千` : `${Math.round(v)}`);
    const rows = reigns.map((r) => {
      const p = persons.find((x) => x.id === r.personId);
      const img = this.el("img", "court-emperor-face");
      img.alt = r.name;
      if (p) fillPortrait(img, p, "emperor");
      const open = r.endYear === null;
      const pw = open ? ct.powerOf(f) : null;
      const yrs = (r.endYear ?? ct.year()) - r.accYear;
      const t = ct.tally[f] ?? { wins: 0, losses: 0, captures: 0, lost: 0 };
      const interim = open ? ct.reignInterim(r) : null;
      const score = open ? (interim ? `途中 ${interim.score}(${gradeOf(interim.score)})` : "在位中") : r.score === null || r.score === undefined ? "記録なし" : `${r.score}(${r.grade ?? "—"})`;
      const works = [...r.achievements.slice(0, 5), ...(r.conqueredStates?.length ? [`滅ぼした国 ${r.conqueredStates.join("・")}`] : [])].join("・") || (open ? `会戦${r.wins + t.wins}勝${r.losses + t.losses}敗・攻略${r.captures + t.captures}` : "—");
      const name = this.button(r.name, () => { this.emperorDetail = this.emperorDetail === r.gen ? null : r.gen; this.render(); }, "court-link");
      return [img, `第${r.gen}代`, name, open ? "(在位中)" : `${r.templeName ?? ""}${r.templeName ? "・" : ""}${r.posthumous ?? "—"}`, r.era,
        `${r.born ?? "?"}〜${r.died ?? (open ? "" : "?")}`, r.ageAtAccession === undefined || r.ageAtAccession === null ? (p?.born ? `${r.accYear - p.born}歳` : "記録なし") : `${r.ageAtAccession}歳`,
        `${r.accYear}〜${r.endYear ?? ""}年(${yrs}年${r.endReason ? `・${r.endReason}` : "・在位中"})`, r.type ?? "—", r.stats ?? "—", (r.traits ?? []).join("・") || "—",
        r.legit === undefined ? "記録なし" : r.legit ? "あり" : "なし", (r.goals ?? []).join("・") || "—",
        `皇后 ${r.empress ?? "なし"}・皇太子 ${r.heir ?? "なし"}`, `${r.citiesStart}→${r.citiesEnd ?? (open ? `${this.cityCount(c, f)}(在位中)` : "?")}`,
        `${num(r.popStart)}→${num(open ? pw!.pop : r.popEnd)}`, `${num(r.goldStart)}→${num(open ? pw!.gold : r.goldEnd)}`, `${num(r.troopsStart)}→${num(open ? pw!.troops : r.troopsEnd)}`,
        `会戦${r.wins + (open ? t.wins : 0)}勝${r.losses + (open ? t.losses : 0)}敗・攻略${r.captures + (open ? t.captures : 0)}${(r.conquered ?? []).length ? `・征服${r.conquered!.length}都市` : ""}${Object.keys(r.expeditions ?? {}).length ? `・遠征(${Object.entries(r.expeditions!).map(([k, n]) => `${k}${n}`).join("・")})` : ""}`,
        (r.vassalized ?? []).join("・") || "—", r.achievements.filter((x) => !/^会戦|^城の攻略|^領土/.test(x)).join("・") || (open ? "在位中" : "—"),
        works, open ? "在位中" : r.failures === undefined ? "記録なし" : r.failures.join("・") || "なし", score] as (string | HTMLElement)[];
    });
    const sel = reigns.find((r) => r.gen === this.emperorDetail);
    if (sel) box.append(this.emperorPanel(c, f, sel));
    box.append(this.table(["肖像", "代", "名", "廟号・諡号", "元号", "生没", "即位の年齢", "在位", "型", "能力", "固有特性", "漢の正統", "国家目標", "皇后・皇太子", "領土", "人口", "財政(金)", "兵力", "征服・遠征", "属国化", "内政・外交", "主な功績", "主な失政", "評価"], rows, "court-emperors"));
    box.append(this.el("p", "court-note", "名前を押すと、固有特性の説明・実際の補正・8分野の評価・伝記が出ます。評価は即位時と終わりの国の状態を比べて決まります(在位中は途中の評価)。廟号は評価の高い皇帝だけに付きます。前の版のセーブで無い項目は「記録なし」です。"));
    return box;
  }

  /** 漢朝実録(Version 69):皇帝・年代・事件で絞り込む。新しい順に200件まで */
  private annalList(c: Campaign, f: string): HTMLElement {
    const ct = c.court;
    const box = this.el("div");
    const all = ct.annals[f] ?? [];
    const reigns = ct.emperors.filter((r) => r.factionId === f);
    const yearOf = (d: string) => parseInt(d, 10) || 0;
    const sel = (label: string, opts: [string, string][], cur: string, on: (v: string) => void): HTMLElement => {
      const l = this.el("label", "court-filter", label);
      const s = this.el("select");
      s.append(new Option("すべて", ""), ...opts.map(([v, t]) => new Option(t, v)));
      s.value = cur;
      s.addEventListener("change", () => { on(s.value); this.render(); });
      l.append(s);
      return l;
    };
    const eras = [...new Set(all.map((e) => Math.floor(yearOf(e.date) / 50) * 50))].sort((a, b) => a - b);
    const kinds = [...new Set(all.map((e) => e.kind))].sort();
    const bar = this.el("div", "court-filters");
    bar.append(sel("皇帝", reigns.map((r) => [`${r.gen}`, `第${r.gen}代 ${r.name}`]), this.annalFilter.gen, (v) => (this.annalFilter.gen = v)),
      sel("年代", eras.map((y) => [`${y}`, `${y}〜${y + 49}年`]), this.annalFilter.era, (v) => (this.annalFilter.era = v)),
      sel("事件", kinds.map((k) => [k, k]), this.annalFilter.kind, (v) => (this.annalFilter.kind = v)));
    box.append(bar);
    const rg = reigns.find((r) => `${r.gen}` === this.annalFilter.gen);
    const list = all.filter((e) => {
      const y = yearOf(e.date);
      if (rg && (y < rg.accYear || y > (rg.endYear ?? 99999))) return false;
      if (this.annalFilter.era && Math.floor(y / 50) * 50 !== +this.annalFilter.era) return false;
      if (this.annalFilter.kind && e.kind !== this.annalFilter.kind) return false;
      return true;
    }).slice(-200).reverse();
    const ul = this.el("ul", "court-annals");
    for (const e of list) ul.append(this.el("li", e.level >= 3 ? "court-annal-major" : "", `${e.date}【${e.kind}】${e.text}`));
    if (!list.length) ul.append(this.el("li", "court-empty", "記録なし"));
    box.append(ul, this.el("p", "court-note", `実際に起きた出来事だけを記します(${all.length}件。ふつうの記事は新しい150件、重要な記事は300件まで残し、大事はすべて残します)。災害の仕組みはまだ無いため、災害と復興は記されません。`));
    return box;
  }

  /** 皇統譜(Version 69):劉皓の子孫を、世代・家(宗家・分家)・生死で絞り込み、40人ずつ出す */
  private royalList(c: Campaign, f: string): HTMLElement {
    const ct = c.court;
    const box = this.el("div");
    const genOf = new Map<string, number>();
    const gen = (id: string): number => {
      if (id === "vh_liu_hao") return 1;
      const k = genOf.get(id);
      if (k !== undefined) return k;
      let n = 0, cur: string | undefined = id;
      const path: string[] = [];
      while (cur && cur !== "vh_liu_hao" && n < 40) { path.push(cur); const known = genOf.get(cur); if (known !== undefined) { n += known; cur = undefined; break; } cur = ct.fatherOf(cur) ?? ct.motherOf(cur); n++; }
      const g = cur === "vh_liu_hao" ? n + 1 : cur === undefined && n > 0 ? n : 0;
      path.forEach((pid, i) => genOf.set(pid, g ? g - i : 0));
      return g;
    };
    const blood = persons.filter((p) => p.bloodline === "xuandi" && (p.id === "vh_liu_hao" || ct.descendsFromHao(p.id)));
    const order = ct.successionOrder(f).map((o) => o.p.id);
    const houses = [...new Set(blood.map((p) => ct.houseOf(p.id) ?? "宗家"))].sort();
    const maxGen = Math.max(1, ...blood.map((p) => gen(p.id)));
    const bar = this.el("div", "court-filters");
    const sel = (label: string, opts: [string, string][], cur: string, on: (v: string) => void): HTMLElement => {
      const l = this.el("label", "court-filter", label);
      const s = this.el("select");
      s.append(new Option("すべて", ""), ...opts.map(([v, t]) => new Option(t, v)));
      s.value = cur;
      s.addEventListener("change", () => { on(s.value); this.royalFilter.page = 0; this.render(); });
      l.append(s);
      return l;
    };
    bar.append(sel("世代", Array.from({ length: maxGen }, (_, i) => [`${i + 1}`, `第${i + 1}世代${i === 0 ? "(劉皓)" : ""}`]), this.royalFilter.gen, (v) => (this.royalFilter.gen = v)),
      sel("家", houses.map((h) => [h, h]), this.royalFilter.house, (v) => (this.royalFilter.house = v)),
      sel("生死", [["alive", "存命"], ["dead", "死去"]], this.royalFilter.alive, (v) => (this.royalFilter.alive = v)));
    box.append(bar);
    const rows = blood.filter((p) => (!this.royalFilter.gen || gen(p.id) === +this.royalFilter.gen) && (!this.royalFilter.house || (ct.houseOf(p.id) ?? "宗家") === this.royalFilter.house)
      && (!this.royalFilter.alive || (this.royalFilter.alive === "dead") === (c.personStatus(p.id) === "dead")))
      .sort((a, b) => gen(a.id) - gen(b.id) || (a.born ?? 0) - (b.born ?? 0));
    const per = 40, page = Math.min(this.royalFilter.page, Math.max(0, Math.ceil(rows.length / per) - 1));
    const K = ["leadership", "war", "intelligence", "politics", "charisma"] as const;
    const nm = (id?: string) => (id ? persons.find((x) => x.id === id)?.name ?? "—" : "—");
    const out = rows.slice(page * per, page * per + per).map((p) => {
      const kids = ct.childrenOf(p.id);
      const rank = order.indexOf(p.id);
      const dead = c.personStatus(p.id) === "dead";
      const name = this.button(p.name, () => { this.focus = p.id; this.selected = p.id; this.render(); }, "court-link");
      return [`${gen(p.id)}`, name, ct.houseOf(p.id) ?? "宗家", `${nm(ct.fatherOf(p.id))}・${nm(ct.motherOf(p.id))}`, ct.spousesOf(p.id).map((x) => x.name).join("・") || "—",
        kids.length ? `${kids.length}人(${kids.slice(0, 3).map((k) => k.name).join("・")}${kids.length > 3 ? "ほか" : ""})` : "—", ct.princes[p.id]?.title ?? (p.title || "—"), dead ? "—" : c.postOf(p.id)?.label ?? "なし",
        K.map((k) => p[k]).join("/"), (p.traits ?? []).join("・") || "—", rank >= 0 && !dead ? `${rank + 1}位` : "—", dead ? "—" : c.placement.locationOf(p.id).label ?? "—", dead ? `死去${p.died ? `(${p.died}年)` : ""}` : "存命"] as (string | HTMLElement)[];
    });
    box.append(this.table(["世代", "名", "家", "父・母", "配偶者", "子女", "王号・称号", "官職", "能力", "固有特性", "継承順位", "所在", "生死"], out, "court-royals"));
    const nav = this.el("div", "court-filters");
    nav.append(this.el("span", "", `${rows.length}人中 ${rows.length ? page * per + 1 : 0}〜${Math.min(rows.length, page * per + per)}人目`));
    if (page > 0) nav.append(this.button("前の40人", () => { this.royalFilter.page = page - 1; this.render(); }));
    if ((page + 1) * per < rows.length) nav.append(this.button("次の40人", () => { this.royalFilter.page = page + 1; this.render(); }));
    box.append(nav, this.el("p", "court-note", "劉皓から数えた世代と、宗家・分家(諸侯王の家)で絞り込めます。全世代を一度には描かず、40人ずつ出します。名前を押すと、その人物を中心にした家系図になります。"));
    return box;
  }

  /** 盛世の記録(Version 69) */
  private goldenList(c: Campaign, f: string): HTMLElement {
    const ct = c.court;
    const list = ct.goldenAges.filter((g) => g.factionId === f);
    const box = this.el("div");
    const st = ct.ageState[f] as { good: number; bad: number } | undefined;
    box.append(this.el("p", "", `文化 ${Math.round(ct.culture[f] ?? 0)}・威信 ${Math.round(ct.prestige[f] ?? 0)}・盛世の条件を満たした月 ${st?.good ?? 0}(36か月続けば盛世。盛世之主なら24か月)`));
    if (!list.length) { box.append(this.el("p", "court-empty", "まだ盛世はありません")); return box; }
    box.append(this.table(["名", "皇帝", "始まり", "終わり", "続いた年", "発生の理由", "国への効果", "主な功績"], list.map((g) => [g.name, g.emperor, g.startDate, g.endDate ?? "(続いている)", `${(g.endYear ?? ct.year()) - g.startYear}年`, g.reason ?? "記録なし", g.effects ?? "記録なし", g.works.join("/")]), "court-emperors"));
    return box;
  }

  private cityCount(c: Campaign, f: string): number {
    return c.cities.filter((k) => k.kind !== "pass" && scenario.cityOwners[k.id] === f).length;
  }

  /** 歴代皇帝の詳細:固有特性の説明・漢の正統・国の補正の実際の値(在位中なら、いまの値) */
  private emperorPanel(c: Campaign, f: string, r: EmperorRecord): HTMLElement {
    const box = this.el("div", "court-emperor-detail");
    // Version 70:劉皓は開国の皇帝として特別に示す(Version 72:廟号を「聖祖」に改めた)
    const founder = r.personId === "vh_liu_hao";
    if (founder) box.append(this.el("p", "court-founder", "漢聖祖宣武皇帝 ― 漢室を再興した開国の皇帝(元号 建武)"));
    box.append(this.el("h4", "", `第${r.gen}代 ${r.name}(${r.type ?? "型なし"}${r.typeLabel ? `・${r.typeLabel}` : ""})`));
    const ul = this.el("ul");
    for (const t of r.traits ?? []) ul.append(this.el("li", "", `${t}${(r.earned ?? []).includes(t) ? "(治世の実績で得た)" : ""}:${TRAITS[t]?.label ?? "(効果表にない)"}`));
    ul.append(this.el("li", "", `${HAN_LEGITIMACY}:${r.legit ? "あり" : "なし"}。${TRAITS[HAN_LEGITIMACY]?.label ?? ""}`));
    box.append(ul);
    if (r.endYear === null) {
      const list = factionTraitEffects(f, Math.floor(c.day), (id) => c.personStatus(id));
      const inc = incomeMult(list);
      const v = [`全軍の戦闘力×${factionMult(list, "armyBattle", 1, LIMITS.battle).toFixed(2)}`, `登用+${Math.round(sumOf(list, "recruit") * 100)}`, `忠誠 毎月+${factionFlat(list, "loyaltyMonthly")}`, `治安 毎月+${factionFlat(list, "orderMonthly")}`,
        `金の収入×${inc.gold.toFixed(2)}`, `兵糧の収入×${inc.grain.toFixed(2)}`, `徴兵の効率×${factionMult(list, "conscript", 1, LIMITS.conscript).toFixed(2)}`, `兵糧の消費×${factionMult(list, "armyFood", LIMITS.armyFood, 1).toFixed(2)}`,
        `外交×${prodOf(list, "amity").toFixed(2)}`, `皇族の伸び×${factionMult(list, "growth", 1, LIMITS.growth).toFixed(2)}`, `反乱×${factionMult(list, "rebellion", LIMITS.rebellion, 1).toFixed(2)}`, `人口の増え方×${factionMult(list, "pop", 1, LIMITS.pop).toFixed(2)}`];
      box.append(this.el("p", "", `いまの国の補正(重なりは上限つき):${v.join("・")}`));
    } else box.append(this.el("p", "", "在位を終えているため、国への補正は止まっています。"));
    // Version 70:基本の記録(廟号・諡号・元号・生没年・即位の年齢・在位・父母・能力値)
    {
      const pp = personById(r.personId);
      const fa = c.court.fatherOf?.(r.personId), mo = c.court.motherOf?.(r.personId);
      const reignY = (r.endYear ?? c.calendar().year) - r.accYear;
      const dl = this.el("dl", "court-stats");
      const rows: [string, string][] = [["廟号・諡号", `${r.templeName ?? "(なし)"}・${r.posthumous ?? (r.endYear === null ? "(在位中)" : "(なし)")}`], ["元号", r.era || "—"],
        ["生没年", `${r.born ?? "?"}〜${r.died ?? (r.endYear === null ? "" : "?")}年`], ["即位の年齢", r.ageAtAccession === undefined || r.ageAtAccession === null ? "記録なし" : `${r.ageAtAccession}歳`],
        ["在位", `${r.accYear}〜${r.endYear ?? ""}年(${reignY}年${r.endYear === null ? "・在位中" : ""})`], ["父・母", `${fa ? personById(fa)?.name ?? "—" : "—"}・${mo ? personById(mo)?.name ?? "—" : "—"}`],
        ["能力値(即位のとき)", r.stats ?? (pp ? `${pp.leadership}/${pp.war}/${pp.intelligence}/${pp.politics}/${pp.charisma}` : "記録なし")],
        ["評価", r.endYear === null ? "在位中" : `${r.score ?? "—"}・${r.grade ?? "—"}`]];
      for (const [k, v] of rows) dl.append(this.el("dt", "", k), this.el("dd", "", v));
      box.append(dl);
    }

    // Version 68:皇帝の個別の記録(軍事・内政・外交・皇室)と、6つの分野の評価。前の版のセーブで無い項目は「記録なし」
    const nr = "記録なし";
    const list = (xs?: string[], n = 15) => (xs === undefined ? nr : xs.length ? xs.slice(0, n).join("・") + (xs.length > n ? `ほか${xs.length - n}` : "") : "なし");
    const num = (v?: number | null) => (v === undefined || v === null ? nr : Math.round(v).toLocaleString("ja-JP"));
    const w = r.works;
    const sec = (title: string, rows: [string, string][]): void => {
      box.append(this.el("h5", "", title));
      const dl = this.el("dl", "court-stats");
      for (const [k, v] of rows) dl.append(this.el("dt", "", k), this.el("dd", "", v));
      box.append(dl);
    };
    sec("軍事の功績", [["領土(即位→終わり)", `${r.citiesStart}→${r.citiesEnd ?? "(在位中)"}都市`], ["新しく得た都市", list(r.conquered)], ["失った都市", list(r.lostList)], ["征服した国", list(r.conqueredStates)],
      ["遠征", r.expeditions === undefined ? nr : Object.entries(r.expeditions).map(([k, n]) => `${k}${n}都市`).join("・") || "なし"], ["会戦の勝利", `${r.wins}勝${r.losses}敗`], ["最大の兵力", num(r.maxTroops)]]);
    sec("内政の功績", [["人口", `${num(r.popStart)}→${num(r.popEnd)}`], ["国庫(金)", `${num(r.goldStart)}→${num(r.goldEnd)}`], ["兵力", `${num(r.troopsStart)}→${num(r.troopsEnd)}`], ["兵糧の備え", num(w?.grain)], ["開いた機関", list(w?.inst)],
      ["人材の登用(新しく出た人材)", w ? `${w.talents}人(能力100以上 ${w.notable}人)` : nr], ["教育の実績", w ? `能力の伸び 計${w.edu}` : nr], ["治安・安定", r.stabilityEnd === null ? "(在位中)" : `皇室の安定 ${r.stabilityEnd}・反乱 ${w ? w.rebellions : nr}`]]);
    // Version 70:主な戦争(王朝年表の在位中の「戦争」「主要都市の攻略」の記事)
    const wars = (c.court.annals[f] ?? []).filter((e) => /戦争|主要都市|攻略|遠征/.test(e.kind) && e.year >= r.accYear && (r.endYear === null || e.year <= r.endYear)).slice(0, 8).map((e) => `${e.year}年 ${e.text}`);
    sec("外交の功績", [["同盟", w ? `${w.alliances}国` : nr], ["属国にした国", list(r.vassalized)], ["交易の協定", w ? `${w.trade}国` : nr], ["主な戦争", wars.length ? wars.join(" / ") : "記録なし"]]);
    sec("皇室", [["皇后", r.empress ?? "なし"], ["妃", list(w?.consorts)], ["皇子", list(w?.children)], ["皇女", list(w?.daughters)], ["皇太子", r.heir ?? "なし"], ["分家(諸侯王)", list(w?.princes)], ["主な重臣", list(w?.ministers)]]);
    // Version 69:治世の基本方針・8分野の評価(在位中は途中の評価)・伝記
    box.append(this.el("p", "", `治世の基本方針:${r.policy ?? "記録なし"}`));
    const ev = r.endYear === null ? c.court.reignInterim(r) : r.areas8 ? { areas: r.areas8, score: r.score ?? 0 } : null;
    if (ev) box.append(this.el("p", "", `8分野の評価${r.endYear === null ? "(途中)" : ""}:${Object.entries(AREA_WEIGHTS).map(([k, w]) => `${k}${ev.areas[k] ?? "—"}(配点${w})`).join("・")} → 総合 ${ev.score}・${r.endYear === null ? `${gradeOf(ev.score)}(点の目安)` : r.grade ?? gradeOf(ev.score)}`));
    else if (r.areas) box.append(this.el("p", "", `6つの分野の評価(前の版):${Object.entries(r.areas).map(([k, v]) => `${k}${v}`).join("・")} → ${r.title}。8分野の評価:記録なし`));
    else box.append(this.el("p", "", r.endYear === null ? "評価:記録なし" : "8分野の評価:記録なし(前の版のセーブ)"));
    if (r.endYear !== null) box.append(this.el("p", "court-bio", r.bio ? `【本紀】${r.bio}` : "伝記:記録なし"));
    return box;
  }

  /** 選んだ人物:年齢・血縁・役目・能力・忠誠 */
  private personPanel(c: Campaign, p: Person): HTMLElement {
    const ct = c.court;
    const box = this.el("div", "court-person");
    const age = ct.age(p);
    box.append(this.el("h4", "", `${p.name}${p.fictional ? "(架空)" : ""}`));
    const dl = this.el("dl", "court-stats");
    const add = (k: string, v: string): void => {
      dl.append(this.el("dt", "", k), this.el("dd", "", v));
    };
    add("年齢", age !== null ? `${age}歳(${ct.stageOf(p)})` : "生年不明");
    add("身分", ct.royalTitle(p) || "—");
    add("君主との血縁", ct.relationToRuler(p));
    // Version 68:宗家・分家(諸侯王の家)と、劉皓からの血統
    const house = ct.houseOf(p.id);
    if (house) add("家", `${house}${ct.princes[p.id] ? `(${ct.princes[p.id].title}・野心${ct.princes[p.id].ambition})` : ""}${ct.descendsFromHao(p.id) ? "・劉皓の直系" : ""}`);
    add("役目", c.postOf(p.id)?.label ?? (ct.isMinor(p) ? "未成年(役目につけない)" : "なし"));
    add("能力", `統${p.leadership} 武${p.war} 知${p.intelligence} 政${p.politics} 魅${p.charisma}`);
    add("忠誠", p.role === "ruler" ? "—" : `${Math.round(c.loyalty.loyalty[p.id] ?? 0)}`);
    add("名声", `${Math.round(c.loyalty.fame[p.id] ?? 0)}`);
    add("確かさ", p.fictional ? "架空" : p.certainty ?? (p.datesUncertain || p.note ? "推定を含む" : "史実確認済み"));
    const cause = ct.causeOf(p.id);
    if (cause) add("死因", `${CAUSE_LABEL[cause.cause]}${cause.text ? `(${cause.text})` : ""}`);
    box.append(dl);
    if (p.id !== this.focus) box.append(this.button("この人物の家系図", () => {
      this.focus = p.id;
      this.render();
    }));
    return box;
  }

  private meter(label: string, v: number, note: string): HTMLElement {
    const row = this.el("div", "court-meter");
    const bar = this.el("span", "court-meter-bar");
    const b = this.el("b");
    b.style.width = `${Math.max(0, Math.min(100, v))}%`;
    b.dataset.level = v >= 70 ? "high" : v >= 40 ? "mid" : "low";
    bar.append(b);
    row.append(this.el("span", "court-meter-label", label), bar, this.el("em", "", String(v)), this.el("small", "", note));
    return row;
  }

  /** 教育(20歳未満の子女):方針・担当・これまでの伸び */
  private eduPanel(c: Campaign, p: Person, mine: boolean): HTMLElement {
    const ct = c.court;
    const box = this.el("div", "court-edu");
    const e = ct.eduOf(p.id);
    box.append(this.el("h4", "", `${p.name}の教育`));
    const tutor = persons.find((x) => x.id === e.tutor);
    const gain = Object.entries(e.gain).filter(([, v]) => (v ?? 0) >= 0.05).map(([k, v]) => `${{ leadership: "統", war: "武", intelligence: "知", politics: "政", charisma: "魅" }[k]}+${(v ?? 0).toFixed(1)}`).join(" ");
    box.append(this.el("p", "court-note", `方針:${EDU_LABEL[e.policy]} / 担当:${tutor?.name ?? "宮中の師(担当なし)"} / これまでの伸び:${gain || "なし"}(1つの能力につき15まで、能力は100まで)`));
    if (mine) {
      const pol = this.el("select", "court-edu-policy");
      for (const [k, v] of Object.entries(EDU_LABEL)) pol.append(new Option(v, k));
      pol.value = e.policy;
      const tu = this.el("select", "court-edu-tutor");
      tu.append(new Option("担当なし", ""));
      for (const x of persons.filter((y) => y.factionId === p.factionId && y.id !== p.id && c.personStatus(y.id) === "active" && !ct.isMinor(y)).sort((a, b) => (c.loyalty.fame[b.id] ?? 0) - (c.loyalty.fame[a.id] ?? 0)).slice(0, 25)) {
        tu.append(new Option(`${x.name}(統${x.leadership} 武${x.war} 知${x.intelligence} 政${x.politics})`, x.id));
      }
      tu.value = e.tutor ?? "";
      const d = this.el("div", "court-line");
      d.append(pol, tu, this.button("教育を決める", () => this.act(ct.setEducation(p.id, pol.value as EduPolicy, tu.value || undefined)), "court-edu-set"));
      box.append(d);
    }
    return box;
  }

  /** プレイヤーの国の操作:婚姻・立太子・冊立・即位・慰撫 */
  private actionsPanel(c: Campaign, f: string, ruler: Person): HTMLElement {
    const ct = c.court;
    const box = this.el("div", "court-actions");
    box.append(this.el("h4", "", "宮廷の操作"));
    const line = (...xs: HTMLElement[]): HTMLElement => {
      const d = this.el("div", "court-line");
      d.append(...xs);
      return d;
    };
    // 妃を迎える:国内の女性か、名家(臣下の一族)の娘
    const kind = this.el("select", "court-kind");
    kind.append(new Option("正室として", "primary"), new Option("側室として", "secondary"));
    if (ct.primaryOf(ruler.id)) kind.value = "secondary";
    const bride = this.el("select", "court-bride");
    bride.setAttribute("aria-label", "迎える相手");
    for (const w of ct.brideCandidates(ruler)) bride.append(new Option(`${w.name}(${ct.age(w) ?? "?"}歳)`, `w:${w.id}`));
    const sponsors = persons.filter((p) => p.factionId === f && p.role !== "ruler" && p.gender !== "female" && !ct.isRoyal(p) && c.personStatus(p.id) === "active")
      .sort((a, b) => (c.loyalty.fame[b.id] ?? 0) - (c.loyalty.fame[a.id] ?? 0)).slice(0, 12);
    for (const s of sponsors) bride.append(new Option(`${s.name}の一族の娘(架空・金300)`, `s:${s.id}`));
    box.append(line(this.el("span", "", "妃を迎える"), bride, kind, this.button("迎える", () => {
      const v = bride.value;
      if (!v) return this.act("相手を選んでください");
      this.act(v.startsWith("w:") ? ct.marry(ruler.id, v.slice(2), kind.value as "primary" | "secondary") : ct.takeNobleConsort(f, v.slice(2), kind.value as "primary" | "secondary"));
    }, "court-marry")));
    // 側室を正室に
    if (!ct.primaryOf(ruler.id) && ct.concubinesOf(ruler.id).length) {
      const s = this.el("select");
      for (const w of ct.concubinesOf(ruler.id)) s.append(new Option(w.name, w.id));
      box.append(line(this.el("span", "", "正室に立てる"), s, this.button("冊立", () => this.act(ct.promote(f, s.value)))));
    }
    // 後継者の指名
    const h = this.el("select", "court-heir");
    for (const o of ct.successionOrder(f).slice(0, 12)) h.append(new Option(`${o.p.name}(${o.reason})`, o.p.id));
    box.append(line(this.el("span", "", "後継者"), h, this.button("指名", () => this.act(ct.designateHeir(f, h.value)), "court-designate")));
    // 即位
    const chk = ct.crownCheck(f);
    if (chk.next) {
      box.append(line(this.el("span", "", `${chk.next === "emperor" ? "皇帝" : "王"}を称する`), this.el("small", "court-note", chk.ok ? "条件を満たしています" : `条件:${chk.missing.join("・")}`), this.button("即位", () => this.act(ct.crown(f)), "court-crown")));
    } else if (chk.missing.length && !/すでに皇帝/.test(chk.missing[0])) {
      // Version 72:皇帝を称せない理由を示す(劉皓の国は「漢皇帝即位」の事件で即位する)
      box.append(line(this.el("span", "", "皇帝を称する"), this.el("small", "court-note", chk.missing.join("・"))));
    }
    // 摂政と親政
    if (ct.isMinor(ruler)) {
      const rs = this.el("select", "court-regent");
      for (const x of ct.regentCandidates(f).slice(0, 10)) rs.append(new Option(`${x.p.name}(${x.reason}・政${x.p.politics})`, x.p.id));
      box.append(line(this.el("span", "", "摂政"), rs, this.button("任命", () => this.act(ct.appointRegent(f, rs.value)), "court-regent-set")));
    } else if (ct.regentOf(f)) {
      box.append(line(this.el("span", "", "親政"), this.el("small", "court-note", `${ruler.name}は成人しました`), this.button("親政を始める", () => this.act(ct.personalRule(f)), "court-personal")));
    }
    box.append(line(this.el("span", "", "宮廷の慰撫"), this.el("small", "court-note", "金1,000で皇室の安定+10"), this.button("恩賞を配る", () => this.act(ct.appease(f)))));
    return box;
  }
}
