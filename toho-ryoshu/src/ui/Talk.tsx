import { useEffect } from 'react';
import { store, useGame } from '../core/store';
import type { Character, GameState } from '../core/types';
import { FACILITY_BY_ID } from '../data/estate';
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
  useEffect(() => {
    store.setUiPause('talk', true);
    return () => store.setUiPause('talk', false);
  }, []);
  // 開いた瞬間の台詞を固定する
  const line = useLine(s, c);
  return (
    <div className="talk" role="dialog" aria-label={`${c.name}との会話`} data-testid="talk">
      <Portrait c={c} className="talk-portrait" expr={c.emotion.heartbeat > 65 ? 'shy' : 'smile'} />
      <div className="talk-box">
        <div className="talk-name"><b>{c.name}</b><small>{c.relationship.stage}・好感度 {Math.round(c.emotion.affection)}</small></div>
        <p className="talk-line" data-testid="talk-line">「{line}」</p>
        <div className="talk-input">
          <input disabled placeholder="自由入力会話は次の版（Phase 2）で実装します" />
          <button className="btn" onClick={onClose} data-testid="talk-close">会話を終える</button>
        </div>
      </div>
    </div>
  );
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
