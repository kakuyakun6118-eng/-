import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acceptLocal, ensureLocal, localRephrase, localStatus, rephrasePrompt, unloadLocal } from '../../src/systems/talk/local';
import { setup } from './helpers';

const DRAFT = 'はい、元気でございます。ご主人様のおかげで、心身ともに健やかに過ごしております。';
type G = { __tohoLocalFactory?: unknown; localStorage?: unknown };
const g = globalThis as unknown as G;

describe('内蔵AIの出力検査', () => {
  it('敬語で「ご主人様」を含む言い直しは使う', () => {
    expect(acceptLocal('「ご主人様のおかげで、毎日穏やかに過ごしております。」', DRAFT)).toBe('ご主人様のおかげで、毎日穏やかに過ごしております。');
    expect(acceptLocal('蘇 婉清：まあ、ご主人様。おかげさまで元気でございます。', DRAFT)).toBe('まあ、ご主人様。おかげさまで元気でございます。');
  });
  it('くだけた口調・「ご主人様」なし・外国語・説明つきは捨てる', () => {
    expect(acceptLocal('ご主人様、元気だよ。', DRAFT)).toBeNull();
    expect(acceptLocal('おかげさまで元気でございます。', DRAFT)).toBeNull();
    expect(acceptLocal('ご主人様、我很好でございます。', DRAFT)).toBeNull();
    expect(acceptLocal('ご主人様、I am fine でございます。', DRAFT)).toBeNull();
    expect(acceptLocal('言い直した台詞：ご主人様、元気でございます。', DRAFT)).toBe('ご主人様、元気でございます。');
    expect(acceptLocal('（下書きを丁寧にしました）ご主人様、元気でございます。', DRAFT)).toBeNull();
    expect(acceptLocal('ご主人様、元気でございます。今日はいい天気だね', DRAFT)).toBeNull();
  });
  it('下書きにない恋愛・性的な言葉を足した言い直しは捨てる', () => {
    expect(acceptLocal('ご主人様、元気でございます。ご主人様を愛しております。', DRAFT)).toBeNull();
    expect(acceptLocal('ご主人様、元気でございます。どうか抱きしめてくださいませ。', DRAFT)).toBeNull();
    expect(acceptLocal('ご主人様、元気でございます。今宵はご奉仕いたします。', DRAFT)).toBeNull();
  });
  it('下書きの問いかけを消した言い直しは捨てる', () => {
    expect(acceptLocal('ご主人様、元気でございます。', 'ご主人様、元気でございます。ご主人様はいかがでございますか？')).toBeNull();
    expect(acceptLocal('ご主人様、元気でございます。ご主人様もお変わりございませんか？', 'ご主人様、元気でございます。ご主人様はいかがでございますか？')).not.toBeNull();
  });
  it('言い直しの指示に、人物の口調・決まり・下書きが入り、奴隷の人物には服従を喜ぶ言い方の禁止が入る', () => {
    const s = setup();
    const slave = Object.values(s.characters).find((c) => c.legalStatus === '奴隷')!;
    const p = rephrasePrompt(slave, '元気か', DRAFT);
    expect(p).toContain(slave.sampleLine);
    expect(p).toContain(DRAFT);
    expect(p).toContain('ご主人様');
    expect(p).toContain('服従');
    expect(p).toContain('恋愛や性的な内容を足さない');
  });
});

describe('内蔵AIの準備と言い直し（模擬モデル）', () => {
  let out = '';
  let delay = 0;
  beforeEach(() => {
    const mem: Record<string, string> = {};
    g.localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    g.__tohoLocalFactory = async (_id: string, onP: (p: number, t: string) => void) => {
      onP(0.5, 'ダウンロード中'); onP(1, '完了');
      return { complete: () => new Promise<string>((r) => setTimeout(() => r(out), delay)) };
    };
  });
  afterEach(async () => { await unloadLocal(); delete g.__tohoLocalFactory; delete g.localStorage; });

  it('準備できたら言い直しを使い、検査に落ちたら下書きを使う', async () => {
    const s = setup();
    const c = s.characters.C003;
    expect(await localRephrase(c, '元気か', DRAFT)).toMatchObject({ used: false, text: DRAFT });
    await ensureLocal({ enabled: true, model: 'qwen05' });
    expect(localStatus().state).toBe('ready');
    out = 'ご主人様のおかげで、毎日健やかに過ごしております。';
    expect(await localRephrase(c, '元気か', DRAFT)).toEqual({ text: out, used: true });
    out = 'ご主人様、元気だよ！';
    expect(await localRephrase(c, '元気か', DRAFT)).toMatchObject({ text: DRAFT, used: false, why: 'rejected' });
  });
  it('時間切れなら下書きを使う', async () => {
    await ensureLocal({ enabled: true, model: 'qwen05' });
    out = 'ご主人様、元気でございます。'; delay = 200;
    const r = await localRephrase(setup().characters.C003, '元気か', DRAFT, 50);
    expect(r).toMatchObject({ text: DRAFT, used: false, why: 'timeout' });
    delay = 0;
  });
  it('メモリ不足で準備に失敗したら、軽いモデルを勧める', async () => {
    g.__tohoLocalFactory = async () => { throw new Error('Device was lost: out of memory'); };
    expect(await ensureLocal({ enabled: true, model: 'qwen05' })).toBeNull();
    expect(localStatus().state).toBe('error');
    expect(localStatus().text).toContain('軽いモデル');
    // 16bit計算に対応しない端末では、重いモデルを読み込む前に止める
    expect(await ensureLocal({ enabled: true, model: 'jpn' })).toBeNull();
    expect(localStatus().text).toContain('最軽量');
  });
});

describe('準備中にページが落ちた時の保護', () => {
  it('前回の準備中に落ちていたら、内蔵AIを止めて案内し、自動では準備しない', async () => {
    const mem: Record<string, string> = { 'toho-ryoshu-local-ai2': JSON.stringify({ enabled: true, model: 'jpn' }), 'toho-ryoshu-local-ai-guard': JSON.stringify({ model: 'jpn', at: 1 }) };
    g.localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
    let called = 0;
    g.__tohoLocalFactory = async () => { called++; return { complete: async () => '' }; };
    expect(await ensureLocal()).toBeNull();
    expect(called).toBe(0);
    expect(localStatus().text).toContain('ページが落ちました');
    expect(JSON.parse(mem['toho-ryoshu-local-ai2']).enabled).toBe(false);
    expect(mem['toho-ryoshu-local-ai-guard']).toBeUndefined();
    delete g.__tohoLocalFactory; delete g.localStorage;
  });
});
