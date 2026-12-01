// Version 71 の調査:長期試験で劉皓が捕らわれた回を同じ種で再現し、捕縛の直前・直後の知らせを書き出す
// HMODE=historic node probe-capture71.cjs <index.html> <seed> [maxYears]
const { chromium } = require('playwright');
(async () => {
  const [html, seed, maxY] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ maxY, hmode }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hmode || 'normal' });
    const F = 'chu', h = c.history, d0 = c.day; let n = 0;
    const cityN = () => c.cities.filter((k) => k.kind !== 'pass' && D.scenario.cityOwners[k.id] === F).length;
    const changes = []; let last = cityN();
    while (c.day - d0 < maxY * 360 && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const k = cityN(); if (k !== last) { changes.push([c.dateText(), last, k]); last = k; }
      if (c.personStatus('vh_liu_hao') === 'captured' || c.isFallen(F)) { for (let i = 0; i < 40; i++) c.update(0.25); break; }
    }
    const fi = c.fallInfo(F); const ruler = D.persons.find((x) => x.id === 'vh_liu_hao');
    return { date: c.dateText(), fall: fi && { ...fi, byName: D.scenario.factions.find((f) => f.id === fi.by)?.name }, rulerStatus: c.personStatus('vh_liu_hao'), rulerFaction: ruler?.factionId, changes: changes.slice(-15), news: c.news.slice(-60).map((x) => x.text) };
  }, { maxY: Number(maxY || 100), hmode: process.env.HMODE || '' });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
