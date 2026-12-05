// 主人からの命令・指示。奴隷身分の女性は「命令」として必ず従い、それ以外の女性は「指示」として引き受ける。
// 対象は職務と行動（ついて来る・待つ・行く・働く・休む・茶を運ぶ）だけ。恋愛・好感度・関係段階は一切変えない。
import type { Character, GameState, Order, OrderKind } from '../../core/types';
import { FACILITY_BY_ID } from '../../data/estate';
import { addJournal } from '../journal';
import { absoluteMinute } from '../time/clock';

export const ORDER_LABEL: Record<OrderKind, string> = {
  follow: 'ついて来い', wait: 'ここで待て', goto: '〜へ行け', work: '仕事に戻れ', rest: '休んでよい', tea: '茶を持て',
};
const DURATION: Record<OrderKind, number> = { follow: 180, wait: 120, goto: 180, work: 180, rest: 180, tea: 60 };

export const isSlave = (c: Character) => c.legalStatus === '奴隷';
/** 呼び方: 奴隷身分には「命令」、それ以外には「指示」 */
export const orderWord = (c: Character) => (isSlave(c) ? '命令' : '指示');

export function activeOrder(s: GameState, c: Character): Order | null {
  const o = c.order;
  if (!o) return null;
  if (absoluteMinute(s.clock.day, s.clock.minute) >= o.until) { c.order = null; return null; }
  return o;
}

/** 命令を出す。戻り値は女性の返答（最上級敬語） */
export function giveOrder(s: GameState, c: Character, kind: OrderKind, facility?: string): string {
  const now = absoluteMinute(s.clock.day, s.clock.minute);
  c.order = { kind, facility, issuedAt: now, until: now + DURATION[kind], stage: 0 };
  // 今の行動を打ち切って、次の更新で命令に沿って動く
  c.position.waitUntil = now;
  if (c.position.path.length) c.position.path = c.position.path.slice(0, 1);
  if (kind === 'wait') c.position.path = c.position.path.slice(0, 1);
  const where = facility ? FACILITY_BY_ID[facility]?.name ?? '' : '';
  addJournal(s, `${c.name}に${orderWord(c)}「${kind === 'goto' ? `${where}へ行け` : ORDER_LABEL[kind]}」`, orderWord(c));
  return reply(c, kind, where);
}

export function cancelOrder(s: GameState, c: Character): string {
  c.order = null;
  c.position.waitUntil = absoluteMinute(s.clock.day, s.clock.minute);
  return isSlave(c) ? 'かしこまりました、ご主人様。元の務めに戻らせていただきます。' : '承知いたしました、ご主人様。いつもの務めに戻ります。';
}

function reply(c: Character, kind: OrderKind, where: string) {
  const s = isSlave(c);
  const yes = s ? 'かしこまりました、ご主人様。仰せのままに。' : '承知いたしました、ご主人様。';
  switch (kind) {
    case 'follow': return `${yes}おそばにお供させていただきます。`;
    case 'wait': return `${yes}こちらにてお待ち申し上げます。`;
    case 'goto': return `${yes}${where}へ参ります。`;
    case 'work': return `${yes}ただちに務めに戻ります。`;
    case 'rest': return s ? 'かしこまりました、ご主人様。お心遣い、ありがたく頂戴いたします。少し休ませていただきます。' : 'お気遣いありがとう存じます、ご主人様。少し休ませていただきます。';
    case 'tea': return `${yes}すぐにお茶をお持ちいたします。少々お待ちくださいませ。`;
  }
}
