import { useEffect, useRef, useState } from 'react';
import { input, store, useGame } from '../core/store';
import type { GameState } from '../core/types';
import { FACILITY_BY_ID, MAP_H, MAP_W, TILE } from '../data/estate';
import { estateGrid, T } from '../systems/estate/grid';
import { hasAnyRealArt } from '../systems/assets/resolve';
import { calendar, formatDate, formatTime, season, timeBand } from '../systems/time/clock';

export type MenuId = '人物' | '恋愛' | '人事' | '邸宅' | '財産' | '衣装' | '宝物庫' | '日誌' | 'アルバム' | '地図' | '画像' | '設定' | '記録';
const PRIMARY: MenuId[] = ['人物', '人事', '財産', '日誌', '地図', '記録'];
export const ALL_MENUS: MenuId[] = ['人物', '恋愛', '人事', '邸宅', '財産', '衣装', '宝物庫', '日誌', 'アルバム', '地図', '画像', '設定', '記録'];

export function Hud({ onMenu, facility }: { onMenu: (m: MenuId | '目録') => void; facility: string | null }) {
  const s = useGame()!;
  const [bell, setBell] = useState(false);
  const speeds: GameState['clock']['speed'][] = [0, 1, 4, 16];
  const cal = calendar(s.clock.day);
  return (
    <>
      <div className="hud-top">
        <div className="hud-tl">
          <span className="crest" style={{ color: s.player.crest.color }}>{s.player.crest.symbol.slice(0, 1)}</span>
          <div className="hud-time">
            <b>{s.player.familyName} {s.player.givenName}</b>
            <small data-testid="clock" title={formatDate(s.clock.day)}>{cal.month}月{cal.date}日（{season(s.clock.day)}）{timeBand(s.clock.minute)} {formatTime(s.clock.minute)}</small>
          </div>
          <div className="speed">
            {speeds.map((sp) => (
              <button key={sp} className={s.clock.speed === sp ? 'on' : ''} aria-label={sp === 0 ? '時間停止' : `${sp}倍速`} data-testid={`speed-${sp}`}
                onClick={() => { s.clock.speed = sp; store.emit(); }}>{sp === 0 ? '❚❚' : sp === 1 ? '▶' : sp === 4 ? '×4' : '×16'}</button>
            ))}
          </div>
        </div>
        <nav className="hud-menu">
          {PRIMARY.map((m) => <button key={m} onClick={() => onMenu(m)} data-testid={`menu-${m}`}>{m}</button>)}
          <button onClick={() => onMenu('目録')} className="more" data-testid="menu-more">目録</button>
        </nav>
        <div className="hud-tr">
          <div className="gold" data-testid="gold">金貨 {Math.floor(s.finance.gold).toLocaleString()}</div>
          <button className="bell" onClick={() => setBell(!bell)} aria-label="通知">✉{s.notices.length ? <i>{Math.min(9, s.notices.length)}</i> : null}</button>
          {bell && (
            <div className="notices">
              {s.notices.length ? [...s.notices].reverse().map((n) => <p key={n.id}><time>{formatTime(n.minute)}</time>{n.text}</p>) : <p className="dim">通知はありません</p>}
              {s.notices.length > 0 && <button className="btn ghost" onClick={() => { s.notices = []; store.emit(); setBell(false); }}>既読にする</button>}
            </div>
          )}
        </div>
      </div>
      <div className="place" data-testid="place">{facility ? FACILITY_BY_ID[facility]?.name : '庭の小道'}</div>
      {!hasAnyRealArt() && <div className="ph-global">仮素材で表示中</div>}
      {store.paused && <div className="paused-badge">時間停止中</div>}
    </>
  );
}

export function FullMenu({ onPick, onClose }: { onPick: (m: MenuId) => void; onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="full-menu" onClick={(e) => e.stopPropagation()}>
        {ALL_MENUS.map((m) => <button key={m} onClick={() => onPick(m)} data-testid={`full-${m}`}>{m}</button>)}
      </div>
    </div>
  );
}

/** 仮想ジョイスティック（左下） */
export function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);
  const R = 46;
  const move = (e: React.PointerEvent) => {
    if (active.current !== e.pointerId) return;
    const r = base.current!.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    setKnob({ x: dx, y: dy });
    input.joyX = dx / R;
    input.joyY = dy / R;
  };
  const end = (e: React.PointerEvent) => {
    if (active.current !== e.pointerId) return;
    active.current = null;
    setKnob({ x: 0, y: 0 });
    input.joyX = 0;
    input.joyY = 0;
  };
  return (
    <div className="joystick" ref={base} data-testid="joystick"
      onPointerDown={(e) => { active.current = e.pointerId; base.current!.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className="knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

/** 右下の操作ボタン */
export function ActionButtons({ onFacility }: { onFacility: () => void }) {
  return (
    <div className="actions">
      <button className="act main" onClick={() => { input.talkRequested = true; }} data-testid="btn-talk">話す</button>
      <button className="act" onClick={() => { input.inspectRequested = true; }}>調べる</button>
      <button className="act" onClick={onFacility}>施設</button>
      <div className="zoom">
        <button onClick={() => (window as any).__scene?.zoomBy(1.15)} aria-label="拡大">＋</button>
        <button onClick={() => (window as any).__scene?.zoomBy(0.87)} aria-label="縮小">−</button>
      </div>
    </div>
  );
}

/** ミニマップ（タップでその施設へ高速移動） */
export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(true);
  const S = 1.6;
  useEffect(() => {
    if (!open) return;
    const g = estateGrid();
    const cv = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    cv.width = MAP_W * S * ratio; cv.height = MAP_H * S * ratio;
    const ctx = cv.getContext('2d')!;
    ctx.scale(ratio, ratio);
    const bg = document.createElement('canvas');
    bg.width = MAP_W; bg.height = MAP_H;
    const b = bg.getContext('2d')!;
    const col: Record<number, string> = { [T.Grass]: '#3f5f30', [T.Stone]: '#7d776b', [T.Wood]: '#6a4028', [T.Marble]: '#cfc8b8', [T.Wall]: '#5c1418', [T.Door]: '#c9a227', [T.Water]: '#2f6f86', [T.Furniture]: '#3a2a20', [T.Gate]: '#c9a227', [T.Tatami]: '#b9b27a' };
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { b.fillStyle = col[g.tiles[y * MAP_W + x]] ?? '#000'; b.fillRect(x, y, 1, 1); }
    let raf = 0, last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 300) return;
      last = t;
      const s = store.state;
      if (!s) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bg, 0, 0, MAP_W * S, MAP_H * S);
      ctx.fillStyle = '#ff8fb0';
      for (const id of s.order) { const p = s.characters[id].position.tile; ctx.fillRect(p.x * S - 1, p.y * S - 1, 2.5, 2.5); }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc((s.player.pos.x / TILE) * S, (s.player.pos.y / TILE) * S, 3, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c9a227'; ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open]);
  if (!open) return <button className="minimap-toggle" onClick={() => setOpen(true)}>地図</button>;
  return (
    <div className="minimap">
      <canvas ref={ref} style={{ width: MAP_W * S, height: MAP_H * S }} data-testid="minimap"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const tx = Math.floor((e.clientX - r.left) / S), ty = Math.floor((e.clientY - r.top) / S);
          const f = estateGrid().facilityAt(tx, ty);
          if (f && f.id !== 'pond') input.fastTravelTo = f.id;
        }} />
      <button className="mm-close" onClick={() => setOpen(false)} aria-label="地図を隠す">−</button>
    </div>
  );
}
