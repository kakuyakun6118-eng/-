// Version 70 の調査:指定の年まで進め、楚・漢の君主・宣帝の血統の人物(状態・所属・年齢)・継承の順位を書き出す
// HMODE=historic node probe-royals70.cjs <index.html> <seed> <year> <month>
const { chromium } = require('playwright');
(async () => {
  const [html, seed, toYear, toMonth] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear, toMonth, hmode }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hmode || 'normal' });
    const h = c.history; let n = 0; const sets = [];
    const wrap = () => { const raw = c.court.heirs; if (raw.__w) return; c.court.heirs = new Proxy(raw, { get: (t, k) => k === '__w' ? true : t[k], set: (t, k, v) => { if (k === 'chu') { const pp = D.persons.find((x) => x.id === v); if (pp && pp.bloodline !== 'xuandi') sets.push({ date: c.dateText(), who: pp.name, ruler: c.rulerOf('chu')?.name, stack: new Error().stack.split('\n').slice(1, 7).join(' | '), log: (c.court.log.chu ?? []).slice(-4).map((l) => l.text) }); } t[k] = v; return true; } }); };
    const at = () => { const k = c.calendar(); return k.year * 12 + k.month; };
    while (at() < toYear * 12 + toMonth && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      wrap(); c.update(0.25);
    }
    const P = D.persons; const fn = (f) => D.scenario.factions.find((x) => x.id === f)?.name ?? f;
    const ruler = c.rulerOf('chu');
    const royals = P.filter((x) => x.bloodline === 'xuandi' && c.personStatus(x.id) !== 'dead').map((x) => ({ n: x.name, g: x.gender, age: c.court.age(x), st: c.personStatus(x.id), f: fn(x.factionId), cust: c.spoils.custodyOf(x.id)?.holder ?? null, role: x.role }));
    const deadM = P.filter((x) => x.bloodline === 'xuandi' && x.gender !== 'female' && c.personStatus(x.id) === 'dead').length;
    const order = c.court.successionOrder('chu').slice(0, 6).map((o) => [o.p.name, o.reason, Math.round(o.score)]);
    const causes = Object.entries(c.court.causes ?? {}).filter(([id]) => P.find((x) => x.id === id)?.bloodline === 'xuandi').slice(-30).map(([id, v]) => [P.find((x) => x.id === id).name, JSON.stringify(v).slice(0, 80)]);
    const fac = D.scenario.factions.filter((x) => !x.fallen && c.rulerOf(x.id)?.bloodline === 'xuandi').map((x) => x.name + ':' + c.rulerOf(x.id).name);
    return { sets, date: c.dateText(), ruler: ruler?.name, rulerAge: ruler ? c.court.age(ruler) : null, royals, deadMale: deadM, order, causes, liuFactions: fac, princes: JSON.stringify(c.court.princes).slice(0, 600) };
  }, { toYear: Number(toYear), toMonth: Number(toMonth), hmode: process.env.HMODE || '' });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
