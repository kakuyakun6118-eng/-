// メニュー画面。セーブとロード(オートセーブ + 手動3つ)、書き出しと読み込み、ゲームの設定をまとめる。
import { strategyRules } from "../sim/strategy";
import { scenario } from "../data";
import type { SaveRecord, SaveStore } from "../core/saveStore";
import type { GameSettings, SaveData } from "../sim/save";

export const AUTO_SLOT = "auto";
const SLOTS: { id: string; name: string }[] = [
  { id: AUTO_SLOT, name: "オートセーブ" },
  { id: "slot1", name: "セーブ1" },
  { id: "slot2", name: "セーブ2" },
  { id: "slot3", name: "セーブ3" },
];

export interface SaveMenuActions {
  /** いまの状態を、セーブデータとして作る */
  buildSave(): SaveData;
  /** セーブデータを読み込んで、ゲームの状態を戻す。失敗したら例外を投げる */
  applySave(data: unknown): void;
  settings(): GameSettings;
  changeSettings(change: Partial<GameSettings>): void;
  /** 開発用:敵AIの判断ログと、行動の集計 */
  aiLog?(): { date: string; text: string }[];
  aiSummary?(): string;
  /** 実機テスト用:FPSの表示を切り替える */
  setFps?(on: boolean): void;
  /** 勢力の一覧(地図つき)を開く */
  openFactionSelect?(): void;
  /** 音楽(Version 41) */
  bgm?: { state(): { volume: number; muted: boolean; scene: string | null; locked: boolean }; setVolume(v: number): void; setMuted(m: boolean): void; label(scene: string | null): string };
}

/** 難易度の札(画面に出す4段階)。効果の数字は strategyAi.json にあり、ここには名前と一言だけを書く */
const DIFFICULTY_CARDS: { id: "easy" | "normal" | "hard" | "veryHard"; name: string; seal: string; lead: string }[] = [
  { id: "easy", name: "易しい", seal: "易", lead: "初心者向け。敵は慎重で、攻めてくることが少ない。" },
  { id: "normal", name: "普通", seal: "中", lead: "標準。敵は、優位なときに攻めてくる。" },
  { id: "hard", name: "難しい", seal: "難", lead: "敵は積極的に兵を集め、領土を広げ、補給に戻る。" },
  { id: "veryHard", name: "最高難度", seal: "極", lead: "敵は最も速く判断し、わずかな優位でも攻め、迎撃と外交も最も積極的。" },
];

export class SaveMenu {
  private readonly q: <T extends HTMLElement = HTMLElement>(sel: string) => T;

