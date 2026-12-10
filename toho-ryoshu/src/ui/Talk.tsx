import { useEffect, useRef, useState } from 'react';
import { store, useGame } from '../core/store';
import type { Character, GameState } from '../core/types';
import { FACILITIES, FACILITY_BY_ID } from '../data/estate';
import type { OrderKind } from '../core/types';
import { EXPR_LABEL, expressionFor, type ExprContext, type ExprId } from '../systems/assets/expressions';
import { respond } from '../systems/talk/engine';
import { AI_ERROR, aiReady, aiReply, type Turn } from '../systems/talk/ai';
import { checkLocalCrash, ensureLocal, loadLocal, localReady, localRephrase, localStatus } from '../systems/talk/local';
import { resolveBackground } from '../systems/assets/resolve';
import { useUserImages } from '../systems/assets/userImages';
import { ORDER_LABEL, cancelOrder, giveOrder, isSlave, orderWord } from '../systems/orders/orders';
import { remember } from '../systems/journal';
import { drawnBackground, type Light } from '../game/backgrounds';
import { timeBand } from '../systems/time/clock';
import { Portrait } from './Portrait';

/** 話しかけた時の最初の一言：その日初めてなら人物固有の口調例、以後は今していることに沿った一言 */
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
  const [reply, setReply] = useState<{ text: string; ctx: ExprContext; expr?: ExprId } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [menu, setMenu] = useState<null | 'order' | 'goto' | 'log' | 'topics'>(null);
  const night = c.position.activity === '就寝';
  const ctx: ExprContext = reply?.ctx ?? (night ? 'night-visit' : 'greet');
  const expr = reply?.expr ?? expressionFor(c, ctx);
  const light = lightOf(s.clock.minute);
  const user = c.position.facility ? resolveBackground(c.position.facility, light === 'night' ? 'night' : 'day') : null;
  const bg = user ?? { src: drawnBackground(c.position.facility, light), dim: false };
  const word = orderWord(c);
  const o = c.order;
  const say = (text: string, ctx: ExprContext) => { setLog((l) => [...l, `ご主人様：${ctx === 'thanks' ? 'いつもご苦労だな。' : '（' + word + '）'}`, `${c.name}：「${text}」`]); setReply({ text, ctx }); };
  const doOrder = (kind: OrderKind, facility?: string) => { say(giveOrder(s, c, kind, facility), 'order'); setMenu(null); store.emit(); };
  const place = c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name : '庭';
  // 自由入力：変換中の Enter では送らない・連続送信を防ぐ
  const [text, setText] = useState('');
  const composing = useRef(false);
  const lastSend = useRef({ t: '', at: 0 });
  const send = (raw?: string) => {
    const t = (raw ?? text).trim().slice(0, 100);
    if (!t || waiting) return;
    const now = Date.now();
    if (lastSend.current.t === t && now - lastSend.current.at < 800) return;
    lastSend.current = { t, at: now };
    // 感情・好感度・記憶の変化は、AIを使う場合もオフラインエンジンで計算する
    const r = respond(s, c, t);
    setText(''); setMenu(null);
    store.emit();
    const finish = (line: string, ex: ExprId | undefined, note: string | null) => {
      if (ex === 'sultry' && c.legalStatus === '奴隷') ex = 'shy';
      turns.current = [...turns.current, { role: 'user' as const, text: t }, { role: 'assistant' as const, text: line }].slice(-12);
      setLog((l) => [...l, `ご主人様：${t}`, `${c.name}：「${line}」`]);
      setReply({ text: line, ctx: 'greet', expr: ex });
      setAiNote(note);
      setWaiting(false);
    };
    // 内蔵AI：オフラインの返事を下書きにして、言い回しだけを直す
    const viaLocal = (note: string | null) => {
      if (!localReady()) {
        const st = localStatus();
        finish(r.text, r.expr, note ?? (loadLocal().enabled && st.state === 'loading' ? `内蔵AIを準備中です（${Math.round(st.progress * 100)}%）。それまではオフラインで返事します` : null));
        return;
      }
      setWaiting(true);
      setReply({ text: '……', ctx: 'greet', expr: reply?.expr });
      void localRephrase(c, t, r.text).then((o) => finish(o.text, r.expr, note));
    };
    if (!aiReady()) { viaLocal(null); return; }
    // AI会話（中継サーバー）：返事が来るまで考え中の表示。失敗したら内蔵AIかオフラインの返事を使う
    setWaiting(true);
    setReply({ text: '……', ctx: 'greet', expr: reply?.expr });
    void aiReply(s, c, t, turns.current).then((a) => {
      if ('text' in a) finish(a.text, a.expr, null);
      else viaLocal(`AIに届かなかったため、${localReady() ? "内蔵AI" : "オフライン"}で返事しました（${AI_ERROR[a.error] ?? a.error}）`);
    });
  };
  const [waiting, setWaiting] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const turns = useRef<Turn[]>([]);
  // 内蔵AIを有効にしていれば、会話を開いた時に準備を始める（2回目からは端末の保存分を読む）
  useEffect(() => { checkLocalCrash(); if (loadLocal().enabled) void ensureLocal(); }, []);
  // iPhone でキーボードが開いたら、見えている高さに会話画面を合わせる
  const [vh, setVh] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setVh(vv.height < window.innerHeight - 80 ? vv.height : null);
    vv.addEventListener('resize', on);
    return () => vv.removeEventListener('resize', on);
  }, []);
  return (
    <div className={`vn ${vh ? 'kb' : ''}`} role="dialog" aria-label={`${c.name}との会話`} data-testid="talk" style={vh ? { height: vh, bottom: 'auto' } : undefined}>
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
      {menu === 'topics' && (
        <div className="vn-pop" data-testid="talk-topics">
          <b>話題の例</b>
          {['元気か？', '今日も綺麗だな', '好きな食べ物は？', '一緒に散歩しよう', '故郷はどこだ？', '夢はあるか？', 'いつもありがとう', '無理するなよ'].map((t) => <button key={t} onClick={() => send(t)}>{t}</button>)}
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
          <p data-testid="talk-line" className={waiting ? 'thinking' : ''}>「{reply?.text ?? greet}」</p>
          {aiNote && <p className="vn-ai-note" data-testid="talk-ai-note">{aiNote}</p>}
          {o && <p className="vn-order" data-testid="talk-order">いまの{word}: {o.kind === 'goto' ? `${FACILITY_BY_ID[o.facility!]?.name}へ行け` : ORDER_LABEL[o.kind]}</p>}
        </div>
        <form className="vn-input" onSubmit={(e) => { e.preventDefault(); if (!composing.current && !waiting) send(); }}>
          <button type="button" className="vn-topics" onClick={() => setMenu(menu === 'topics' ? null : 'topics')} aria-label="話題の例" data-testid="talk-topics-btn">話題</button>
          <input value={text} maxLength={100} placeholder={`${c.name}に話しかける`} enterKeyHint="send" data-testid="talk-input" aria-label="話しかける言葉"
            onChange={(e) => setText(e.target.value)}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onBlur={() => window.scrollTo(0, 0)} />
          <button type="submit" disabled={!text.trim() || waiting} data-testid="talk-send">話す</button>
        </form>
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
