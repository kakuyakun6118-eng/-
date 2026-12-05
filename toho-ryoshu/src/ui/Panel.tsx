import { useEffect, type ReactNode } from 'react';
import { store } from '../core/store';

/** 全画面のパネル。開いている間はゲーム内の時間を止める */
export function Panel({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    store.setUiPause('panel', true);
    return () => store.setUiPause('panel', false);
  }, []);
  return (
    <div className="overlay" role="dialog" aria-label={title}>
      <div className={`panel ${wide ? 'wide' : ''}`}>
        <header className="panel-head">
          <h2>{title}</h2>
          <button className="close" onClick={onClose} aria-label="閉じる">✕</button>
        </header>
        <div className="panel-body">{children}</div>
      </div>
    </div>
  );
}

export function Bar({ value, color = 'var(--gold)' }: { value: number; color?: string }) {
  return (
    <span className="bar"><span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></span>
  );
}
