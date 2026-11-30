// Version 70 の調査:史実の重要人物の歴史的目標の状態を、数年ごとに書き出す(楚を止める試験A=noHan も選べる)
// node agents70.cjs <index.html> <seed> <toYear> <everyYears> [noHan] [historyMode]
const { chromium } = require('playwright');
(async () => {
  const [html, seed, toYear, every, mode, hm] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear, every, mode, hm }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hm || 'historic' });
    if (mode === 'noHan') D.scenario.factions.find((f) => f.id === 'chu').passive = true;
    const h = c.history; let n = 0; const out = []; let ly = c.calendar().year;
    const snap = () => { const st = h.agents.status; const facs = D.scenario.factions.filter((f) => !f.fallen && !f.passive && c.cities.some((k) => D.scenario.cityOwners[k.id] === f.id)).map((f) => `${f.name}${c.cities.filter((k) => D.scenario.cityOwners[k.id] === f.id).length}`); out.push({ y: c.calendar().year, facs, agents: Object.fromEntries(Object.entries(st).filter(([, v]) => v.state !== 'waiting' && v.state !== 'done').map(([k, v]) => [k, v.state + ':' + v.why.slice(0, 60)])) }); };
    while (c.calendar().year < toYear && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const y = c.calendar().year; if (y !== ly) { ly = y; if ((y - 304) % every === 0) snap(); }
    }
    snap();
    return out;
  }, { toYear: +toYear, every: +every, mode, hm });
  for (const x of r) { console.log(`== ${x.y} ${x.facs.join(' ')}`); for (const [k, v] of Object.entries(x.agents)) console.log(`   ${k}: ${v}`); }
  await b.close();
})();
