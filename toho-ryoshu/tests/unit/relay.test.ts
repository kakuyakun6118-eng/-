import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../relay/src/index';

const env = { ANTHROPIC_API_KEY: 'sk-test-secret', RELAY_PASS: 'aikotoba', ALLOWED_ORIGIN: 'https://example.github.io', DAILY_LIMIT: '1000' };
const call = (init: { origin?: string; pass?: string; body?: unknown; method?: string } = {}) =>
  worker.fetch(new Request('https://relay.test/', {
    method: init.method ?? 'POST',
    headers: { Origin: init.origin ?? env.ALLOWED_ORIGIN, 'X-Relay-Pass': init.pass ?? 'aikotoba', 'Content-Type': 'application/json' },
    body: init.method === 'OPTIONS' ? undefined : JSON.stringify(init.body ?? { character: { 名前: '朴 春華', 身分: '奴隷' }, history: [{ role: 'assistant', text: '挨拶' }, { role: 'user', text: 'やあ' }, { role: 'assistant', text: 'ご主人様、ようこそ。' }], input: '元気か' }),
  }), env);

// Anthropic API の代わりに返事を返す
function mockApi(reply: unknown, status = 200) {
  const seen: { url: string; headers: Headers; body: any }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const req = new Request(url, init);
    seen.push({ url: req.url, headers: req.headers, body: JSON.parse(await req.text()) });
    return new Response(JSON.stringify(reply), { status, headers: { 'Content-Type': 'application/json', 'request-id': 'req_test' } });
  }));
  return seen;
}
const msg = (text: string, stop = 'end_turn') => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });

describe('会話の中継サーバー', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('許可したサイト以外・合言葉違いは断り、Anthropic には問い合わせない', async () => {
    const seen = mockApi(msg('{}'));
    expect((await call({ origin: 'https://evil.example' })).status).toBe(403);
    expect((await call({ pass: 'wrong' })).status).toBe(401);
    expect(seen.length).toBe(0);
    const pre = await call({ method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe(env.ALLOWED_ORIGIN);
  });

  it('Haiku 5.5 に作品の決まりと人物設定を渡し、台詞と表情だけを返す（APIキーは返さない）', async () => {
    const seen = mockApi(msg(JSON.stringify({ text: 'ご主人様、おかげさまで健やかに過ごしております。', expr: 'smile' })));
    const res = await call();
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out).toEqual({ text: 'ご主人様、おかげさまで健やかに過ごしております。', expr: 'smile' });
    const sent = seen[0];
    expect(sent.url).toContain('/v1/messages');
    expect(sent.headers.get('authorization')).toBe('Bearer sk-test-secret');
    expect(sent.body.model).toBe('claude-haiku-5-5');
    expect(sent.body.system[0].text).toContain('ご主人様');
    expect(sent.body.system[0].text).toContain('奴隷');
    expect(sent.body.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(sent.body.system[1].text).toContain('朴 春華');
    // 履歴はご主人様の発言から始まり、最後が今回の入力
    expect(sent.body.messages[0].role).toBe('user');
    expect(sent.body.messages.at(-1)).toEqual({ role: 'user', content: '元気か' });
    expect(sent.body.output_config.format.type).toBe('json_schema');
    expect(JSON.stringify(out)).not.toContain('sk-test');
  });

  it('AIが返事を控えた・形式が崩れた時は失敗を返す（ゲームはオフラインの返事を使う）', async () => {
    mockApi(msg('', 'refusal'));
    expect((await call()).status).toBe(422);
    mockApi(msg('これはJSONではない'));
    expect((await call()).status).toBe(502);
  });

  it('入力が空・設定が大きすぎる時は断る', async () => {
    mockApi(msg('{}'));
    expect((await call({ body: { character: {}, history: [], input: '  ' } })).status).toBe(400);
    expect((await call({ body: { character: { x: 'あ'.repeat(7000) }, history: [], input: 'やあ' } })).status).toBe(400);
  });
});
