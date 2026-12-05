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
  const [menu, setMenu] = useState<null | 'order' | 'goto'>(null);
  const night = c.position.activity === '就寝';
  const ctx: ExprContext = reply?.ctx ?? (night ? 'night-visit' : 'greet');
  const expr = expressionFor(c, ctx);
  const band = timeBand(s.clock.minute);
  const bg = c.position.facility ? resolveBackground(c.position.facility, band === '夜' || band === '深夜' ? 'night' : 'day') : null;
  const word = orderWord(c);
  const o = c.order;
  const doOrder = (kind: OrderKind, facility?: string) => {
    setReply({ text: giveOrder(s, c, kind, facility), ctx: 'order' });
    setMenu(null);
    store.emit();
  };
  return (
    <div className={`talk ${bg ? 'has-bg' : ''}`} role="dialog" aria-label={`${c.name}との会話`} data-testid="talk">
      <div className={`talk-bg ${bg ? (bg.dim ? 'dim' : '') : 'none'}`} style={bg ? { backgroundImage: `url("${bg.src}")` } : undefined} data-testid="talk-bg" />
      <div className="talk-veil" />
      <Portrait c={c} className="talk-portrait" expr={expr} />
      <span className="expr-tag" data-testid="talk-expr">{EXPR_LABEL[expr]}</span>
      <div className="talk-box">
        <div className="talk-name">
          <b>{c.name}</b>
          <small>{c.legalStatus}{c.statusOrnament ? `（${c.statusOrnament.material}の首輪）` : ''}・{c.relationship.stage}・好感度 {Math.round(c.emotion.affection)}</small>
        </div>
        <p className="talk-line" data-testid="talk-line">「{reply?.text ?? greet}」</p>
        {o && <p className="dim small" data-testid="talk-order">いまの{word}: {o.kind === 'goto' ? `${FACILITY_BY_ID[o.facility!]?.name}へ行け` : ORDER_LABEL[o.kind]}</p>}
        {menu === 'order' && (
          <div className="talk-sub" data-testid="order-menu">
            {(['follow', 'wait', 'work', 'rest', 'tea'] as OrderKind[]).map((k) => (
              <button key={k} className="chip" onClick={() => doOrder(k)} data-testid={`order-${k}`}>{ORDER_LABEL[k]}</button>
            ))}
            <button className="chip" onClick={() => setMenu('goto')} data-testid="order-goto">〜へ行け</button>
            {o && <button className="chip" onClick={() => { setReply({ text: cancelOrder(s, c), ctx: 'order' }); setMenu(null); store.emit(); }} data-testid="order-cancel">{word}を解く</button>}
          </div>
        )}
        {menu === 'goto' && (
          <div className="talk-sub">
            {FACILITIES.filter((f) => f.id !== 'pond').map((f) => <button key={f.id} className="chip" onClick={() => doOrder('goto', f.id)}>{f.name}</button>)}
          </div>
        )}
        <div className="talk-actions">
          <button className={`btn ${isSlave(c) ? 'order' : ''}`} onClick={() => setMenu(menu ? null : 'order')} data-testid="talk-order-btn">{word}する</button>
          <button className="btn" onClick={() => { setReply({ text: thanks(c), ctx: 'thanks' }); }} data-testid="talk-thanks">ねぎらう</button>
        </div>
        <div className="talk-input">
          <input disabled placeholder="自由入力会話は次の版（Phase 2）で実装します" />
          <button className="btn" onClick={onClose} data-testid="talk-close">会話を終える</button>
        </div>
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