  constructor(private readonly root: HTMLElement, private readonly store: SaveStore, private readonly actions: SaveMenuActions) {
    this.q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
    this.q("#menu-close").addEventListener("click", () => this.close());

    // 開発用の表示(ふだんは隠す。チェックを入れると、敵AIの判断ログを出す)
    this.q<HTMLInputElement>("#menu-dev").addEventListener("change", (e) => {
      const on = (e.target as HTMLInputElement).checked;
      try { localStorage.setItem("goko-dev", on ? "1" : ""); } catch { /* 保存できなくても表示はする */ }
      this.renderDev(on);
    });

    this.q<HTMLInputElement>("#menu-fps").addEventListener("change", (e) => actions.setFps?.((e.target as HTMLInputElement).checked));
    this.q<HTMLInputElement>("#menu-bgm-volume").addEventListener("input", (e) => { actions.bgm?.setVolume(Number((e.target as HTMLInputElement).value)); this.syncBgm(); });
    this.q<HTMLInputElement>("#menu-bgm-mute").addEventListener("change", (e) => { actions.bgm?.setMuted((e.target as HTMLInputElement).checked); this.syncBgm(); });

    // 設定
    const faction = this.q<HTMLSelectElement>("#menu-faction");
    faction.replaceChildren(new Option("観賞・編集モード(操作する勢力なし)", ""), ...scenario.factions.map((f) => new Option(f.name, f.id)));
    // ゲームの途中で操作する勢力を変えるときは、確かめてから(Version 41)
    const confirmBox = this.q("#menu-faction-confirm");
    const nameOf = (id: string | null): string => (id ? scenario.factions.find((f) => f.id === id)?.name ?? id : "観賞・編集モード");
    faction.addEventListener("change", () => {
      const now = actions.settings().playerFactionId;
      const next = faction.value || null;
      if (next === now) return void (confirmBox.hidden = true);
      this.q(".menu-faction-q").textContent = `操作する勢力を「${nameOf(now)}」から「${nameOf(next)}」に変えますか?(進行はそのまま続きます。元の勢力はAIが動かします)`;
      confirmBox.hidden = false;
    });
    this.q(".menu-faction-yes").addEventListener("click", () => {
      confirmBox.hidden = true;
      actions.changeSettings({ playerFactionId: faction.value || null });
      this.say(`操作する勢力を「${nameOf(faction.value || null)}」にしました`);
    });
    this.q(".menu-faction-no").addEventListener("click", () => {
      confirmBox.hidden = true;
      faction.value = actions.settings().playerFactionId ?? "";
    });
    this.q("#menu-faction-pick").addEventListener("click", () => {
      this.close();
      actions.openFactionSelect?.();
    });
    // 難易度:4枚の札から選ぶ。説明の数字は、実際に使っている設定(strategyAi.json)から作る
    const difficulty = this.q("#menu-difficulty");
    difficulty.replaceChildren(
      ...DIFFICULTY_CARDS.map((d) => {
        const p = strategyRules.profiles[d.id];
        const card = document.createElement("button");
        card.type = "button";
        card.className = "difficulty-card";
        card.dataset.value = d.id;
        card.setAttribute("role", "radio");
        const seal = document.createElement("span");
        seal.className = "seal";
        seal.textContent = d.seal;
        const name = document.createElement("strong");
        name.textContent = d.name;
        const lead = document.createElement("span");
        lead.className = "difficulty-lead";
        lead.textContent = d.lead;
        const detail = document.createElement("span");
        detail.className = "difficulty-detail";
        detail.textContent = `敵は${p.interval}日ごとに判断し、兵力が相手の約${p.attackRatio}倍あれば攻める。徴兵は1回${p.recruitPerTurn}人${p.extraArmies ? "、軍団が1つ多い" : ""}。`;
        card.append(seal, name, lead, detail);
        card.addEventListener("click", () => {
          actions.changeSettings({ difficulty: d.id });
          this.syncDifficulty(d.id);
        });
        return card;
      }),
    );
    for (const b of this.root.querySelectorAll<HTMLElement>(".history-choice button")) {
      b.addEventListener("click", () => {
        actions.changeSettings({ historyMode: b.dataset.mode as GameSettings["historyMode"] });
        this.syncHistory(b.dataset.mode as GameSettings["historyMode"]);
      });
    }
    for (const b of this.root.querySelectorAll<HTMLElement>(".palace-choice button")) {
      b.addEventListener("click", () => {
        actions.changeSettings({ palaceScope: b.dataset.scope as GameSettings["palaceScope"] });
        this.syncPalace(b.dataset.scope as GameSettings["palaceScope"]);
      });
    }
    for (const b of this.root.querySelectorAll<HTMLElement>(".romance-choice button")) {
      b.addEventListener("click", () => {
        actions.changeSettings({ romanceNumbers: b.dataset.num === "1" });
        this.syncRomance(b.dataset.num === "1");
      });
    }
    for (const b of this.root.querySelectorAll<HTMLElement>(".fall-choice:not(.history-choice):not(.palace-choice):not(.romance-choice) button")) {
      b.addEventListener("click", () => {
        actions.changeSettings({ onFall: b.dataset.value as GameSettings["onFall"] });
        this.syncFall(b.dataset.value as GameSettings["onFall"]);
      });
    }
    const opacity = this.q<HTMLInputElement>("#menu-opacity");
    opacity.addEventListener("input", () => actions.changeSettings({ territoryOpacity: Number(opacity.value) }));

    // 書き出しと読み込み
    const text = this.q<HTMLTextAreaElement>("#menu-json");
    this.q("#menu-export").addEventListener("click", () => {
      text.value = JSON.stringify(actions.buildSave());
      text.select();
      // コピーは、できる環境でだけ行う(できなくても、欄から手でコピーできる)
      navigator.clipboard?.writeText(text.value).then(
        () => this.say("セーブデータを書き出して、コピーしました"),
        () => this.say("セーブデータを書き出しました。欄の文字をコピーして保管してください"),
      );
      if (!navigator.clipboard) this.say("セーブデータを書き出しました。欄の文字をコピーして保管してください");
    });
    this.q("#menu-import").addEventListener("click", () => this.importText(text.value));
    this.q<HTMLInputElement>("#menu-file").addEventListener("change", (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => this.importText(String(reader.result));
      reader.readAsText(file);
    });
  }

