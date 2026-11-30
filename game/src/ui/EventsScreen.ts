// 歴史イベントの一覧(Version 40)。年表とは別に、事件を探し、発動の条件を確かめ、条件がそろえば発動できる。
// 発動すると、従来の事件の画面(3つの選択肢と予想される影響)が開き、選んだ結果がゲームに反映される。
import { ledgerPerson, scenario } from "../data";
import type { Campaign } from "../sim/Campaign";
import { CATEGORY_LABEL, categoriesOf, CAUSE_LABEL, DEVIATION_LABEL, LIST_STATE_LABEL, STATE7_LABEL, type HistEventDef } from "../sim/history";
import { CHRON_KINDS } from "../sim/chronicle";
import { AGENTS, AGENT_ASSIST, AGENT_STATE_LABEL } from "../sim/historyAgents";
import { DATA_EVENT_META } from "../sim/historyData";

export interface EventsActions {
  campaign: () => Campaign;
  /** 発動のあと:事件の画面を出す */
  onFired: () => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const MODE_LABEL = { normal: "歴史改変", historic: "史実重視", free: "自由歴史", virtual: "完全仮想" } as const;

export class EventsScreen {
  private selected: string | null = null;

  constructor(private readonly root: HTMLElement, private readonly actions: EventsActions) {
    (root.querySelector(".events-close") as HTMLElement).addEventListener("click", () => (this.root.hidden = true));
    (root.querySelector(".ev-filter") as HTMLSelectElement).addEventListener("change", () => this.render());
    // 表示の切り替え(Version 69):歴史イベントの一覧 / 天下の歴史(史実との比較・6つの判定・各国の建国と滅亡)
    (root.querySelector(".ev-view") as HTMLSelectElement | null)?.addEventListener("change", () => this.render());
  }

  open(filter?: string): void {
    this.root.hidden = false;
    const view = this.root.querySelector(".ev-view") as HTMLSelectElement | null;
    if (view) view.value = filter ?? "list";
    this.render();
  }

  private factionName(f: string | undefined): string {
    return scenario.factions.find((x) => x.id === f)?.name ?? "—";
  }

