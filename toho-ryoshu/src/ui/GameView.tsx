import { useEffect, useState } from 'react';
import { store, useGame } from '../core/store';
import { uiBus } from '../core/uiBus';
import { PhaserGame } from '../game/PhaserGame';
import { writeSlot } from '../systems/save/save';
import { ActionButtons, FullMenu, Hud, Joystick, Minimap, type MenuId } from './Hud';
import { CharacterDetail, CharacterList } from './panels/Characters';
import { ComingSoon, FinancePanel, JournalPanel, MapPanel, SavePanel, SettingsPanel } from './panels/Misc';
import { ImagesPanel } from './panels/Images';
import { StaffPanel } from './panels/Staff';
import { Talk } from './Talk';

type Open = { kind: MenuId | '目録' | '詳細' | '会話'; id?: string } | null;
const SOON: Partial<Record<MenuId, string>> = { 恋愛: 'Phase 3', 邸宅: 'Phase 4', 衣装: 'Phase 3', 宝物庫: 'Phase 3', アルバム: 'Phase 3' };

export function GameView({ onQuit }: { onQuit: () => void }) {
  const s = useGame();
  const [open, setOpen] = useState<Open>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [facility, setFacility] = useState<string | null>(null);

  useEffect(() => uiBus.on((e) => {
    if (e.type === 'talk') setOpen({ kind: '会話', id: e.charId });
    if (e.type === 'toast' || e.type === 'inspect') setToast(e.text);
    if (e.type === 'facility') setFacility(e.facilityId);
  }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2500); return () => clearTimeout(t); }, [toast]);

  // オートセーブ: 60秒ごと・画面を離れた時
  useEffect(() => {
    const save = () => { if (store.state) writeSlot('auto', store.state).catch(() => setToast('オートセーブに失敗しました')); };
    const iv = setInterval(save, 60_000);
    const vis = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', save);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', save); };
  }, []);

  const k = open?.kind;
  if (!s) return null;
  const close = () => setOpen(null);
  return (
    <div className="game">
      <PhaserGame />
      {/* 会話中はノベル画面に集中できるよう操作部品を隠す */}
      {k !== '会話' && (
        <>
          <Hud facility={facility} onMenu={(m) => setOpen({ kind: m })} />
          <Minimap />
          <Joystick />
          <ActionButtons onFacility={() => setOpen({ kind: '地図' })} />
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}

      {k === '目録' && <FullMenu onClose={close} onPick={(m) => setOpen({ kind: m })} />}
      {k === '人物' && <CharacterList onClose={close} onOpen={(id) => setOpen({ kind: '詳細', id })} />}
      {k === '詳細' && <CharacterDetail id={open!.id!} onClose={() => setOpen({ kind: '人物' })} onStaff={() => setOpen({ kind: '人事', id: open!.id })} onImages={() => setOpen({ kind: '画像', id: open!.id })} />}
      {k === '画像' && <ImagesPanel initial={open!.id} onClose={close} />}
      {k === '人事' && <StaffPanel initial={open!.id} onClose={close} />}
      {k === '財産' && <FinancePanel onClose={close} />}
      {k === '日誌' && <JournalPanel onClose={close} />}
      {k === '地図' && <MapPanel onClose={close} />}
      {k === '記録' && <SavePanel onClose={close} />}
      {k === '設定' && <SettingsPanel onClose={close} onSave={() => setOpen({ kind: '記録' })} />}
      {k && SOON[k as MenuId] && <ComingSoon title={k} phase={SOON[k as MenuId]!} onClose={close} />}
      {k === '会話' && <Talk id={open!.id!} onClose={close} />}
 {k !== '会話' && <button className="quit" onClick={async () => { if (store.state) await writeSlot('auto', store.state); onQuit(); }} aria-label="タイトルへ">⌂</button>}
    </div>
  );
}