  private say(message: string, bad = false): void {
    const el = this.q("#menu-message");
    el.textContent = message;
    el.dataset.bad = String(bad);
  }

  private importText(textValue: string): void {
    if (!textValue.trim()) return this.say("読み込むセーブデータを、欄に貼り付けてください", true);
    let parsed: unknown;
    try {
      parsed = JSON.parse(textValue);
    } catch {
      return this.say("読み込めませんでした:セーブデータの文字が途中で切れているか、別の文字が混ざっています", true);
    }
    try {
      this.actions.applySave(parsed);
      this.close();
    } catch (err) {
      this.say(`読み込めませんでした:${err instanceof Error ? err.message : "形式が正しくありません"}`, true);
    }
  }

  async open(): Promise<void> {
    const s = this.actions.settings();
    // 勢力の一覧は、滅亡・建国で変わるので、開くたびに作り直す
    const fsel = this.q<HTMLSelectElement>("#menu-faction");
    fsel.replaceChildren(new Option("観賞・編集モード(操作する勢力なし)", ""), ...scenario.factions.filter((f) => !f.fallen || f.id === s.playerFactionId).map((f) => new Option(f.name, f.id)));
    fsel.value = s.playerFactionId ?? "";
    this.q("#menu-faction-confirm").hidden = true;
    this.syncDifficulty(s.difficulty);
    this.syncFall(s.onFall ?? "gameover");
    this.syncHistory(s.historyMode ?? "historic");
    this.syncPalace(s.palaceScope ?? "han");
    this.syncRomance(!!s.romanceNumbers);
    this.q<HTMLInputElement>("#menu-opacity").value = String(s.territoryOpacity);
    let dev = false;
    try { dev = localStorage.getItem("goko-dev") === "1"; } catch { /* 読めなければ隠す */ }
    this.q<HTMLInputElement>("#menu-dev").checked = dev;
    try { this.q<HTMLInputElement>("#menu-fps").checked = localStorage.getItem("goko-fps") === "1"; } catch { /* 読めなければ切る */ }
    this.renderDev(dev);
    this.syncBgm();
    this.say("");
    this.root.hidden = false;
    await this.refresh();
  }

  /** 開発用:敵AIの判断ログ(新しい順に80件) */
  private renderDev(on: boolean): void {
    const panel = this.q("#menu-dev-panel");
    panel.hidden = !on;
    if (!on) return;
    this.q(".dev-summary").textContent = this.actions.aiSummary?.() ?? "";
    const list = this.q(".dev-log");
    list.replaceChildren(...(this.actions.aiLog?.() ?? []).slice(-80).reverse().map((l) => {
      const li = document.createElement("li");
      li.textContent = `${l.date} ${l.text}`;
      return li;
    }));
  }

  private syncRomance(on: boolean): void {
    for (const b of this.root.querySelectorAll<HTMLElement>(".romance-choice button")) b.setAttribute("aria-pressed", String((b.dataset.num === "1") === on));
  }

