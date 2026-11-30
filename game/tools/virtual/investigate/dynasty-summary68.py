"""Version 68 の長期試験の結果(dynasty-batch.cjs の JSON)をまとめて、Markdown の表を出す。
python3 dynasty-summary68.py <結果のフォルダ> > 表.md"""
import glob, json, os, sys, statistics as st
from collections import Counter
d = sys.argv[1]
runs = []
for p in sorted(glob.glob(os.path.join(d, '*.json'))):
    parts = os.path.basename(p)[:-5].split('-')
    r = json.load(open(p)); r['ver'] = parts[0]; r['yrs'] = int(parts[1]); r['tag'] = '-'.join(parts[2:]); runs.append(r)
avg = lambda xs: round(st.mean(xs), 1) if xs else '—'
def lineage(r):
    # 劉氏の皇統の維持:君主の記録に、血統でない君主がいない(国が続いているあいだ)
    return all(x[3] == 'xuandi' for x in r['rulers'] if x[1])
print('| 版 | 年数 | 回数 | 存続 | 中国統一 | 最大の領土 | 最後の領土 | 皇帝 | 劉氏の皇統の維持 | 天賦の才 | 功臣の子孫 | 新しい人材(100以上) | 諸侯王(反乱) | 朝貢・称藩 | 西域遠征(出兵・勝ち・失敗) | 反乱・内乱・簒奪 | 異常 | セーブ | メモリ | 時間(秒) |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
for ver in ['v67', 'v68']:
    for yrs in [20, 50, 100, 200, 300, 500]:
        g = [r for r in runs if r['ver'] == ver and r['yrs'] == yrs and not r.get('mode')]
        if not g: continue
        T = [r.get('talent') or {} for r in g]
        w = [r['west'] for r in g]; un = [r['unrest'] for r in g]
        print(f"| {ver} | {yrs} | {len(g)} | {sum(r['final']['survived'] for r in g)}/{len(g)} | {sum(1 for r in g if r['unified'])}/{len(g)} | {avg([r['maxCities'] for r in g])} | {avg([r['final']['cities'] for r in g])} | {avg([len(r['emperors']) for r in g])} | {sum(1 for r in g if lineage(r))}/{len(g)} | {sum(r['blood']['prodigies'] for r in g)} | {sum(t.get('founderChildren', 0) for t in T) if ver == 'v68' else '—'} | {sum(t.get('newTalents', 0) for t in T) if ver == 'v68' else '—'}({sum(t.get('notable', 0) for t in T) if ver == 'v68' else '—'}) | {sum(t.get('princesMade', 0) for t in T) if ver == 'v68' else '—'}({sum(t.get('princeRevolts', 0) for t in T) if ver == 'v68' else '—'}) | {sum(sum(1 for x in (r.get('tributary') or []) if x['mine']) for r in g) if ver == 'v68' else '—'} | {sum(x['dispatched'] for x in w)}・{sum(x['won'] for x in w)}・{sum(x['failed'] for x in w)} | {sum((x['rebellions'] or 0) for x in un)}・{sum((x['civilWars'] or 0) for x in un)}・{sum((x['usurpations'] or 0) for x in un)} | {sum(len(r['anomalies']) for r in g)} | {sum(1 for r in g if r['save'].get('ok'))}/{len(g)} | {avg([r['heapMB'] or 0 for r in g])} | {avg([r['sec'] for r in g])} |")
print()
print('| 版 | 年数 | 種 | 条件 | 存続 | 統一 | 最大 | 最後 | 皇帝 | 皇統の維持 | 滅亡 | 最後の君主 |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|')
for r in sorted(runs, key=lambda r: (r['ver'], r['yrs'], r['tag'])):
    print(f"| {r['ver']} | {r['yrs']} | {r['seed']} | {r.get('mode') or '通常'} | {'○' if r['final']['survived'] else '×'} | {'○' if r['unified'] else '×'} | {r['maxCities']} | {r['final']['cities']} | {len(r['emperors'])} | {'○' if lineage(r) else '×'} | {r['fell'] or '—'} | {r['final']['ruler']} |")
print()
v68 = [r for r in runs if r['ver'] == 'v68']
tc = Counter(e['type'] for r in v68 for e in r['emperors'] if e['type'])
print('皇帝の型(Version 68・全回):' + '、'.join(f'{k}{v}' for k, v in tc.most_common()))
ti = Counter(t for r in v68 for t, n in (r.get('tiers') or {}).items() for _ in range(n))
print('皇族の才能の段階(Version 68・全回):' + '、'.join(f'{k}{v}' for k, v in ti.most_common()))
ch = [s for r in v68 for s in r['succession'] if s.get('after')]
if ch:
    pct = lambda a, b: (b - a) / max(1, a) * 100
    print(f"皇帝の交代の前後(Version 68・{len(ch)}回の平均):都市 {avg([s['after']['cities'] - s['before']['cities'] for s in ch])}、兵力 {avg([pct(s['before']['troops'], s['after']['troops']) for s in ch])}%、金 {avg([pct(s['before']['gold'], s['after']['gold']) for s in ch])}%、人口 {avg([pct(s['before']['pop'], s['after']['pop']) for s in ch])}%")
kinds = Counter(k for r in v68 for k, n in ((r.get('talent') or {}).get('byKind') or {}).items() for _ in range(n))
print('新しい人材の種類(Version 68・全回):' + '、'.join(f'{k}{v}' for k, v in kinds.most_common()))
