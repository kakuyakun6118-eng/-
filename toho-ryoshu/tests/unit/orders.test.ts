import { describe, expect, it } from 'vitest';
import { TILE } from '../../src/data/estate';
import { expressionFor } from '../../src/systems/assets/expressions';
import { resolveArt, resolveBackground, setAvailableAssets } from '../../src/systems/assets/resolve';
import { registerUserImageForTest } from '../../src/systems/assets/userImages';
import { estateGrid } from '../../src/systems/estate/grid';
import { cancelOrder, giveOrder, orderWord } from '../../src/systems/orders/orders';
import { advance } from '../../src/systems/sim';
import { setup } from './helpers';

const run = (s: ReturnType<typeof setup>, minutes: number) => { s.clock.speed = 1; for (let i = 0; i < minutes; i++) advance(s, 1, false); };
const playerTile = (s: ReturnType<typeof setup>) => ({ x: Math.floor(s.player.pos.x / TILE), y: Math.floor((s.player.pos.y - 1) / TILE) });

describe('命令・指示', () => {
  it('奴隷身分には「命令」、それ以外には「指示」。返事は最上級敬語で「ご主人様」', () => {
    const s = setup();
    const slave = s.characters.C017, free = s.characters.C005;
    expect(orderWord(slave)).toBe('命令');
    expect(orderWord(free)).toBe('指示');
    expect(giveOrder(s, slave, 'follow')).toMatch(/かしこまりました、ご主人様。仰せのままに/);
    expect(giveOrder(s, free, 'wait')).toMatch(/ご主人様/);
  });

  it('「ついて来い」で主人公のそばまで歩いて来て、主人公の足元には立たない', () => {
    const s = setup();
    s.clock.minute = 10 * 60;
    const c = s.characters.C017; // 料理係（厨房から呼ぶ）
    run(s, 30);
    giveOrder(s, c, 'follow');
    run(s, 40);
    const pt = playerTile(s);
    const d = Math.max(Math.abs(c.position.tile.x - pt.x), Math.abs(c.position.tile.y - pt.y));
    expect(d).toBeLessThanOrEqual(3);
    expect(d).toBeGreaterThan(0);
    expect(c.position.activity).toBe('随行');
    // 主人公が移動すれば、また追いかけてくる
    const g = estateGrid();
    const far = g.floorTiles('dining_hall')[5];
    s.player.pos = { x: far.x * TILE + 16, y: far.y * TILE + 30 };
    run(s, 40);
    const pt2 = playerTile(s);
    expect(Math.max(Math.abs(c.position.tile.x - pt2.x), Math.abs(c.position.tile.y - pt2.y))).toBeLessThanOrEqual(3);
  });

  it('「〜へ行け」で指定の施設へ歩いて行き、そこで待つ。命令は時間が来るか解くと終わる', () => {
    const s = setup();
    s.clock.minute = 9 * 60;
    const c = s.characters.C020;
    giveOrder(s, c, 'goto', 'pavilion');
    run(s, 60);
    expect(c.position.facility).toBe('pavilion');
    expect(c.position.activity).toBe('待機');
    cancelOrder(s, c);
    expect(c.order).toBeNull();
    run(s, 60);
    expect(c.position.activity).not.toBe('待機');
  });

  it('「茶を持て」で厨房へ行き、主人公のもとへ運んで通知し、命令は完了する', () => {
    const s = setup();
    s.clock.minute = 15 * 60;
    const c = s.characters.C030;
    giveOrder(s, c, 'tea');
    let visitedKitchen = false;
    for (let i = 0; i < 90 && c.order; i++) { run(s, 1); if (c.position.facility === 'kitchen') visitedKitchen = true; }
    expect(visitedKitchen).toBe(true);
    expect(c.order).toBeNull();
    expect(s.notices.some((n) => n.text.includes('お茶をお持ちしました'))).toBe(true);
  });

  it('命令は恋愛に影響しない（好感度・愛情・ときめき・関係段階・恋愛の鍵は変わらない）', () => {
    const s = setup();
    const c = s.characters.C014;
    const before = { ...c.emotion, stage: c.relationship.stage, lock: c.relationship.romanceLockedUntilFreed };
    for (const k of ['follow', 'wait', 'work', 'rest', 'tea'] as const) { giveOrder(s, c, k); run(s, 20); }
    expect(c.emotion.affection).toBe(before.affection);
    expect(c.emotion.love).toBe(before.love);
    expect(c.emotion.heartbeat).toBe(before.heartbeat);
    expect(c.relationship.stage).toBe(before.stage);
    expect(c.relationship.romanceLockedUntilFreed).toBe(before.lock);
  });

  it('命令中も、全員が1か所にだけ存在し歩けるタイルにいる', () => {
    const s = setup();
    s.clock.minute = 8 * 60;
    const g = estateGrid();
    s.order.slice(12).forEach((id, i) => giveOrder(s, s.characters[id], i % 2 ? 'follow' : 'wait'));
    for (let m = 0; m < 120; m++) {
      run(s, 1);
      for (const id of s.order) expect(g.walkable(s.characters[id].position.tile.x, s.characters[id].position.tile.y)).toBe(true);
    }
  });
});

