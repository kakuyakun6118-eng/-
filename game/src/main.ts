// ゲームの起動。
import { EDU_LABEL, inheritXuandi, LIU_HAO_TRAITS, TYPE_TRAITS } from "./sim/court";
import * as tribute from "./sim/tribute";
import { registerForTest, unregisterForTest, registered, portraitUrl, nightPortraitUrl } from "./palace2d/assets";
import { CAST } from "./palace2d/cast";
import { validateAi, softEffect, styleOf, setChatSampleForTest, chatReply } from "./ui/chat";
import { FEELS, TEMPER_K, romanceView } from "./sim/heart";
import { localReply, intentOf, splitAct } from "./sim/converse";
import { partialReply } from "./ui/chat";
import { armyOpsRules } from "./sim/strategy";
import "./ui/style.css";
import { portraitFor, setPortraitContext } from "./ui/portrait";
import { Game } from "./core/Game";
import { affinity } from "./sim/loyalty";
import { createBattleSetup } from "./sim/battle";
import { autoResolve, estimateWinRate } from "./sim/autoBattle";
import * as virtualTraits from "./sim/virtualTraits";
import { setGameSeed } from "./sim/spoils";
import type { BattleEvent } from "./data/types";
import { credits, loadPortraitPack, persons, portraitOf, portraitVariantList, portraitVariantOf, scenario, setPortraitYear } from "./data";

// 観戦・試験のモード(Version 68):アドレスの「&seed=…」で乱数の種を、ゲームを作る前に決める。
// 「&observe=1」では、全勢力をAIが動かし、読み込み直後の実時間の進行を止める(時間は試験の道具が進める)。同じ種・同じ手順なら同じ結果になる
const seedM = /[#&]seed=([^&]+)/.exec(location.hash);
if (seedM) setGameSeed(decodeURIComponent(seedM[1]));
export const OBSERVE = /[#&]observe=1/.test(location.hash);

const root = document.getElementById("app") as HTMLElement;
(root.querySelector(".scenario") as HTMLElement).textContent = `西暦${scenario.year}年 ${scenario.name}`;

const hint = root.querySelector("#hint") as HTMLElement;
hint.textContent = "地形を読み込んでいます…";

// 公開用の版では、肖像のまとめファイルを先に読む(Version 73)
loadPortraitPack().then(() => Game.create(root))
  .then((game) => {
    // 動作確認用:ブラウザの開発者ツールから __goko.focus(経度, 緯度, 距離) で移動できる
    if (OBSERVE) game.startObserve();
    // 肖像の差分(Version 68):年齢(17歳までは幼年〔Version 69〕・18〜34歳は青年・35〜59歳は壮年・60歳から老年)と、姿(軍団を率いていれば武装、皇帝なら皇帝の姿、即位の前は王の姿)
    setPortraitContext((p) => {
      const c = game.campaign;
      const age = c.court.age(p);
      if (age === null) return null;
      const a = age < 18 ? "child" : age < 35 ? "youth" : age < 60 ? "prime" : "old";
      const battle = c.armies.some((s) => s.army.commanderId === p.id);
      const emperor = /^漢/.test(p.title ?? "") || (p.role === "ruler" && c.court.rankOf(p.factionId) === "emperor");
      return { age: a, dress: battle ? "battle" : emperor ? "emperor" : "king", court: emperor ? "emperor" : "king" };
    });
    // Version 71:年代の差分の肖像は、ゲームの進んだ年で選ぶ。皇帝に即位した人物は、即位のあとの年代の絵
    setPortraitYear((id) => {
      const c = game.campaign;
      const p = persons.find((x) => x.id === id);
      if (p && p.role === "ruler" && c.court.rankOf(p.factionId) === "emperor") return 9999;
      return Math.max(scenario.year, c.calendar().year);
    });
    (window as unknown as { __goko: Game }).__goko = game;
    // 点検用:データ(シナリオ・人物)
    (window as unknown as { __gokoData: unknown }).__gokoData = { scenario, persons };
    (window as unknown as { __gokoAffinity: unknown }).__gokoAffinity = affinity;
    (window as unknown as { __gokoSetup: unknown }).__gokoSetup = (ev: BattleEvent) => createBattleSetup(ev, (id) => game.campaign.stateOf(id)?.army, game["allCities"], (c) => game.campaign.cityState(c));
    (window as unknown as { __gokoAuto: unknown }).__gokoAuto = autoResolve;
    // 点検用(劉裕の北伐):勝率の見積もり(却月陣・特性の効き目を確かめる)
    (window as unknown as { __gokoEstimate: unknown }).__gokoEstimate = estimateWinRate;
    // 点検用(仮想シナリオ):特殊能力の効果の道具
    (window as unknown as { __gokoVirtual: unknown }).__gokoVirtual = virtualTraits;
    (window as unknown as { __gokoSeed: unknown }).__gokoSeed = setGameSeed;
    // 点検用(Version 68):肖像の差分の選び方
    (window as unknown as { __gokoTribute: unknown }).__gokoTribute = tribute;
    (window as unknown as { __gokoEdu: unknown }).__gokoEdu = EDU_LABEL;
    (window as unknown as { __gokoPortrait: unknown }).__gokoPortrait = { portraitVariantOf, portraitVariantList, portraitOf, portraitFor };
    // 点検用(Version 65):宣帝の血統の能力の受け継ぎ
    (window as unknown as { __gokoBlood: unknown }).__gokoBlood = { inheritXuandi, LIU_HAO_TRAITS, TYPE_TRAITS };
    (window as unknown as { __gokoArmyOps: unknown }).__gokoArmyOps = armyOpsRules;
    (window as unknown as { __gokoPalace2D: unknown }).__gokoPalace2D = { registerForTest, unregisterForTest, registered, portraitUrl, nightPortraitUrl, CAST };
    // 点検用(Version 90):心と記憶・AI の返事の確かめ
    (window as unknown as { __gokoRomance: unknown }).__gokoRomance = { validateAi, softEffect, styleOf, setChatSampleForTest, chatReply, FEELS, TEMPER_K, romanceView, localReply, intentOf, splitAct, partialReply };
    // Version 72:操作の案内は出さない(地図を広く見せる)。読み込みに失敗したときだけ、理由を出す
    hint.textContent = "";
  })
  .catch((err) => {
    // 3D表示に対応していない端末などで失敗したとき、理由を画面に出す
    hint.textContent = "3Dマップを表示できませんでした。Safariを最新版にして、もう一度開いてください。";
    console.error(err);
  });

// 「出典」ボタン:使っているデータの出どころを表示する
const creditsPanel = root.querySelector("#credits") as HTMLElement;
const creditsList = creditsPanel.querySelector(".credits-list") as HTMLElement;
for (const c of credits) {
  const item = document.createElement("div");
  item.className = "credits-item";
  const title = document.createElement("h3");
  title.textContent = `${c.title}:${c.source}`;
  const text = document.createElement("p");
  text.textContent = c.text;
  item.append(title, text);
  creditsList.appendChild(item);
}
(root.querySelector("#credits-open") as HTMLElement).addEventListener("click", () => {
  creditsPanel.hidden = false;
});
(root.querySelector("#credits-close") as HTMLElement).addEventListener("click", () => {
  creditsPanel.hidden = true;
});
