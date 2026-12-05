import { useEffect, useState } from 'react';
import { store, useGame } from '../core/store';
import type { Character, GameState } from '../core/types';
import { FACILITIES, FACILITY_BY_ID } from '../data/estate';
import type { OrderKind } from '../core/types';
import { EXPR_LABEL, expressionFor, type ExprContext } from '../systems/assets/expressions';
import { resolveBackground } from '../systems/assets/resolve';
import { useUserImages } from '../systems/assets/userImages';
import { ORDER_LABEL, cancelOrder, giveOrder, isSlave, orderWord } from '../systems/orders/orders';
import { remember } from '../systems/journal';
import { drawnBackground, type Light } from '../game/backgrounds';
import { timeBand } from '../systems/time/clock';
import { Portrait } from './Portrait';

/**
 * Phase 1 の簡易な挨拶。自由入力会話は Phase 2 で実装する。
 * ここでは人物固有の口調例と、今していることに沿った一言だけを返す。
 */
export function greeting(s: GameState, c: Character): string {
  const met = c.memory.shortTerm.some((m) => m.kind === '挨拶' && m.day === s.clock.day);
  if (!met) return c.sampleLine;
  const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name : '庭';
  const band = timeBand(s.clock.minute);
  switch (c.position.activity) {
    case '職務': return `ご主人様、ただいま${place}にて務めを果たしております。何かございましたら、お申し付けくださいませ。`;
    case '食事': return 'ご主人様、お見苦しいところを失礼いたしました。ただいま食事をいただいております。';
    case '就寝': case '起床': return '……ご主人様？ このような刻限にお越しくださるとは。いかがなさいましたか。';
    case '入浴': return 'ご主人様、湯をいただいてまいるところでございます。後ほど、改めてご挨拶に伺います。';
    case '舞踊の練習': return 'ご主人様、ご覧になっておいででしたか。まだ稽古の途中でございますので、少々お恥ずかしゅうございます。';
    case '音楽の練習': return 'ご主人様、新しい調べを練習しておりました。仕上がりましたら、ぜひお聴きいただきとう存じます。';
    case '散歩': return `ご主人様、${band}の${place}は風が心地ようございます。ご一緒できて嬉しく存じます。`;
    case '読書': return 'ご主人様、少しばかり書物を読んでおりました。お声がけいただき、光栄に存じます。';
    default: return 'ご主人様、お声をかけていただけるだけで、嬉しゅうございます。';
  }
}

const lightOf = (minute: number): Light => {
  const h = minute / 60;
  if (h < 5 || h >= 19.5) return 'night';
  if (h < 7) return 'dawn';
  if (h >= 17) return 'evening';
  return 'day';
};

