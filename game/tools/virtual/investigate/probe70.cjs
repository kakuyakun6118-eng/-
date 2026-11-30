// Version 70 の調査:種を決めて観戦のモードで指定の年まで進め、楚・漢のまわりの国の力・関係・届くか・停滞の診断を書き出す
// node probe70.cjs <index.html> <seed> <year> [out.json]
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [html, seed, toYear, outp] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: 'normal' });
    const F = 'chu', h = c.history; let n = 0; const S = c.strategy;
    const timeline = []; let ly = c.calendar().year;
    while (c.calendar().year < toYear && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
      const y = c.calendar().year; if (y !== ly) { ly = y; timeline.push([y, S.citiesOf(F).filter((k) => k.kind !== 'pass').length]); }
    }
    const prof = S.profileOf ? S.profileOf(F) : null;
    const facs = D.scenario.factions.filter((x) => !x.fallen && S.citiesOf(x.id).length > 0).map((x) => ({ id: x.id, name: x.name, cities: S.citiesOf(x.id).filter((k) => k.kind !== 'pass').length, str: Math.round(S.strengthOf(x.id)), rel: x.id === F ? '-' : c.relationOf(F, x.id), overlord: c.diplo.overlord[x.id] ?? null, neighbor: x.id === F ? null : c.diplo.neighbors(F, x.id), passive: !!x.passive, list: S.citiesOf(x.id).length <= 6 ? S.citiesOf(x.id).map((k) => `${k.name}(${k.lon.toFixed(1)},${k.lat.toFixed(1)})`) : undefined, reach: x.id === F ? null : S.reachable(F, x.id, S['profile']()) }));
    const armies = c.armies.filter((s) => s.army.factionId === F).map((s) => ({ id: s.army.id, cmd: s.army.commanderId, troops: s.army.troops.infantry + s.army.troops.cavalry + s.army.troops.archer, status: s.status, at: s.cityId ?? null }));
    const mine = S.citiesOf(F).map((k) => k.id);
    const posture = S.posture?.[F];
    return { date: c.dateText(), timeline, facs, armies, mine, posture, stall: (S.stallLog?.[F] ?? []).slice(-2), log: (S.log ?? []).filter((l) => l.factionId === F).slice(-40).map((l) => l.date + ' ' + l.text.slice(0, 160)), rank: c.court.rankOf(F), title: D.scenario.factions.find((x) => x.id === F).title };
  }, { toYear: Number(toYear) });
  const s = JSON.stringify(r, null, 1); if (outp) fs.writeFileSync(outp, s); else console.log(s);
  await b.close();
})();
