// Version 71 の調査:楚・漢の軍団(指揮官・状態・作戦・役割)と、出兵を見送った理由・国家戦略の状態を、指定の年に書き出す
// HMODE=historic [HSTRAT=C] node probe-armies71.cjs <index.html> <seed> <toYear>
const { chromium } = require('playwright');
(async () => {
  const [html, seed, toYear] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 1024, height: 700 } })).newPage();
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
  await p.goto('file://' + html + '#s=s304v&observe=1&seed=' + encodeURIComponent(seed)); await p.waitForFunction(() => window.__goko, null, { timeout: 180000 });
  const r = await p.evaluate(({ toYear, hmode, hstrat }) => {
    const g = window.__goko, c = g.campaign, D = window.__gokoData; c.speed = 0; g.changeSettings({ historyMode: hmode || 'normal' });
    if (hstrat) c.strategy.hanMode = hstrat;
    const h = c.history; let n = 0;
    while (c.calendar().year < toYear && n++ < 2e7) {
      const aw = h.awaiting; if (aw) { const ro = aw.roles(h.ctx()); const role = Object.keys(aw.choices).find((k) => ro[k] === c.playerFactionId) ?? Object.keys(aw.choices).find((k) => ro[k]); h.choose(aw.id, h.aiPick(aw, ro, role)); }
      h.queue = h.queue.filter((q) => q.mode === 'decide');
      if (c.speed === 0) { for (const ev of c.events.filter((e) => e.status === 'pending')) { const st = window.__gokoSetup(ev); if (st) c.applyBattleResult(window.__gokoAuto(st)); else c.setEventStatus(ev.battleId, 'cancelled'); } for (const s of c.armies) if (s.status === 'fighting' && !c.openEventOfArmy(s.army.id)) s.status = 'camping'; if (c.spoils.pending) c.resolveCapture('preserve', true); c.speed = 8; }
      c.update(0.25);
    }
    const F = 'chu', st = c.strategy;
    const pn = (id) => D.persons.find((x) => x.id === id)?.name ?? '-';
    const armies = c.armies.filter((s) => s.army.factionId === F).map((s) => ({ name: s.army.name, cmd: pn(s.army.commanderId), troops: s.army.troops.infantry + s.army.troops.cavalry + s.army.troops.archer, status: s.status, op: st.opOf(s.army.id)?.targetCityId ?? null, role: st.armyRole?.(s.army.id) ?? null, at: [s.army.lon.toFixed(1), s.army.lat.toFixed(1)] }));
    const hao = D.persons.find((x) => x.id === 'vh_liu_hao');
    return { date: c.dateText(), phase: st.hanPhase(F), label: st.hanPhaseLabel(F), sub: st.hanSub?.(F), share: st.jiangnanShare?.(F), hao: { status: c.personStatus('vh_liu_hao'), role: hao?.role, loc: c.placement.locationOf('vh_liu_hao') }, wars: D.scenario.factions.filter((x) => !x.fallen && c.atWar(F, x.id)).map((x) => x.name), rel: { jin: c.relationOf(F, 'jin') }, armies, notLaunched: st.stats[F]?.notLaunched, aborted: st.stats[F]?.aborted, opp: st.hanState[F]?.opp, goal: [...(st.hanGoalSet?.[F] ?? [])] };
  }, { toYear: Number(toYear), hmode: process.env.HMODE || '', hstrat: process.env.HSTRAT || '' });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
