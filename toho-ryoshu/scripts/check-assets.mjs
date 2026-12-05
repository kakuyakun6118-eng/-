// 画像素材の検査（第37章）
//  - public/assets 以下の画像と design/illustrations.csv を照合
//  - 制作済み／未制作／一覧にない画像（ファイル名の誤り）／人物IDとフォルダの不一致 を報告
//  - ゲームが読む public/assets/manifest.json と、CSV の「制作状況」列を更新
// 実行: npm run assets:check
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'public/assets');
const csvPath = join(root, 'design/illustrations.csv');

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
const images = walk(assetsDir).filter((p) => /\.(webp|png|jpe?g)$/i.test(p)).map((p) => relative(assetsDir, p).split('\\').join('/'));
const have = new Set(images);

const rows = parseCsv(readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, ''));
const header = rows[0];
const iFile = header.indexOf('ファイル名'), iStatus = header.indexOf('制作状況'), iChar = header.indexOf('人物ID'), iPri = header.indexOf('制作優先度');
const listed = new Set();
const done = [], todo = [];
for (const r of rows.slice(1)) {
  if (!r[iFile]) continue;
  listed.add(r[iFile]);
  // 別形式（png/jpg）で置かれた場合も制作済みとみなす
  const alt = r[iFile].replace(/\.webp$/, '');
  const found = have.has(r[iFile]) || have.has(`${alt}.png`) || have.has(`${alt}.jpg`);
  r[iStatus] = found ? '制作済み' : '未制作';
  (found ? done : todo).push(r);
}
const unknown = images.filter((f) => !listed.has(f) && !listed.has(f.replace(/\.(png|jpe?g)$/i, '.webp')));
// 人物フォルダとファイル名の人物IDが一致しているか
const mismatch = images.filter((f) => {
  const m = f.match(/^(chars|cg)\/(C\d{3})\/[a-z]+_(C\d{3})_/);
  return m && m[2] !== m[3];
});

const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
writeFileSync(csvPath, '\uFEFF' + rows.filter((r) => r.length > 1).map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n');
writeFileSync(join(assetsDir, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), files: images.sort() }, null, 0) + '\n');

const byPri = (list) => Object.entries(list.reduce((a, r) => ((a[r[iPri]] = (a[r[iPri]] ?? 0) + 1), a), {})).sort().map(([k, v]) => `${k}:${v}`).join(' ');
console.log(`制作済み ${done.length} / 全${done.length + todo.length}件`);
console.log(`未制作   ${todo.length}件（${byPri(todo)}）`);
const nextP1 = todo.filter((r) => r[iPri] === 'P1').slice(0, 10);
if (nextP1.length) console.log('次に必要な画像（P1の先頭10件）:\n' + nextP1.map((r) => `  ${r[iChar] || '-'} ${r[iFile]}`).join('\n'));
if (unknown.length) console.log(`⚠ 一覧にない画像 ${unknown.length}件（ファイル名の誤りの可能性）:\n` + unknown.map((f) => '  ' + f).join('\n'));
if (mismatch.length) console.log(`⚠ フォルダとファイル名の人物IDが一致しない画像 ${mismatch.length}件:\n` + mismatch.map((f) => '  ' + f).join('\n'));
if (unknown.length || mismatch.length) process.exitCode = 1;