export function Talk({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useGame()!;
  const c = s.characters[id];
  useUserImages();
  useEffect(() => {
    store.setUiPause('talk', true);
    return () => store.setUiPause('talk', false);
  }, []);
  // 開いた瞬間の台詞を固定する
  const greet = useLine(s, c);
  const [reply, setReply] = useState<{ text: string; ctx: ExprContext } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [menu, setMenu] = useState<null | 'order' | 'goto' | 'log'>(null);
  const night = c.position.activity === '就寝';
  const ctx: ExprContext = reply?.ctx ?? (night ? 'night-visit' : 'greet');
  const expr = expressionFor(c, ctx);
  const light = lightOf(s.clock.minute);
  const user = c.position.facility ? resolveBackground(c.position.facility, light === 'night' ? 'night' : 'day') : null;
  const bg = user ?? { src: drawnBackground(c.position.facility, light), dim: false };
  const word = orderWord(c);
  const o = c.order;
  const say = (text: string, ctx: ExprContext) => { setLog((l) => [...l, `ご主人様：${ctx === 'thanks' ? 'いつもご苦労だな。' : '（' + word + '）'}`, `${c.name}：「${text}」`]); setReply({ text, ctx }); };
  const doOrder = (kind: OrderKind, facility?: string) => { say(giveOrder(s, c, kind, facility), 'order'); setMenu(null); store.emit(); };
  const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name : '庭';
  return (
    <div className="vn" role="dialog" aria-label={`${c.name}との会話`} data-testid="talk">
      <div className={`vn-bg ${bg.dim ? 'dim' : ''}`} style={{ backgroundImage: `url("${bg.src}")` }} data-testid="talk-bg" data-user-bg={user ? '1' : '0'} />
      <Portrait c={c} className="talk-portrait vn-portrait" expr={expr} />
      <div className="vn-place">{place}<small>{EXPR_LABEL[expr]}</small><span className="sr" data-testid="talk-expr">{EXPR_LABEL[expr]}</span></div>

      <nav className="vn-menu" aria-label="会話メニュー">
        <button onClick={() => setMenu(menu === 'order' || menu === 'goto' ? null : 'order')} data-testid="talk-order-btn" className={isSlave(c) ? 'slave' : ''}>
          <span>{word}する</span><i aria-hidden>{isSlave(c) ? '⛓' : '☞'}</i>
        </button>
        <button onClick={() => say(thanks(c), 'thanks')} data-testid="talk-thanks"><span>ねぎらう</span><i aria-hidden>❀</i></button>
        <button onClick={() => setMenu(menu === 'log' ? null : 'log')} data-testid="talk-log-btn"><span>会話ログ</span><i aria-hidden>☰</i></button>
        <button onClick={onClose} data-testid="talk-close"><span>会話を終える</span><i aria-hidden>✕</i></button>
      </nav>

      {menu === 'order' && (
        <div className="vn-pop" data-testid="order-menu">
          <b>{c.name}への{word}</b>
          {(['follow', 'wait', 'work', 'rest', 'tea'] as OrderKind[]).map((k) => (
            <button key={k} onClick={() => doOrder(k)} data-testid={`order-${k}`}>{ORDER_LABEL[k]}</button>
          ))}
          <button onClick={() => setMenu('goto')} data-testid="order-goto">〜へ行け</button>
          {o && <button onClick={() => { say(cancelOrder(s, c), 'order'); setMenu(null); store.emit(); }} data-testid="order-cancel">{word}を解く</button>}
        </div>
      )}
      {menu === 'goto' && (
        <div className="vn-pop wide">
          <b>どこへ行かせますか</b>
          <div className="vn-pop-grid">{FACILITIES.filter((f) => f.id !== 'pond').map((f) => <button key={f.id} onClick={() => doOrder('goto', f.id)}>{f.name}</button>)}</div>
        </div>
      )}
      {menu === 'log' && (
        <div className="vn-pop wide log" data-testid="talk-log">
          <b>会話ログ</b>
          <p>{c.name}：「{greet}」</p>
          {log.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      )}

      <div className="vn-box">
        <div className="vn-name">
          <b>{c.name}</b>
          <small>{c.legalStatus}{c.statusOrnament ? `・${c.statusOrnament.material}の首輪` : ''}・{c.relationship.stage}・好感度 {Math.round(c.emotion.affection)}</small>
        </div>
        <div className="vn-text">
          <p data-testid="talk-line">「{reply?.text ?? greet}」</p>
          {o && <p className="vn-order" data-testid="talk-order">いまの{word}: {o.kind === 'goto' ? `${FACILITY_BY_ID[o.facility!]?.name}へ行け` : ORDER_LABEL[o.kind]}</p>}
        </div>
        <i className="vn-corner tl" /><i className="vn-corner tr" /><i className="vn-corner bl" /><i className="vn-corner br" />
      </div>
    </div>
  );
}

/** ねぎらいへの返事（感情は変えない。Phase 2 の会話エンジンで好感度などへの反映を入れる） */
function thanks(c: Character) {
  return c.legalStatus === '奴隷'
    ? 'もったいないお言葉でございます、ご主人様。これからも誠心誠意お仕えいたします。'
    : 'ご主人様にそうおっしゃっていただけるなんて……光栄に存じます。';
}

const lines = new Map<string, string>();
function useLine(s: GameState, c: Character) {
  const key = `${c.id}:${s.clock.day}:${Math.floor(s.clock.minute / 30)}`;
  if (!lines.has(key)) {
    lines.set(key, greeting(s, c));
    remember(s, c, '挨拶', 'ご主人様からお声をかけていただいた', 20);
  }
  return lines.get(key)!;
}