  private render(): void {
    const c = this.actions.campaign();
    const h = c.history;
    const filter = (this.root.querySelector(".ev-filter") as HTMLSelectElement).value;
    const view = (this.root.querySelector(".ev-view") as HTMLSelectElement | null)?.value ?? "list";
    (this.root.querySelector(".ev-filter") as HTMLSelectElement).hidden = view !== "list";
    if (view === "world" || view.startsWith("dev-") || view.startsWith("s7-")) return this.renderWorld(view);
    if (view === "agents") return this.renderAgents();
    if (view === "chron") return this.renderChron();
    if (view === "worldat") return this.renderWorldAt();
    if (view === "states") return this.renderStates();
    const rows = h.defs.map((d) => ({ d, st: h.listState(d), cats: categoriesOf(d) }));
    const shown = rows.filter(({ d, st, cats }) =>
      filter === "all" ? true
        : filter === "mine" ? h.involves(d)
          : filter === "military" || filter === "politics" || filter === "diplomacy" || filter === "founding" ? cats.includes(filter)
            : filter === "occurred" ? st.state === "occurred" || st.state === "past"
              : st.state === filter);
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${shown.length}件 / 全${rows.length}件(発動可能 ${rows.filter((r) => r.st.can).length}件)`;
    (this.root.querySelector(".ev-mode") as HTMLElement).textContent = `歴史の流れ:${MODE_LABEL[c.historyMode]}${c.playerFactionId === null ? "・観賞・編集モード" : ""}`;
    if (!shown.some((r) => r.d.id === this.selected)) this.selected = shown[0]?.d.id ?? null;
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["イベント名", "史実年月", "関係国家", "関係人物", "種類", "状態", ""]) head.append(el("th", "", t));
    table.append(head);
    for (const { d, st, cats } of shown) {
      const tr = el("tr", `ev-row ev-${st.state}`);
      tr.dataset.id = d.id;
      tr.setAttribute("aria-selected", String(d.id === this.selected));
      const roles = d.roles(h.ctx());
      tr.append(
        el("td", "ev-name", d.name),
        el("td", "", `${d.year}年${d.month}月`),
        el("td", "", Object.keys(d.choices).map((r) => this.factionName(roles[r])).join("・")),
        el("td", "", d.persons.slice(0, 3).map((id) => ledgerPerson(id)?.name ?? id).join("・")),
        el("td", "", cats.map((x) => CATEGORY_LABEL[x]).join("・")),
        el("td", "ev-state", LIST_STATE_LABEL[st.state]),
      );
      const td = el("td");
      if (st.can) {
        const b = el("button", "ev-fire-mini", "発動");
        b.type = "button";
        b.addEventListener("click", (e) => { e.stopPropagation(); this.fire(d); });
        td.append(b);
      }
      tr.append(td);
      tr.addEventListener("click", () => { this.selected = d.id; this.render(); });
      table.append(tr);
    }
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(table);
    this.renderDetail();
  }

  private renderDetail(): void {
    const box = this.root.querySelector(".ev-detail") as HTMLElement;
    const c = this.actions.campaign();
    const h = c.history;
    const d = h.defs.find((x) => x.id === this.selected);
    if (!d) return void box.replaceChildren(el("p", "", "事件を選んでください"));
    const st = h.listState(d);
    const rec = h.records[d.id];
    const parts: HTMLElement[] = [
      el("h3", "", d.name),
      el("p", "ev-meta", `史実:${d.year}年${d.month}月・${d.place.name} / いま:${c.dateText()} / 状態:${LIST_STATE_LABEL[st.state]}${rec.manual ? "(一覧から発動)" : ""}`),
      el("p", "", d.background),
      el("p", "ev-history", `史実:${d.history}`),
    ];
    // 発動の条件(満たしているか・理由)
    const conds = st.conds.length ? st.conds : h.conditions(d);
    const ul = el("ul", "ev-conds");
    for (const x of conds) {
      const li = el("li", x.ok ? "ok" : x.info ? "info" : "ng", `${x.ok ? "○" : x.info ? "△" : "×"} ${x.label}${x.ok ? "" : `:${x.why ?? ""}`}`);
      ul.append(li);
    }
    parts.push(el("h4", "", "発動の条件"), ul);
    if (conds.some((x) => x.info && !x.ok)) parts.push(el("p", "ev-note", "△は参考:主要人物がいなくても、代わりの人物(代替指揮官など)で前提条件を満たせば発動できる"));
    // 選択肢と予想される効果
    for (const [role, list] of Object.entries(d.choices)) {
      const roles = d.roles(h.ctx());
      parts.push(el("h4", "", `${this.factionName(roles[role])}(${role})の選択肢`));
      const ol = el("ul", "ev-choices");
      for (const ch of list) ol.append(el("li", "", `【${{ historic: "史実どおり", alt: "合理的な別案", bold: "大胆な改変" }[ch.kind]}】${ch.label}:予想される効果 — ${ch.preview}`));
      parts.push(ol);
    }
    if (rec.result) parts.push(el("p", "ev-result", `結果:${rec.result}`));
    const dv = h.deviation(d);
    parts.push(el("p", "ev-result", `判定(天下の歴史):${DEVIATION_LABEL[dv.kind]} — ${dv.why}${DATA_EVENT_META[d.id]?.diff ? `。ゲームでの扱い:${DATA_EVENT_META[d.id]!.diff}` : ""}`));
    parts.push(el("p", "ev-sources", `史料:${d.sources.join("、")}`));
    const fire = el("button", "ev-fire", st.can ? "イベント発動" : "発動できません");
    fire.type = "button";
    fire.disabled = !st.can;
    fire.addEventListener("click", () => this.fire(d));
    parts.push(fire);
    if (!st.can && st.reasons.length) parts.push(el("p", "ev-why", `理由:${st.reasons.join(" / ")}`));
    const msg = el("p", "ev-message");
    parts.push(msg);
    box.replaceChildren(...parts);
  }

  /**
   * 天下の歴史(Version 69):史実の事件ごとに、史実・ゲームの中の出来事・判定(6つの区分)・理由を並べる。
   * 楚・漢の王朝年代記とは別に、世界全体の歴史を見る
   */
  private renderWorld(filter: string): void {
    const c = this.actions.campaign();
    const h = c.history;
    const want = filter.startsWith("dev-") ? filter.slice(4) : null;
    const want7 = filter.startsWith("s7-") ? filter.slice(3) : null;
    const rows = h.defs.filter((d) => !d.virtual).map((d) => ({ d, dev: h.deviation(d), s7: h.state7(d), rec: h.records[d.id] })).filter((r) => (!want || r.dev.kind === want) && (!want7 || r.s7.state === want7));
    const all = h.defs.filter((d) => !d.virtual).map((d) => h.state7(d));
    const count = (k: string) => all.filter((x) => x.state === k).length;
    const cause = (k: string) => all.filter((x) => x.cause === k && x.state !== "before" && x.state !== "onTime").length;
    // Version 70:7つの状態と、起きなかった・変わった原因(楚・漢の介入/ほかの国のAI/実装の不足)を分けて数える
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${rows.length}件 / 史実の事件 全${all.length}件(${Object.entries(STATE7_LABEL).map(([k, v]) => `${v}${count(k)}`).join("・")})・原因:${Object.entries(CAUSE_LABEL).map(([k, v]) => `${v}${cause(k)}`).join("・")}`;
    (this.root.querySelector(".ev-mode") as HTMLElement).textContent = `歴史の流れ:${MODE_LABEL[c.historyMode]}・いま ${c.dateText()}`;
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["年月", "事件", "種類", "判定", "状態(7区分)", "史実", "ゲームの中", "理由"]) head.append(el("th", "", t));
    table.append(head);
    for (const { d, dev, s7, rec } of rows) {
      const tr = el("tr", `ev-row ev-dev-${dev.kind}`);
      tr.setAttribute("aria-selected", String(d.id === this.selected));
      const meta = DATA_EVENT_META[d.id];
      tr.append(el("td", "", `${d.year}年${d.month}月`), el("td", "ev-name", d.name), el("td", "", meta?.kind ?? categoriesOf(d).map((x) => CATEGORY_LABEL[x]).join("・")),
        el("td", "ev-state", DEVIATION_LABEL[dev.kind]), el("td", `ev-s7 ev-s7-${s7.state}`, `${STATE7_LABEL[s7.state]}${s7.cause ? `(${CAUSE_LABEL[s7.cause]})` : ""}`), el("td", "", d.history), el("td", "", rec.result ? `${rec.date ?? ""} ${rec.result}` : dev.kind === "scheduled" ? "(まだ)" : "—"),
        el("td", "", `${dev.why}${meta?.diff ? `(扱い:${meta.diff})` : ""}`));
      tr.addEventListener("click", () => { this.selected = d.id; this.renderDetail(); });
      table.append(tr);
    }
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(table);
    this.renderDetail();
  }