  private syncPalace(value: GameSettings["palaceScope"]): void {
    for (const b of this.root.querySelectorAll<HTMLElement>(".palace-choice button")) b.setAttribute("aria-pressed", String(b.dataset.scope === value));
  }

  private syncFall(value: GameSettings["onFall"]): void {
    for (const b of this.root.querySelectorAll<HTMLElement>(".fall-choice:not(.history-choice):not(.palace-choice):not(.romance-choice) button")) b.setAttribute("aria-pressed", String(b.dataset.value === value));
  }

  private syncHistory(value: GameSettings["historyMode"]): void {
    for (const b of this.root.querySelectorAll<HTMLElement>(".history-choice button")) b.setAttribute("aria-pressed", String(b.dataset.mode === value));
  }

  /** 選んでいる難易度の札に、朱印と金の枠を付ける(古いセーブの「非常に易しい」は「易しい」として示す) */
  private syncDifficulty(value: GameSettings["difficulty"]): void {
    const shown = value === "veryEasy" ? "easy" : value;
    for (const card of this.root.querySelectorAll<HTMLElement>(".difficulty-card")) {
      card.setAttribute("aria-checked", String(card.dataset.value === shown));
    }
  }

  close(): void {
    this.root.hidden = true;
  }

  /** スロットの一覧を書き直す */
  private async refresh(): Promise<void> {
    const records = new Map<string, SaveRecord>((await this.store.list()).map((r) => [r.slot, r]));
    this.q("#menu-storage").textContent = this.store.persistent
      ? "保存先:この端末のブラウザ(IndexedDB)"
      : "この環境では端末に保存できません。ページを閉じると消えるので、「書き出す」で保管してください";
    const list = this.q("#menu-slots");
    list.replaceChildren();
    for (const slot of SLOTS) {
      const record = records.get(slot.id);
      const row = document.createElement("div");
      row.className = "menu-slot";
      const info = document.createElement("div");
      info.className = "menu-slot-info";
      const name = document.createElement("strong");
      name.textContent = slot.name;
      const meta = document.createElement("span");
      if (record) {
        const d = record.data;
        const when = new Date(d.savedAt);
        const pad = (n: number): string => String(n).padStart(2, "0");
        meta.textContent =
          `${d.summary.date}(${d.summary.season})・${d.summary.playerFaction}・` +
          `${when.getFullYear()}/${when.getMonth() + 1}/${when.getDate()} ${pad(when.getHours())}:${pad(when.getMinutes())} 保存`;
      } else {
        meta.textContent = "データなし";
      }
      info.append(name, meta);
      row.appendChild(info);
      const button = (label: string, run: () => Promise<void>, enabled = true): void => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.disabled = !enabled;
        b.addEventListener("click", () => {
          run().catch((err) => this.say(`失敗しました:${err instanceof Error ? err.message : err}`, true));
        });
        row.appendChild(b);
      };
      if (slot.id !== AUTO_SLOT) {
        button("セーブ", async () => {
          await this.store.put(slot.id, this.actions.buildSave());
          await this.refresh();
          this.say(`${slot.name}に保存しました`);
        });
      }
      button("ロード", async () => {
        const r = await this.store.get(slot.id);
        if (!r) return;
        this.actions.applySave(r.data);
        this.close();
      }, !!record);
      button("削除", async () => {
        await this.store.remove(slot.id);
        await this.refresh();
        this.say(`${slot.name}を削除しました`);
      }, !!record);
      list.appendChild(row);
    }
  }

  /** 音楽の設定の表示を、いまの状態に合わせる */
  private syncBgm(): void {
    const b = this.actions.bgm;
    if (!b) return;
    const st = b.state();
    this.q<HTMLInputElement>("#menu-bgm-volume").value = String(st.volume);
    this.q<HTMLInputElement>("#menu-bgm-mute").checked = st.muted;
    this.q("#menu-bgm-state").textContent = st.locked ? "画面を一度タップすると鳴り始めます" : st.muted ? "消音中" : `再生中:${b.label(st.scene)}`;
  }
}
