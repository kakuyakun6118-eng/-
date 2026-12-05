import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { EstateScene } from './EstateScene';

/** Phaser の描画領域。ゲーム状態は store にあるので、この部品は描画の器だけ */
export function PhaserGame() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current!,
      backgroundColor: '#0b0608',
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      render: { antialias: false, pixelArt: true, powerPreference: 'low-power' },
      fps: { target: 60, min: 30 },
      input: { activePointers: 3 },
      scene: [EstateScene],
      banner: false,
    });
    (window as unknown as { __game: Phaser.Game }).__game = game;
    // 画面が隠れている間は描画を止めて電池を節約
    const vis = () => (document.hidden ? game.loop.sleep() : game.loop.wake());
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      game.destroy(true);
    };
  }, []);
  return <div ref={ref} className="phaser-root" data-testid="map" />;
}