  /** 歴史の人物の目標(Version 70):史実の重要人物ごとの、歴史的目標・年代・いまの状態・いる国。補助の内容も出す */
  private renderAgents(): void {
    const c = this.actions.campaign();
    const ag = c.history.agents;
    const a = AGENT_ASSIST[c.historyMode];
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${AGENTS.length}人`;
    (this.root.querySelector(".ev-mode") as HTMLElement).textContent = `歴史の流れ:${MODE_LABEL[c.historyMode]}・補助:${a ? `重み×${a.priority}・軍備の増強${a.buildUp ? "あり" : "なし"}・登用${a.recruit}人/月・停戦して集中${a.diplomacy ? "あり" : "なし"}・建国の判断${a.found ? "あり" : "なし"}` : "なし(完全仮想)"}`;
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["人物", "歴史的目標", "年代", "状態", "国・理由"]) head.append(el("th", "", t));
    table.append(head);
    for (const d of AGENTS) {
      const st = ag.status[d.person];
      const tr = el("tr", `ev-row ev-agent-${st?.state ?? "waiting"}`);
      const fname = st?.faction ? scenario.factions.find((f) => f.id === st.faction)?.name ?? "" : "";
      tr.append(el("td", "ev-name", ledgerPerson(d.person)?.name ?? d.person), el("td", "", d.goal), el("td", "", `${d.from}〜${d.to}年`),
        el("td", "ev-state", AGENT_STATE_LABEL[st?.state ?? "waiting"]), el("td", "", `${fname ? fname + ":" : ""}${st?.why ?? `${d.from}年から`}`));
      table.append(tr);
    }
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(table);
    (this.root.querySelector(".ev-detail") as HTMLElement).replaceChildren(el("p", "", "史実の重要人物は、生きていて、目標の年代にあり、楚・漢に仕えていない・捕らわれていないとき、いる国のAIが目標(活動地域の都市・宣戦の相手・建国)に向けて動きます。死んだ人物を生き返らせたり、都市を事件で奪ったり、滅んだ国を理由なく生き返らせたりはしません。補助の内容は src/data/rules/historicalPersonGoals.json にあります。"));
  }

  private chronKind = "all";
  private worldYear: number | null = null;
  /** 歴史年表(Version 70):史実どおりの事件(史実)と、ゲームの中の出来事(仮想)を分けて示す。種類で絞り込める */
  private renderChron(): void {
    const c = this.actions.campaign();
    const all = c.chronicle.entries;
    const list = all.filter((e) => this.chronKind === "all" || e.kind === this.chronKind).slice(-400).reverse();
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${list.length}件 / 全${all.length}件(史実${all.filter((e) => e.historic).length}・仮想${all.filter((e) => !e.historic).length})`;
    const sel = document.createElement("select");
    sel.className = "chron-kind";
    sel.setAttribute("aria-label", "年表の種類");
    for (const k of ["all", ...CHRON_KINDS]) { const o = document.createElement("option"); o.value = k; o.textContent = k === "all" ? "すべての種類" : k; o.selected = k === this.chronKind; sel.append(o); }
    sel.addEventListener("change", () => { this.chronKind = sel.value; this.render(); });
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["年月", "種類", "区分", "出来事"]) head.append(el("th", "", t));
    table.append(head);
    for (const e of list) {
      const tr = el("tr", e.historic ? "chron-row-hist" : "chron-row-virt");
      tr.append(el("td", "", e.date), el("td", "", e.kind), el("td", e.historic ? "chron-hist" : "chron-virt", e.historic ? "史実" : "仮想"), el("td", "", e.text));
      table.append(tr);
    }
    const wrap = el("div");
    wrap.append(sel, table);
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(wrap);
    (this.root.querySelector(".ev-detail") as HTMLElement).replaceChildren(el("p", "", "「史実」は史実の事件が史実に近い形で起きたもの、「仮想」はゲームの中の出来事(楚・漢の王朝・ほかの国のAI・災害など)です。楚・漢によって消えた史実の事件の理由は「7つの状態:歴史改変により消滅」で見られます。"));
  }
  /** 任意の年の世界情勢(Version 70):年ごとの差分の記録から、その年の国・君主・都市の数・都を作り直す */
  private renderWorldAt(): void {
    const c = this.actions.campaign();
    const y0 = scenario.year, y1 = c.calendar().year;
    const y = Math.max(y0, Math.min(y1, this.worldYear ?? y1));
    const inp = document.createElement("input");
    inp.type = "number"; inp.min = String(y0); inp.max = String(y1); inp.value = String(y); inp.className = "world-year";
    inp.setAttribute("aria-label", "年");
    inp.addEventListener("change", () => { this.worldYear = Number(inp.value) || y1; this.render(); });
    const w = c.chronicle.worldAt(y);
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${y}年:${w.facs.length}国`;
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["国", "君主", "都市", "都"]) head.append(el("th", "", t));
    table.append(head);
    for (const f of w.facs) { const tr = el("tr"); tr.append(el("td", "ev-name", f.name), el("td", "", f.ruler), el("td", "", String(f.cities)), el("td", "", f.capital)); table.append(tr); }
    const wrap = el("div");
    wrap.append(el("span", "", `年(${y0}〜${y1}):`), inp, table);
    if (!w.facs.length) wrap.append(el("p", "court-empty", "この年の記録はまだありません(世界情勢は毎年1月に記録します)"));
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(wrap);
    (this.root.querySelector(".ev-detail") as HTMLElement).replaceChildren(el("p", "", "毎年1月の国・君主・都市の数・都と、都市の持ち主の変わったところだけを記録し(差分の記録)、その年の情勢を作り直しています。長いプレイでもセーブが大きくなりすぎないようにしています。"));
  }

  /** 各国の建国・滅亡(Version 69):シナリオの国と、ゲームの中で生まれた国 */
  private renderStates(): void {
    const c = this.actions.campaign();
    const y0 = scenario.year;
    const yearOf = (day: number) => y0 + Math.floor((day + ((scenario.startMonth ?? 1) - 1) * 30) / 360);
    const rows = scenario.factions.filter((f) => !f.passive).map((f) => {
      const fall = c.fallInfo(f.id);
      const alive = !fall && c.cities.some((k) => scenario.cityOwners[k.id] === f.id);
      return [f.name, f.founded ? `${yearOf(f.founded.day)}年(${scenario.factions.find((g) => g.id === f.founded!.from)?.name ?? "—"}から)` : `${y0}年以前`, fall ? `${yearOf(fall.day)}年${fall.by ? `(${scenario.factions.find((g) => g.id === fall.by)?.name ?? fall.by}による)` : ""}` : alive ? "存続" : "都市なし", c.rulerOf(f.id)?.name ?? "—"];
    });
    (this.root.querySelector(".ev-count") as HTMLElement).textContent = `${rows.length}国`;
    const table = el("table", "ev-table");
    const head = el("tr");
    for (const t of ["国", "建国", "滅亡", "いまの君主"]) head.append(el("th", "", t));
    table.append(head);
    for (const r of rows) { const tr = el("tr"); for (const x of r) tr.append(el("td", "", x)); table.append(tr); }
    (this.root.querySelector(".ev-list") as HTMLElement).replaceChildren(table);
    (this.root.querySelector(".ev-detail") as HTMLElement).replaceChildren(el("p", "", "シナリオの開始の国と、ゲームの中で建った国の、建国と滅亡の年です(滅亡は戦い・併合・君主の捕縛による)。"));
  }

  private fire(d: HistEventDef): void {
    const h = this.actions.campaign().history;
    const r = h.fire(d.id);
    this.selected = d.id;
    this.render();
    (this.root.querySelector(".ev-message") as HTMLElement).textContent = r;
    if (h.queue.length) {
      this.root.hidden = true;
      this.actions.onFired();
    }
  }
}
