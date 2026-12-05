import { useEffect, useState } from 'react';
import { store } from './core/store';
import { loadAssetManifest } from './systems/assets/resolve';
import { loadUserImages } from './systems/assets/userImages';
import { GameView } from './ui/GameView';
import { CreateHero, Title } from './ui/Start';

type Screen = 'title' | 'create' | 'game';

export function App() {
  const [screen, setScreen] = useState<Screen>('title');
  const [ready, setReady] = useState(false);
  useEffect(() => { Promise.all([loadAssetManifest(), loadUserImages()]).finally(() => setReady(true)); }, []);
  if (!ready) return null;
  return (
    <>
      {screen === 'title' && <Title onNew={() => setScreen('create')} onStart={() => setScreen('game')} />}
      {screen === 'create' && <CreateHero onDone={() => setScreen('game')} onBack={() => setScreen('title')} />}
      {screen === 'game' && <GameView onQuit={() => { store.clear(); setScreen('title'); }} />}
      <div className="rotate-hint">iPhone を横向きにしてお楽しみください</div>
    </>
  );
}
