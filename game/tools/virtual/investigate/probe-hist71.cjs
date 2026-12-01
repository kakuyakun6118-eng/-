// Version 71 の調査:史実の国が早く滅びる・史実の建国者が国を建てない理由を、5年ごとに書き出す
// HMODE=historic node probe-hist71.cjs <index.html> <seed> <toYear> [mode: noChu]
const { chromium } = require('playwright');
(async () => {
  const [html, seed, toYear, mode] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear, mode, hmode }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hmode || 'normal' });
    const F = 'chu';
    if (mode === 'noChu') { for (const k of c.cities) if (D.scenario.cityOwners[k.id] === F) D.scenario.cityOwners[k.id] = 'jin'; for (const x of D.persons.filter((x) => x.factionId === F)) { x.factionId = ''; if (c.personStatus(x.id) !== 'dead') c.court.kill(x.id, 'illness', '試験'); } const cf = D.scenario.factions.find((f) => f.id === F); cf.fallen = true; cf.passive = true; }
    const h = c.history; let n = 0; const out = []; let ly = c.calendar().year;
    const fn = (f) => D.scenario.factions.find((x) => x.id === f)?.name ?? f;
    const snap = () => {
      const own = {}; for (const k of c.cities) { if (k.kind === 'pass') continue; const o = D.scenario.cityOwners[k.id]; own[o] = (own[o] ?? 0) + 1; }
      const ag = {}; for (const [id, st] of Object.entries(h.agents.status ?? {})) if (st.state !== 'done' && st.state !== 'waiting') { const p = D.persons.find((x) => x.id === id); ag[p?.name ?? id] = `${st.state}:${(st.why ?? '').slice(0, 50)}@${fn(p?.factionId)}/${c.personStatus(id)}`; }
      return { date: c.dateText(), top: Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f, k]) => `${fn(f)}(${c.rulerOf(f)?.name ?? '-'})${k}`).join(' '), agents: ag };
    };
    while (c.calendar().year < toYear && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const y = c.calendar().year; if (y !== ly) { ly = y; if (y % 5 === 0) out.push(snap()); }
    }
    const fell = Object.entries(D.scenario.factions.reduce((m, f) => { const fi = c.fallInfo(f.id); if (fi) m[f.name] = `${Math.floor(fi.day / 360) + 304}年 by ${fn(fi.by)}`; return m; }, {}));
    return { out, fell };
  }, { toYear: Number(toYear), mode, hmode: process.env.HMODE || '' });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
