// Version 70 の調査:漢皇帝即位の事件(vh_edict・vh_emperor)が起こらない回を再現し、事件の記録と条件の理由を書き出す
// HMODE=historic node probe-crown70.cjs <index.html> <seed> <toYear> [every]
const { chromium } = require('playwright');
(async () => {
  const [html, seed, toYear, every] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear, every, hmode }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hmode || 'normal' });
    const h = c.history; let n = 0; const out = []; let ly = c.calendar().year;
    const snap = () => {
      const x = h.ctx(); const o = { date: c.dateText(), rank: c.court.rankOf('chu'), name: D.scenario.factions.find((f) => f.id === 'chu').name, ruler: c.rulerOf('chu')?.name, jin: { fallen: !!D.scenario.factions.find((f) => f.id === 'jin').fallen, ruler: c.rulerOf('jin')?.name, cities: c.cities.filter((k) => D.scenario.cityOwners[k.id] === 'jin').length }, phase: c.strategy.hanPhase?.('chu') };
      for (const id of ['vh_edict', 'vh_emperor']) { const d = h.def(id); const rec = h.records[id]; const roles = d.roles(x); o[id] = { status: rec.status, date: rec.date, why: rec.why, result: rec.result, picks: rec.picks, ready: d.ready(x, roles), done: d.done?.(x, roles), roles }; }
      o.awaiting = h.awaiting?.id ?? null; o.queue = h.queue.map((q) => q.id + ':' + q.mode); return o;
    };
    while (c.calendar().year < toYear && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); if (aw.id.startsWith('vh_')) out.push({ at: c.dateText(), awaiting: aw.id, role, pick: h.aiPick(aw, ro, role) }); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const y = c.calendar().year; if (y !== ly) { ly = y; if (y % every === 0) out.push(snap()); }
    }
    out.push(snap()); return out;
  }, { toYear: Number(toYear), every: Number(every || 10), hmode: process.env.HMODE || '' });
  for (const x of r) console.log(JSON.stringify(x));
  await b.close();
})();
