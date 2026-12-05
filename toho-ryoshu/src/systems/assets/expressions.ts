// 表情の一覧と、感情・状況から表情を選ぶ規則（第27章・Phase 3 の先行実装）
import type { Character } from '../../core/types';

export type ExprId =
  | 'normal' | 'smile' | 'laugh' | 'shy' | 'sultry' | 'wink' | 'surprise' | 'angry' | 'sad' | 'worried' | 'rapt' | 'sleepy';

export const EXPRESSIONS: { id: ExprId; label: string; hint: string }[] = [
  { id: 'normal', label: '通常', hint: '落ち着いた表情' },
  { id: 'smile', label: '微笑み', hint: '口元だけの穏やかな笑み' },
  { id: 'laugh', label: '笑顔', hint: '歯を見せて楽しそうに笑う' },
  { id: 'shy', label: '照れ', hint: '頬を染める・口元に手を添える' },
  { id: 'sultry', label: '見つめる', hint: '色っぽく見つめる・物憂げ' },
  { id: 'wink', label: 'いたずら', hint: 'ウインク・茶目っ気' },
  { id: 'surprise', label: '驚き', hint: '目を見開く・口を開ける' },
  { id: 'angry', label: '不満', hint: '眉を寄せる・むっとする' },
  { id: 'sad', label: '悲しみ', hint: '目を伏せる・涙ぐむ' },
  { id: 'worried', label: '困惑', hint: '困った顔・切なげ' },
  { id: 'rapt', label: '陶酔', hint: '目を閉じて歌や舞に浸る' },
  { id: 'sleepy', label: '眠そう', hint: '寝起き・疲れ' },
];
export const EXPR_LABEL = Object.fromEntries(EXPRESSIONS.map((e) => [e.id, e.label])) as Record<ExprId, string>;

/** その表情の画像が無いときに代わりに使う表情の順 */
export const EXPR_FALLBACK: Record<ExprId, ExprId[]> = {
  normal: ['smile'],
  smile: ['normal'],
  laugh: ['smile', 'wink', 'normal'],
  shy: ['smile', 'sultry', 'normal'],
  sultry: ['smile', 'shy', 'normal'],
  wink: ['laugh', 'smile', 'normal'],
  surprise: ['normal'],
  angry: ['worried', 'normal'],
  sad: ['worried', 'normal'],
  worried: ['sad', 'normal'],
  rapt: ['sultry', 'smile', 'normal'],
  sleepy: ['worried', 'normal'],
};

/** 仮素材の描画に渡す表情（仮素材は6種類のみ） */
export function placeholderExpr(e: ExprId): 'normal' | 'smile' | 'shy' | 'sad' | 'surprise' | 'sleepy' {
  switch (e) {
    case 'laugh': case 'wink': case 'sultry': return 'smile';
    case 'shy': case 'rapt': return 'shy';
    case 'angry': case 'sad': case 'worried': return 'sad';
    case 'surprise': return 'surprise';
    case 'sleepy': return 'sleepy';
    default: return e === 'smile' ? 'smile' : 'normal';
  }
}

export type ExprContext = 'idle' | 'greet' | 'order' | 'night-visit' | 'thanks';

/**
 * 感情と状況から表情を決める。上から順に強い感情を優先する。
 * 恋愛系の表情（照れ・見つめる）は、ときめき・親密度が高いときだけ選ぶ。
 */
export function expressionFor(c: Character, ctx: ExprContext = 'idle'): ExprId {
  const e = c.emotion;
  const a = c.position.activity;
  const expressive = c.personality.expressiveness;
  if (ctx === 'night-visit' || a === '就寝' || a === '起床') return ctx === 'night-visit' ? 'surprise' : 'sleepy';
  if (e.stress >= 75 || e.happiness <= 20) return 'sad';
  if (e.jealousy >= 70) return 'angry';
  if (e.loneliness >= 70) return 'worried';
  if (e.fatigue >= 80) return 'sleepy';
  if (a === '舞踊の練習' || a === '音楽の練習') return ctx === 'greet' ? 'surprise' : 'rapt';
  if (ctx === 'order') return e.happiness >= 50 ? 'smile' : 'normal';
  if (ctx === 'thanks') return expressive >= 60 ? 'laugh' : 'smile';
  if (e.heartbeat >= 75) return e.intimacy >= 60 && expressive >= 50 ? 'sultry' : 'shy';
  if (e.happiness >= 75 && expressive >= 65) return expressive >= 80 && c.personality.initiative >= 60 ? 'wink' : 'laugh';
  if (e.affection >= 60 || e.happiness >= 55) return 'smile';
  return 'normal';
}
