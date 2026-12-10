// 内蔵AI（任意・端末の中で動く）。iPhone の Safari の WebGPU で小型の言語モデルを動かす。
// サーバー・APIキー・利用料は不要。最初の一度だけモデルをダウンロードし、端末に保存する。
// 役割は「言い直し」だけ：返事の中身（気持ち・好み・記憶・家族構成など）はオフラインエンジンが決め、
// 内蔵AIはその下書きを、その人物らしい自然な言い回しに直す。
// 出力は必ず検査し、敬語でない・「ご主人様」がない・下書きにない恋愛や性的な言葉を足した、などの時は捨てて下書きを使う。
import type { Character } from '../../core/types';
import { pName } from '../../data/personalities';

export type LocalModel = 'jpn' | 'qwen15' | 'qwen05';
export const LOCAL_MODELS: Record<LocalModel, { label: string; size: string; ids: [f16: string, f32: string] }> = {
  jpn: { label: '日本語向け（Gemma 2 2B 日本語版・メモリを多く使う）', size: '約1.4GB', ids: ['gemma-2-2b-jpn-it-q4f16_1-MLC', 'gemma-2-2b-jpn-it-q4f32_1-MLC'] },
  qwen15: { label: '軽量（Qwen 2.5 1.5B）', size: '約0.9GB', ids: ['Qwen2.5-1.5B-Instruct-q4f16_1-MLC', 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC'] },
  qwen05: { label: '最軽量（Qwen 2.5 0.5B・質は低め）', size: '約0.3GB', ids: ['Qwen2.5-0.5B-Instruct-q4f16_1-MLC', 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC'] },
};

export interface LocalSettings { enabled: boolean; model: LocalModel }
const KEY = 'toho-ryoshu-local-ai2'; // v0.1.11 の設定は引き継がない（重いモデルで落ちた状態から再開しないため）
export function loadLocal(): LocalSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && v.model in LOCAL_MODELS) return { enabled: !!v.enabled, model: v.model };
  } catch { /* 壊れていたら初期値 */ }
  return { enabled: false, model: 'qwen05' };
}
export function saveLocal(a: LocalSettings) { localStorage.setItem(KEY, JSON.stringify(a)); }

// 準備中にブラウザごと落ちた（メモリ不足でページが強制終了された）ことを、次に開いた時に検出する
const GUARD = 'toho-ryoshu-local-ai-guard';
let inFlight = false; // この画面で準備・言い直しをしている最中
/** 前回の準備中にページが落ちていたら、自動の準備を止めて案内する。落ちていたモデルを返す */
export function checkLocalCrash(): LocalModel | null {
  if (inFlight) return null;
  try {
    const g = JSON.parse(localStorage.getItem(GUARD) ?? 'null') as { model: LocalModel } | null;
    if (!g) return null;
    localStorage.removeItem(GUARD);
    const a = loadLocal();
    saveLocal({ ...a, enabled: false });
    set({ state: 'error', text: `前回、${LOCAL_MODELS[g.model]?.label ?? 'モデル'}の準備中にページが落ちました（端末のメモリ不足と思われます）。内蔵AIを止めました。より軽いモデルでお試しください`, model: g.model });
    return g.model;
  } catch { return null; }
}
const guard = (m: LocalModel | null) => { inFlight = !!m; try { if (m) localStorage.setItem(GUARD, JSON.stringify({ model: m, at: Date.now() })); else localStorage.removeItem(GUARD); } catch { /* 任意 */ } };

export const webgpuAvailable = () => typeof navigator !== 'undefined' && 'gpu' in navigator;

/** 言語モデルの最小限の窓口（テストでは差し替える） */
export interface LocalEngine { complete(prompt: string, opt: { temperature: number; maxTokens: number }): Promise<string>; unload?(): Promise<void> }
type Factory = (modelId: string, onProgress: (ratio: number, text: string) => void) => Promise<LocalEngine>;

// ── 状態（画面から購読する）──
export interface LocalStatus { state: 'off' | 'loading' | 'ready' | 'error'; progress: number; text: string; model?: LocalModel }
let status: LocalStatus = { state: 'off', progress: 0, text: '' };
let engine: LocalEngine | null = null;
let loading: Promise<LocalEngine | null> | null = null;
const subs = new Set<() => void>();
const set = (p: Partial<LocalStatus>) => { status = { ...status, ...p }; subs.forEach((f) => f()); };
export const localStatus = () => status;
export const subscribeLocal = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const localReady = () => status.state === 'ready' && !!engine && loadLocal().enabled;

async function pickId(m: LocalModel) {
  let f16 = false;
  try {
    const ad = await (navigator as unknown as { gpu: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu.requestAdapter();
    f16 = !!ad?.features.has('shader-f16');
  } catch { /* 取得できなければ f32 */ }
  if (!f16 && m !== 'qwen05') throw new Error('nof16');
  return LOCAL_MODELS[m].ids[f16 ? 0 : 1];
}

const webllmFactory: Factory = async (modelId, onProgress) => {
  const w = await import('@mlc-ai/web-llm');
  const worker = new Worker(new URL('./localWorker.ts', import.meta.url), { type: 'module' });
  const eng = await w.CreateWebWorkerMLCEngine(worker, modelId, {
    initProgressCallback: (r) => onProgress(r.progress, r.text),
  }, { context_window_size: 1024 });
  return {
    async complete(prompt, opt) {
      const res = await eng.chat.completions.create({ messages: [{ role: 'user', content: prompt }], temperature: opt.temperature, max_tokens: opt.maxTokens });
      return res.choices[0]?.message?.content ?? '';
    },
    async unload() { await eng.unload(); worker.terminate(); },
  };
};

function factory(): Factory {
  const g = globalThis as unknown as { __tohoLocalFactory?: Factory };
  return g.__tohoLocalFactory ?? webllmFactory;
}

/** モデルを準備する（初回はダウンロード、2回目からは端末の保存分を読む） */
export function ensureLocal(a = loadLocal()): Promise<LocalEngine | null> {
  if (checkLocalCrash() || !a.enabled) return Promise.resolve(null);
  if (engine && status.model === a.model) return Promise.resolve(engine);
  if (loading && status.model === a.model) return loading;
  const g = globalThis as unknown as { __tohoLocalFactory?: Factory };
  if (!webgpuAvailable() && !g.__tohoLocalFactory) { set({ state: 'error', text: 'このブラウザは WebGPU に対応していません（iOS 26 以降の Safari が必要です）', model: a.model }); return Promise.resolve(null); }
  set({ state: 'loading', progress: 0, text: '準備しています…', model: a.model });
  try { void navigator.storage?.persist?.(); } catch { /* 任意 */ }
  loading = (async () => {
    try {
      if (engine?.unload) await engine.unload();
      engine = null;
      const id = await pickId(a.model);
      guard(a.model);
      const e = await factory()(id, (p, text) => set({ progress: p, text }));
      guard(null);
      engine = e;
      set({ state: 'ready', progress: 1, text: '準備できました' });
      return e;
    } catch (err) {
      guard(null);
      const m = String((err as Error)?.message ?? err);
      if (m === 'nof16') { set({ state: 'error', text: 'この端末では、このモデルは重すぎるため使えません。「最軽量」をお選びください' }); return null; }
      set({ state: 'error', text: /memory|OOM|allocation|Device was lost/i.test(m) ? '端末のメモリが足りませんでした。より軽いモデルをお選びください' : /fetch|network|Failed to fetch/i.test(m) ? 'ダウンロードできませんでした（通信をご確認ください）' : `準備に失敗しました：${m.slice(0, 80)}` });
      return null;
    } finally { loading = null; }
  })();
  return loading;
}

export async function unloadLocal() {
  if (engine?.unload) await engine.unload();
  engine = null;
  set({ state: 'off', progress: 0, text: '' });
}

/** 端末に保存したモデルを消す */
export async function deleteLocalModel(m: LocalModel) {
  await unloadLocal();
  const w = await import('@mlc-ai/web-llm');
  for (const id of LOCAL_MODELS[m].ids) { try { await w.deleteModelAllInfoInCache(id); } catch { /* 無ければ何もしない */ } }
}

// ── 言い直し ──
export function rephrasePrompt(c: Character, input: string, draft: string) {
  const slave = c.legalStatus === '奴隷';
  return [
    'あなたは物語の台詞を整える係です。次の人物の台詞の「下書き」を、意味を変えずに、その人物らしい自然な話し言葉に言い直してください。',
    `人物：${c.name}（${c.age}歳、${c.origin}出身、性格は${[pName(c.personality.main), pName(c.personality.sub[0])].join('・')}）`,
    `口調の例：「${c.sampleLine}」`,
    '決まり：',
    '・最上級の敬語（〜でございます、〜いたします、〜くださいませ）で話す。相手は必ず「ご主人様」と呼ぶ。',
    '・下書きにない約束・事実・出来事・人名を足さない。問いかけがあれば残す。',
    `・恋愛や性的な内容を足さない。${slave ? '服従や身分を喜ぶような言い方もしない。' : ''}`,
    '・台詞だけを1〜3文、120字以内で書く。説明・括弧・名前の見出しは書かない。',
    `ご主人様の言葉：「${input}」`,
    `下書き：「${draft}」`,
    '言い直した台詞：',
  ].join('\n');
}

const POLITE_END = /(ます|ません|ませ|ございます|ございません|ございましょう|存じます|ました|ましょう|ませんか|ございますか|でしょうか|でございました|ございました|うございます|ませぬ)[。！？…]*$/;
const CASUAL = /(だよ|だね|だな[。！]|じゃん|だろう|だぜ|わよ|のよ[。！]|僕|俺|あたし|お前|おまえ|てやる|しろ[。！])/;
const FOREIGN = /[A-Za-zА-я们这说么为吗呢吧啊您很没还给们們這說為嗎]/;
const ROMANCE = /(愛して|愛おし|恋|お慕い|惚れ|抱|口づけ|キス|接吻|肌|夜伽|寝床|一緒に寝|身体|からだ|胸|唇|触れ|添い寝|結婚|妻に|嫁に)/g;
const NEVER = /(裸|脱|性的|淫|乳|股|下着|ご奉仕|お仕置き|調教|所有物|飼われ)/;

/** 内蔵AIの出力を検査する。使えなければ null */
export function acceptLocal(out: string, draft: string): string | null {
  let t = out.trim().split(/\n+/).find((l) => l.trim()) ?? '';
  t = t.replace(/^[^「」：:]{1,12}[：:]\s*/, '').replace(/^[「『"]+|[」』"]+$/g, '').trim();
  if (!t || t.length > 150 || t.length < Math.min(10, draft.length * 0.3)) return null;
  if (!t.includes('ご主人様')) return null;
  if (CASUAL.test(t) || FOREIGN.test(t) || NEVER.test(t) || /下書き|言い直|台詞/.test(t)) return null;
  const added = (t.match(ROMANCE) ?? []).filter((w) => !draft.includes(w));
  if (added.length) return null;
  // 文ごとに敬語で終わっているか（「まあ」「ふふ」のような短い言葉は除く）
  const sentences = t.split(/(?<=[。！？])/).map((x) => x.trim()).filter(Boolean);
  if (!sentences.every((x) => x.replace(/[。！？…]+$/, '').length <= 6 || /^(まあ|はい|ええ|あら|ふふ)?[、…]*ご主人様[。！…]*$/.test(x) || POLITE_END.test(x))) return null;
  if (draft.includes('？') && !t.includes('？') && !/か[。]?$/.test(t)) return null;
  return t;
}

/** 下書きを、その人物らしい言い回しに直す（失敗・時間切れ・検査落ちは下書きのまま） */
export async function localRephrase(c: Character, input: string, draft: string, timeoutMs = 25000): Promise<{ text: string; used: boolean; why?: string }> {
  if (!engine) return { text: draft, used: false, why: 'notReady' };
  const e = engine;
  guard(status.model ?? null);
  try {
    const out = await Promise.race([
      e.complete(rephrasePrompt(c, input, draft), { temperature: 0.7, maxTokens: 160 }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
    ]);
    guard(null);
    const ok = acceptLocal(out, draft);
    return ok ? { text: ok, used: true } : { text: draft, used: false, why: 'rejected' };
  } catch (err) {
    guard(null);
    return { text: draft, used: false, why: (err as Error).message === 'timeout' ? 'timeout' : 'error' };
  }
}
