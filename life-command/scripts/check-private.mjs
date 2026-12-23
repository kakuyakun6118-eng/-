// 使い方: node scripts/check-private.mjs <非公開の初期データ.json>
// 初期データの固有の文字列・金額が、公開される可能性のあるファイル
// (切りのよい金額は個人を示さないので除く。Git管理対象とビルド結果)に混ざっていないか調べる。
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const src = process.argv[2];
if (!src) { console.error("初期データのファイルを指定してください"); process.exit(2); }
const s = JSON.parse(readFileSync(src, "utf8")).state;
const words = new Set();
const add = (v, min = 4) => { if (v === null || v === undefined || v === "") return; const t = String(v); if (t.length >= min) words.add(t); };
s.goals.forEach((g) => { [g.title, g.description, g.criteria].forEach((x) => add(x)); g.fields.forEach((f) => add(f.value)); g.refs.forEach((r) => add(r.body)); });
s.todos.forEach((t) => add(t.title, 6));
s.assets.forEach((a) => { if (a.value % 100000) add(a.value, 6); add(a.pnl === null ? null : Math.abs(a.pnl), 5); });
s.holdings.forEach((h) => { add(h.name, 3); add(h.value, 6); });
add(s.property.location); add(s.property.memo);
s.certs.forEach((c) => add(c.name));
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = execSync("git ls-files -co --exclude-standard", { encoding: "utf8" }).trim().split("\n").filter(existsSync).concat(existsSync("dist") ? walk("dist") : []);
let bad = 0;
for (const f of files) { const t = readFileSync(f, "utf8"); for (const w of words) if (t.includes(w)) { bad++; console.error(`NG ${f}: 「${w.slice(0, 20)}」`); } }
console.log(`${files.length}ファイル × ${words.size}語を検査: ${bad ? `${bad}件見つかりました` : "混入なし"}`);
process.exit(bad ? 1 : 0);
