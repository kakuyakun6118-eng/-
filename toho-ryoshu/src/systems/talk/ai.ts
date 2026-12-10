// AI会話（任意）。中継サーバー（relay/）を通して Claude に返事を作ってもらう。
// APIキーはブラウザに置かない。ここに保存するのは、中継サーバーのURLと合言葉だけ。
// 感情・好感度・記憶の変化はオフラインエンジン（engine.ts）で計算し、AIは台詞と表情だけを作る。
// 通信できない・断られた・時間切れのときは、オフラインの返事をそのまま使う。
import type { Character, GameState } from '../../core/types';
import { FACILITY_BY_ID } from '../../data/estate';
import { pName } from '../../data/personalities';
import type { ExprId } from '../assets/expressions';
import { season, timeBand } from '../time/clock';

export interface AiSettings { enabled: boolean; url: string; pass: string }
const KEY = 'toho-ryoshu-ai';

export function loadAi(): AiSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v.url === 'string') return { enabled: !!v.enabled, url: v.url, pass: String(v.pass ?? '') };
  } catch { /* 壊れていたら初期値 */ }
  return { enabled: false, url: '', pass: '' };
}
export function saveAi(a: AiSettings) { localStorage.setItem(KEY, JSON.stringify(a)); }
export const aiReady = (a = loadAi()) => a.enabled && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(a.url) && !!a.pass;

export interface Turn { role: 'user' | 'assistant'; text: string }

/** AIに渡す人物の設定（ゲームの状態から作る） */
export function characterSheet(s: GameState, c: Character) {
  const slave = c.legalStatus === '奴隷';
  const e = c.emotion;
  const mood = [
    e.happiness >= 70 && '機嫌が良い', e.fatigue >= 70 && '疲れている', e.stress >= 60 && '気がかりがある',
    e.loneliness >= 60 && '寂しく思っている', e.jealousy >= 60 && '少し嫉妬している',
  ].filter(Boolean);
  const like = s.flags[`playerLike:${c.id}`];
  return {
    名前: c.name, 年齢: c.age, 出身: c.origin, 職務: c.jobs.join('・'),
    身分: c.legalStatus, 首輪: c.statusOrnament ? `${c.statusOrnament.material}の首輪をつけている` : 'なし',
    恋愛: slave ? '奴隷身分のため、恋愛は解放されるまで進まない' : c.relationship.stage,
    好感度: Math.round(e.affection),
    性格: [pName(c.personality.main), pName(c.personality.sub[0]), pName(c.personality.sub[1])].join('、'),
    口調の例: c.sampleLine,
    好きなもの: { 趣味: c.personal.hobby, 食べ物: c.personal.food, 花: c.personal.flower, 宝石: c.personal.gem, 好きな装い: c.personal.favOutfit },
    夢: e.affection >= 80 ? c.personal.dream : '（まだ打ち明けていない）',
    今の気分: mood.length ? mood.join('、') : '穏やか',
    今いる場所: c.position.facility ? FACILITY_BY_ID[c.position.facility]?.name ?? '庭' : '庭',
    今していること: c.position.activity,
    時間帯: `${season(s.clock.day)}の${timeBand(s.clock.minute)}`,
    覚えていること: c.memory.longTerm.slice(-6).map((m) => m.text),
    ご主人様の好きなもの: typeof like === 'string' ? like : '（まだ知らない）',
  };
}

export async function aiReply(s: GameState, c: Character, input: string, history: Turn[], a = loadAi(), timeoutMs = 15000): Promise<{ text: string; expr: ExprId } | { error: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(a.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Relay-Pass': a.pass },
      body: JSON.stringify({ character: characterSheet(s, c), history: history.slice(-12), input }),
      signal: ctl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.text !== 'string') return { error: String(data.error ?? res.status) };
    let text: string = data.text.trim();
    if (!text.includes('ご主人様')) text = `ご主人様、${text}`;
    return { text, expr: (data.expr as ExprId) ?? 'normal' };
  } catch (e) {
    return { error: (e as Error).name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export const AI_ERROR: Record<string, string> = {
  pass: '合言葉が違います', origin: 'このサイトからの呼び出しが許可されていません', limit: '今日の会話回数の上限に達しました',
  busy: 'AIが混み合っています', apikey: '中継サーバーのAPIキーが正しくありません', refusal: 'AIが返事を控えました',
  timeout: '時間切れ', network: '中継サーバーにつながりません',
};
