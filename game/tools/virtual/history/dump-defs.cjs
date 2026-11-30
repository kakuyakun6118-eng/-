const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await (await b.newContext()).newPage();
  await p.goto('file://' + process.argv[2] + '#s=s304v&observe=1&seed=x'); await p.waitForFunction(() => window.__goko, null, { timeout: 120000 });
  const r = await p.evaluate(() => { const h = window.__goko.campaign.history; const D = window.__gokoData;
    return h.defs.filter(d => !d.virtual).map(d => ({ id: d.id, name: d.name, year: d.year, month: d.month, data: !!d.scenarios, persons: d.persons.map(id => D.persons.find(x => x.id === id)?.name ?? id), sources: d.sources, history: d.history, importance: d.importance })); });
  fs.writeFileSync(process.argv[3], JSON.stringify(r)); console.log(r.length); await b.close();
})();
