import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { emancipate, setJobs } from '../../src/systems/staff/staff';
import { dailyBreakdown } from '../../src/systems/finance/finance';
import { advance, onNewDay, setAgeMode } from '../../src/systems/sim';
import { checksum, fromEnvelope, readSlot, SaveError, toEnvelope, writeSlot, listSlots } from '../../src/systems/save/save';
import { setup } from './helpers';

describe('初期人物と使用人', () => {
  it('30人、全員が固有ID・固有名の成人女性で、奴隷身分は60%', () => {
    const s = setup();
    expect(s.order.length).toBe(30);
    expect(new Set(s.order).size).toBe(30);
    expect(new Set(s.order.map((id) => s.characters[id].name)).size).toBe(30);
    for (const id of s.order) expect(s.characters[id].age).toBeGreaterThanOrEqual(18);
    expect(s.order.filter((id) => s.characters[id].legalStatus === '奴隷').length).toBe(18);
    const count = (j: string) => s.order.filter((id) => s.characters[id].jobs.includes(j)).length;
    expect([count('侍女長'), count('専属侍女'), count('一般侍女'), count('踊り子')]).toEqual([1, 3, 4, 4]);
  });
  it('邸宅内の使用人は固有の女性のみ（名前のない使用人がいない）', () => {
    const s = setup();
    for (const id of s.order) {
      const c = s.characters[id];
      expect(c.id).toMatch(/^C\d{3}$/);
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.jobs.length).toBeGreaterThan(0);
    }
  });
  it('全員が初期から主人公に好意を持っている', () => {
    const s = setup();
    for (const id of s.order) expect(s.characters[id].emotion.affection).toBeGreaterThanOrEqual(70);
  });
  it('奴隷身分は首輪を持ち、恋愛は解放まで「恋愛感情」が上限', () => {
    const s = setup();
    for (const id of s.order) {
      const c = s.characters[id];
      expect(!!c.statusOrnament).toBe(c.legalStatus === '奴隷');
      expect(c.relationship.romanceLockedUntilFreed).toBe(c.legalStatus === '奴隷');
      if (c.legalStatus === '奴隷') expect(['親しい関係', '恋愛感情']).toContain(c.relationship.stage);
    }
  });
  it('解放すると首輪が外れ解放民になり、恋愛段階は自動では進まない', () => {
    const s = setup();
    const stage = s.characters.C013.relationship.stage;
    emancipate(s, 'C013');
    const c = s.characters.C013;
    expect(c.legalStatus).toBe('解放民');
    expect(c.statusOrnament).toBeNull();
    expect(c.relationship.romanceLockedUntilFreed).toBe(false);
    expect(c.relationship.stage).toBe(stage);
    expect(c.memory.longTerm.some((m) => m.kind === '解放')).toBe(true);
    expect(() => emancipate(s, 'C013')).toThrow();
    expect(() => emancipate(s, 'C001')).toThrow();
  });
  it('職務の変更と兼任、上限の検査', () => {
    const s = setup();
    setJobs(s, 'C007', ['一般侍女', '書記']);
    expect(s.characters.C007.jobs).toEqual(['一般侍女', '書記']);
    expect(() => setJobs(s, 'C007', [])).toThrow();
    expect(() => setJobs(s, 'C007', ['一般侍女', '書記', '楽師', '茶係'])).toThrow();
    setJobs(s, 'C005', ['専属侍女']);
    setJobs(s, 'C006', ['専属侍女']);
    expect(() => setJobs(s, 'C007', ['専属侍女'])).toThrow();
  });
});

describe('財産', () => {
  it('1日ごとに収入と支出が計上される', () => {
    const s = setup();
    const g0 = s.finance.gold;
    const { income, expense } = dailyBreakdown(s);
    const net = income.reduce((a, b) => a + b.amount, 0) - expense.reduce((a, b) => a + b.amount, 0);
    onNewDay(s);
    expect(s.finance.gold).toBe(g0 + net);
    expect(s.finance.ledger.length).toBe(income.length + expense.length);
    expect(net).toBeGreaterThan(0);
  });
  it('解放すると給与が手当から職務給に変わる', () => {
    const s = setup();
    const before = dailyBreakdown(s).expense.find((e) => e.category === '使用人給与・手当')!.amount;
    emancipate(s, 'C021');
    const after = dailyBreakdown(s).expense.find((e) => e.category === '使用人給与・手当')!.amount;
    expect(after).toBeGreaterThan(before);
  });
});