describe('感情による表情', () => {
  it('感情に応じて表情が変わる', () => {
    const s = setup();
    const c = s.characters.C009;
    c.position.activity = '散歩';
    Object.assign(c.emotion, { stress: 10, happiness: 60, jealousy: 0, loneliness: 0, fatigue: 0, heartbeat: 30, affection: 80 });
    expect(expressionFor(c)).toBe('smile');
    c.emotion.stress = 80; expect(expressionFor(c)).toBe('sad');
    c.emotion.stress = 10; c.emotion.jealousy = 80; expect(expressionFor(c)).toBe('angry');
    c.emotion.jealousy = 0; c.emotion.heartbeat = 80; c.emotion.intimacy = 10; expect(expressionFor(c)).toBe('shy');
    c.emotion.heartbeat = 30; c.emotion.fatigue = 90; expect(expressionFor(c)).toBe('sleepy');
    c.emotion.fatigue = 0; c.position.activity = '音楽の練習'; expect(expressionFor(c)).toBe('rapt');
    c.position.activity = '就寝'; expect(expressionFor(c, 'night-visit')).toBe('surprise');
  });

  it('読み込んだ画像を表情ごとに使い、無い表情は近い表情で代用する', () => {
    setAvailableAssets([]);
    registerUserImageForTest('char:C012:normal', 'blob:n');
    registerUserImageForTest('char:C012:smile', 'blob:s', { x: 0.5, y: 0.3, w: 0.2, rot: 0 });
    expect(resolveArt('C012', 'default', 'smile')).toMatchObject({ src: 'blob:s', expr: 'smile', user: true });
    expect(resolveArt('C012', 'default', 'laugh')?.src).toBe('blob:s'); // 笑顔が無ければ微笑み
    expect(resolveArt('C012', 'default', 'angry')?.src).toBe('blob:n'); // 不満→困惑→通常
    expect(resolveArt('C011', 'default', 'smile')).toBeNull(); // 他人の画像は使わない
    registerUserImageForTest('bg:dance_hall:day', 'blob:bg');
    expect(resolveBackground('dance_hall', 'day')).toEqual({ src: 'blob:bg', dim: false });
    expect(resolveBackground('dance_hall', 'night')).toEqual({ src: 'blob:bg', dim: true });
    expect(resolveBackground('kitchen', 'day')).toBeNull();
  });
});

describe('セーブ中にゲームが進んでも壊れない（v0.1.0 の不具合の再発防止）', () => {
  it('書き込みを待つ間に状態が変わっても、保存した内容とチェックサムが一致する', async () => {
    const { toEnvelope, fromEnvelope } = await import('../../src/systems/save/save');
    const s = setup();
    const env = toEnvelope(s);
    run(s, 30); // 保存処理の途中でゲームが進んだ状況
    expect(() => fromEnvelope(structuredClone(env))).not.toThrow();
    expect(fromEnvelope(structuredClone(env)).clock.minute).not.toBe(s.clock.minute);
  });
});

describe('白い背景を消す', () => {
  it('四辺からつながる白だけを透明にし、人物の内側の白は残す', async () => {
    const { clearFromEdges } = await import('../../src/systems/assets/userImages');
    const w = 20, h = 20, px = new Uint8ClampedArray(w * h * 4).fill(255);
    // 中央に赤い四角（人物）、その中に白い点（瞳の白など）
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) { const i = (y * w + x) * 4; px[i] = 200; px[i + 1] = 40; px[i + 2] = 40; }
    const inner = (10 * w + 10) * 4; px[inner] = px[inner + 1] = px[inner + 2] = 255;
    const r = clearFromEdges(px, w, h, 30);
    expect(r).toBeCloseTo(300 / 400, 2);
    expect(px[3]).toBe(0);
    expect(px[inner + 3]).toBe(255);
    expect(px[((7 * w) + 7) * 4 + 3]).toBe(255);
  });
});

describe('白い背景を消す（暗い背景）', () => {
  it('暗い背景は黒髪を消してしまうので扱わない', async () => {
    const { clearFromEdges } = await import('../../src/systems/assets/userImages');
    const px = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) px[i * 4 + 3] = 255;
    expect(clearFromEdges(px, 10, 10, 30)).toBe(0);
    expect(px[3]).toBe(255);
  });
});
