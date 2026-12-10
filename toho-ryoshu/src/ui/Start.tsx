import { useEffect, useRef, useState } from 'react';
import { store } from '../core/store';
import type { Player } from '../core/types';
import { createNewGame, type PlayerSetup } from '../systems/newGame';
import { importFromFile, listSlots, readSlot, type SlotId } from '../systems/save/save';
import { Portrait } from './Portrait';
import { SavePanel } from './panels/Misc';

export function Title({ onNew, onStart }: { onNew: () => void; onStart: () => void }) {
  const [cont, setCont] = useState<{ slot: SlotId; summary: string } | null>(null);
  const [err, setErr] = useState('');
  const [saves, setSaves] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    listSlots().then((l) => {
      const order: SlotId[] = ['auto', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'auto_prev'];
      const best = order.map((k) => ({ k, v: l[k] })).filter((x) => x.v && !('error' in x.v)).sort((a, b) => ((b.v as any).savedAt > (a.v as any).savedAt ? 1 : -1))[0];
      if (best) setCont({ slot: best.k, summary: (best.v as any).summary });
      else if (l.auto && 'error' in l.auto) setErr(`オートセーブが読めません（${l.auto.error}）。「ひとつ前」の控えか、書き出したファイルから再開できます。`);
    }).catch(() => setErr('この端末では保存領域が使えません。プライベートブラウズを解除してください。'));
  }, []);
  return (
    <div className="title">
      <div className="title-inner">
        <h1>東方領主<small>― 百花の館 ―</small></h1>
        <div className="title-buttons">
          {cont && <button className="btn gold big" data-testid="continue" onClick={async () => { try { store.load((await readSlot(cont.slot))!); onStart(); } catch (e) { setErr((e as Error).message); } }}>つづきから<small>{cont.summary}</small></button>}
          <button className="btn big" onClick={onNew} data-testid="new-game">はじめから</button>
          <button className="btn" onClick={() => setSaves(true)}>セーブ一覧</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>ファイルから再開</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { store.load(await importFromFile(f)); onStart(); } catch (er) { setErr((er as Error).message); }
          }} />
        </div>
        {err && <p className="error">{err}</p>}
        <p className="dim small">開発版 v0.1.12 ／ 画像は「目録→画像」から読み込めます（画像セットのファイルもそのまま読み込めます）</p>
      </div>
      {saves && <SavePanel onClose={() => setSaves(false)} onLoaded={onStart} />}
    </div>
  );
}

const FACES = ['涼やかな顔立ち', '精悍な顔立ち', '柔和な顔立ち', '日に焼けた顔立ち'];
const HAIRS = ['黒髪の髷', '焦茶の髷', '栗色の髷', '灰色がかった髷'];
const OUTFITS = ['墨色の長袍', '深紅の長袍', '翡翠色の長袍', '紫紺の長袍'];
const CRESTS = ['牡丹', '龍', '鳳凰', '蓮', '雲', '獅子', '月', '鶴'];
const CREST_COLORS = ['#c9a227', '#d64545', '#2e8b74', '#e8e2d6', '#8e6bb3'];

export function CreateHero({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [f, setF] = useState<PlayerSetup>({
    givenName: '', familyName: '', age: 25, face: 0, hair: 0, outfit: 0, territory: '涼州', mansion: '百花の館',
    crest: { symbol: '牡丹', color: '#c9a227' }, ageMode: 'fixed',
  });
  const [err, setErr] = useState('');
  const set = <K extends keyof PlayerSetup>(k: K, v: PlayerSetup[K]) => setF({ ...f, [k]: v });
  const preview: Player = { ...f, birthday: '3-1', pos: { x: 0, y: 0 }, dir: 'down', path: [] };
  const submit = () => {
    const g = f.givenName.trim(), fam = f.familyName.trim();
    if (!g || !fam) return setErr('名前と家名を入力してください');
    if (g.length > 12 || fam.length > 8) return setErr('名前は12文字、家名は8文字までです');
    if (!(f.age >= 18 && f.age <= 60)) return setErr('年齢は18〜60歳で設定してください');
    if (!f.territory.trim() || !f.mansion.trim()) return setErr('領地名と邸宅名を入力してください');
    store.load(createNewGame({ ...f, givenName: g, familyName: fam, territory: f.territory.trim(), mansion: f.mansion.trim() }));
    onDone();
  };
  const choice = (label: string, list: string[], v: number, k: 'face' | 'hair' | 'outfit') => (
    <label>{label}
      <div className="chips">{list.map((x, i) => <button type="button" key={x} className={`chip ${v === i ? 'on' : ''}`} onClick={() => set(k, i)}>{x}</button>)}</div>
    </label>
  );
  return (
    <div className="create">
      <div className="create-preview">
        <Portrait player={preview} expr="normal" />
        <p className="crest-big" style={{ color: f.crest.color }}>{f.crest.symbol}</p>
      </div>
      <form className="create-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h2>領主の設定</h2>
        <div className="row">
          <label>家名<input data-testid="family" value={f.familyName} onChange={(e) => set('familyName', e.target.value)} placeholder="例: 李" /></label>
          <label>名前<input data-testid="given" value={f.givenName} onChange={(e) => set('givenName', e.target.value)} placeholder="例: 天佑" /></label>
          <label>年齢<input type="number" min={18} max={60} value={f.age} onChange={(e) => set('age', Number(e.target.value))} /></label>
        </div>
        {choice('顔', FACES, f.face, 'face')}
        {choice('髪型', HAIRS, f.hair, 'hair')}
        {choice('衣装', OUTFITS, f.outfit, 'outfit')}
        <div className="row">
          <label>領地名<input value={f.territory} onChange={(e) => set('territory', e.target.value)} /></label>
          <label>邸宅名<input value={f.mansion} onChange={(e) => set('mansion', e.target.value)} /></label>
        </div>
        <label>家紋
          <div className="chips">{CRESTS.map((x) => <button type="button" key={x} className={`chip ${f.crest.symbol === x ? 'on' : ''}`} onClick={() => set('crest', { ...f.crest, symbol: x })}>{x}</button>)}</div>
          <div className="chips">{CREST_COLORS.map((c) => <button type="button" key={c} className={`swatch ${f.crest.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={c} onClick={() => set('crest', { ...f.crest, color: c })} />)}</div>
        </label>
        <label>年齢の扱い
          <div className="chips">
            <button type="button" className={`chip ${f.ageMode === 'fixed' ? 'on' : ''}`} onClick={() => set('ageMode', 'fixed')}>年齢固定（永続プレイ）</button>
            <button type="button" className={`chip ${f.ageMode === 'aging' ? 'on' : ''}`} onClick={() => set('ageMode', 'aging')}>年齢進行</button>
          </div>
        </label>
        {err && <p className="error">{err}</p>}
        <div className="row">
          <button type="button" className="btn" onClick={onBack}>戻る</button>
          <button type="submit" className="btn gold" data-testid="start">この領主で始める</button>
        </div>
      </form>
    </div>
  );
}