describe('年齢モード', () => {
  const toBirthday = (s: ReturnType<typeof setup>) => {
    // C001 の誕生日は 3-14。開始は3月1日なので13日進める
    for (let i = 0; i < 13; i++) onNewDay(s);
  };
  it('年齢固定モードでは誕生日を迎えても年齢が変わらない', () => {
    const s = setup();
    toBirthday(s);
    expect(s.characters.C001.age).toBe(31);
    expect(s.notices.some((n) => n.text.includes('蘇 婉清'))).toBe(true);
  });
  it('年齢進行モードでは誕生日に1歳増え、固定に戻しても巻き戻らない', () => {
    const s = setup();
    setAgeMode(s, 'aging');
    toBirthday(s);
    expect(s.characters.C001.age).toBe(32);
    setAgeMode(s, 'fixed');
    expect(s.characters.C001.age).toBe(32);
  });
});

describe('セーブ・ロード', () => {
  it('書き出した内容から完全に復元できる', () => {
    const s = setup();
    for (let i = 0; i < 600; i++) advance(s, 1, false);
    emancipate(s, 'C014');
    const env = JSON.parse(JSON.stringify(toEnvelope(s)));
    const back = fromEnvelope(env);
    expect(back).toEqual(JSON.parse(JSON.stringify(s)));
  });
  it('破損データ・別ゲームのデータ・未来の版を拒否する', () => {
    const s = setup();
    const env = JSON.parse(JSON.stringify(toEnvelope(s)));
    env.state.finance.gold = 999;
    expect(() => fromEnvelope(env)).toThrow(SaveError);
    expect(() => fromEnvelope({ format: 'other' })).toThrow(SaveError);
    const fut = JSON.parse(JSON.stringify(toEnvelope(s)));
    fut.state.version = 99;
    fut.checksum = checksum(JSON.stringify(fut.state));
    expect(() => fromEnvelope(fut)).toThrow(/新しい版/);
  });
  it('版番号のない旧データを移行できる', () => {
    const s: any = JSON.parse(JSON.stringify(setup()));
    delete s.version; delete s.album; delete s.flags;
    const back = fromEnvelope({ format: 'toho-ryoshu-save', state: s });
    expect(back.version).toBe(1);
    expect(back.album).toEqual([]);
  });
  it('IndexedDB の各スロットに保存・読み込みでき、オートセーブは控えを残す', async () => {
    const s = setup();
    await writeSlot('slot3', s);
    expect((await readSlot('slot3'))!.player.givenName).toBe('玄徳');
    await writeSlot('auto', s);
    s.finance.gold = 5;
    await writeSlot('auto', s);
    expect((await readSlot('auto'))!.finance.gold).toBe(5);
    expect((await readSlot('auto_prev'))!.finance.gold).toBe(1_000_000);
    const list = await listSlots();
    expect(list.slot3).toMatchObject({ summary: expect.stringContaining('劉 玄徳') });
    expect(list.slot1).toBeNull();
  });
});

describe('長時間プレイ', () => {
  it('ゲーム内30日を回しても重くならず、帳簿・日誌の件数が上限内', () => {
    const s = setup();
    const t0 = performance.now();
    for (let i = 0; i < 30 * 1440; i++) advance(s, 1, false);
    const ms = performance.now() - t0;
    expect(s.clock.day).toBe(30);
    expect(ms).toBeLessThan(20000);
    expect(s.finance.ledger.length).toBeLessThan(2000);
    expect(s.journal.length).toBeLessThanOrEqual(500);
    console.log(`30日分のシミュレーション: ${Math.round(ms)}ms`);
  }, 30_000);
});
