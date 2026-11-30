#!/usr/bin/env python3
"""Version 69 の長期試験のまとめ(Markdown を標準出力へ)。
  python3 dynasty-summary69.py <v69の結果のフォルダ> [v68の結果のフォルダ]
dynasty-batch.cjs の結果(<版>-<年数>-<種>[-<条件>].json)を読む。"""
import json, glob, os, sys, collections, re
B = sys.argv[1]; B68 = sys.argv[2] if len(sys.argv) > 2 else None
def load(d, ver):
    out = []
    for f in sorted(glob.glob(os.path.join(d, f'{ver}-*.json'))):
        m = re.match(rf'{ver}-(\d+)-([A-Za-z]+\d+)(?:-(\w+))?\.json', os.path.basename(f))
        if not m: continue
        x = json.load(open(f)); x['_y'] = int(m.group(1)); x['_s'] = m.group(2); x['_m'] = m.group(3) or ''
        out.append(x)
    return out
R = load(B, 'v69'); R68 = load(B68, 'v68') if B68 else []
N = [r for r in R if not r['_m']]
P = lambda a, b: f'{a}/{b}({round(100 * a / b) if b else 0}%)'
def surv(r): return not r['fell'] and r['final']['cities'] > 0
def fell_year(r):
    if not r['fell']: return None
    m = re.match(r'(\d+)年', r['fell']); return int(m.group(1)) if m else None
def unified_by(r, y):
    # 統一の旗か、中国本土の8割:統一した年を、10年ごとの記録で見る(無ければ最後の状態)
    return r.get('unified') and (r.get('unifiedYear') or 0) <= y if r.get('unifiedYear') else r.get('unified')
print('# Version 69 長期試験のまとめ\n')
print('- 試験の道具:`tools/virtual/investigate/dynasty-batch.cjs`(観戦のモード `#s=s304v&observe=1&seed=…`。全勢力がAI・同じ種なら同じ結果)と、この `dynasty-summary69.py`。')
print('- 歴史の進め方は、どの回も「A 史実重視」(初期設定)。追加の条件 noHan は、楚のAIを止めて初期の領土にとどめる試験A(史実の再現)。')
print('- 「存続」は、終わりに楚・漢(劉皓の皇統の国)が都市を持っていること。「統一」は、統一の旗か中国本土の都市の8割以上。\n')
# ---- 1. 年数ごとの表 ----
print('## 1. 年数ごとの結果\n')
print('| 年数 | 回数 | 存続 | 中国統一 | 最大の領土 | 最後の領土 | 皇帝(平均) | 劉氏の皇統の維持 | 世代(最大) | 家(平均) | 盛世(回・平均の年) | 異常 | セーブ | メモリMB | 時間(秒) |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
by = collections.defaultdict(list)
for r in N: by[r['_y']].append(r)
for y in sorted(by):
    L = by[y]; n = len(L)
    s = sum(surv(r) for r in L); u = sum(bool(r.get('unified')) for r in L)
    blood = sum(all(e['name'].startswith('劉') for e in r.get('emperors', [])) for r in L)
    gold = [g for r in L for g in r.get('golden', [])]
    gyrs = [((g['endYear'] or (304 + y)) - g['startYear']) for g in gold]
    print(f"| {y} | {n} | {P(s, n)} | {P(u, n)} | {sum(r['maxCities'] for r in L) / n:.1f} | {sum(r['final']['cities'] for r in L) / n:.1f} | {sum(len(r.get('emperors', [])) for r in L) / n:.1f} | {P(blood, n)} | {max(r.get('generations', 0) for r in L)} | {sum(r.get('houses', 0) for r in L) / n:.1f} | {len(gold)}・{(sum(gyrs) / len(gyrs)) if gyrs else 0:.1f} | {sum(len(r['anomalies']) + len(r['errs']) for r in L)} | {sum(bool(r['save'].get('ok')) for r in L)}/{n} | {max(r['heapMB'] or 0 for r in L)} | {sum(r['sec'] for r in L) / n:.0f} |")
# ---- 2. 目標 ----
print('\n## 2. 目標との比べ\n')
def surv_at(L, years):
    ok = [r for r in L if r['_y'] >= years]
    return sum(1 for r in ok if not fell_year(r) or fell_year(r) > 304 + years), len(ok)
for label, yrs, goal in [('建国20年の存続', 20, '100%'), ('100年の王朝存続', 100, '95%以上'), ('300年の王朝存続', 300, '90%以上'), ('500年の王朝存続', 500, '80%以上')]:
    a, b = surv_at(N, yrs); print(f'- {label}(目標{goal}):{P(a, b)}(この年数以上の回で数える)')
u100 = [r for r in N if r['_y'] == 100]
print(f"- 100年以内の中国統一(目標85%以上):{P(sum(bool(r.get('unified')) for r in u100), len(u100))}(100年の回)")
ty = collections.Counter(t for r in N for t in r.get('types9', []) if t)
print(f"- 皇帝の型(全9種類の出現):{len([k for k in ['万能型','覇王型','軍神型','智帝型','明君型','賢帝型','守成型','文化型','外交型'] if ty.get(k)])}種類が出現 — " + '・'.join(f'{k}{v}' for k, v in ty.most_common()))
print(f"- 劉氏の皇統の維持(存続中):{P(sum(all(e['name'].startswith('劉') for e in r.get('emperors', [])) for r in N if surv(r)), sum(surv(r) for r in N))}")
print(f"- 漢の正統の重複適用:{sum(1 for r in N for a in r['anomalies'] if '漢の正統' in a)}件。異常(能力値の範囲・上限)の合計:{sum(len(r['anomalies']) for r in N)}件。エラー:{sum(len(r['errs']) for r in N)}件。セーブ・ロードの異常:{sum(not r['save'].get('ok') for r in N)}件")
# ---- 3. 評価の分布 ----
gr = collections.Counter(e['grade'] for r in N for e in r.get('emperors', []) if e.get('grade'))
print('\n## 3. 皇帝の治世の評価の分布(崩御・退位した皇帝)\n')
print('| 評価 | 人数 |\n|---|---|')
for g in ['千古一帝', '一代雄主', '聖君', '名君', '賢君', '守成の君', '凡君', '暗君', '昏君']: print(f'| {g} | {gr.get(g, 0)} |')
sc = [e['score'] for r in N for e in r.get('emperors', []) if e.get('score') is not None]
if sc: print(f'\n点の平均 {sum(sc) / len(sc):.1f}・最小 {min(sc)}・最大 {max(sc)}(全{len(sc)}人)')
tp = collections.Counter(e['temple'] for r in N for e in r.get('emperors', []) if e.get('temple'))
print(f"\n廟号のある皇帝:{sum(tp.values())}人({'・'.join(f'{k}{v}' for k, v in tp.most_common(12))})")
# 型ごとの行いの違い(平均の8分野)
print('\n## 4. 皇帝の型ごとの評価(8分野の平均)\n')
AR = ['軍事・国防', '領土・国家発展', '経済・財政', '民生・人口', '人材・官僚制度', '文化・教育', '外交・国際的威信', '皇統・国内安定']
print('| 型 | 人数 | ' + ' | '.join(AR) + ' | 総合 |\n|---|---|' + '---|' * (len(AR) + 1))
bt = collections.defaultdict(list)
for r in N:
    for e in r.get('emperors', []):
        if e.get('areas8'): bt[e['type']].append(e)
for t, L in sorted(bt.items(), key=lambda kv: -len(kv[1])):
    print(f"| {t} | {len(L)} | " + ' | '.join(f"{sum(e['areas8'][a] for e in L) / len(L):.0f}" for a in AR) + f" | {sum(e['score'] for e in L) / len(L):.0f} |")
# ---- 5. 500年の歴代皇帝 ----
print('\n## 5. 500年の歴代皇帝(回ごと)\n')
for r in sorted([r for r in N if r['_y'] == 500], key=lambda r: r['_s']):
    print(f"### {r['_s']}({'存続' if surv(r) else '滅亡 ' + str(r['fell'])}・最後の領土{r['final']['cities']}都市・世代{r.get('generations')}・家{r.get('houses')})\n")
    print('| 代 | 名 | 型 | 在位 | 領土 | 評価 | 廟号・諡号 |\n|---|---|---|---|---|---|---|')
    for e in r.get('emperors', []):
        print(f"| {e['gen']} | {e['name']} | {e['type']} | {e['acc']}〜{e['end'] or ''} | {e['cities'][0]}→{e['cities'][1] if e['cities'][1] is not None else ''} | {e['score'] if e['score'] is not None else '在位中'}{'・' + e['grade'] if e.get('grade') else ''} | {(e['temple'] or '') + ('・' if e['temple'] else '') + (e['post'] or '')} |")
    print('\n盛世:' + ('・'.join(f"{g['name']}({g['startYear']}〜{g['endYear'] or ''})" for g in r.get('golden', [])) or 'なし') + '\n')
# ---- 6. 滅亡と停滞 ----
print('## 6. 滅亡した回と、停滞した回\n')
for r in N:
    if not surv(r):
        last = [t for t in r['trace'] if t['cities'] > 0][-1:] or [{}]
        print(f"- 滅亡 {r['_y']}年・{r['_s']}:{r['fell']}(最大{r['maxCities']}都市。直前:{last[0].get('cities')}都市・兵{last[0].get('troops')}・戦争{'・'.join(last[0].get('wars', [])[:3])}・君主の退避{r.get('ruler', {}).get('evac')}・捕縛{r.get('ruler', {}).get('caught')})")
stall = collections.Counter()
for r in N:
    for e in r.get('stall', []):
        for x in e['reasons']: stall[re.sub(r'[(（][^)）]*[)）]|\d+', '', x)] += 1
print('\n停滞の診断の理由(全回・延べ):\n')
for k, v in stall.most_common(12): print(f'- {k}:{v}')
st_runs = [r for r in N if r.get('stallCount', 0) > 0]
print(f"\n停滞の診断のあった回:{len(st_runs)}回(長期の回のうち)。君主の退避の合計 {sum(r.get('ruler', {}).get('evac', 0) for r in N)}・首都への帰還 {sum(r.get('ruler', {}).get('returns', 0) for r in N)}・捕縛 {sum(r.get('ruler', {}).get('caught', 0) for r in N)}")
# ---- 7. 史実の事件 ----
print('\n## 7. 史実の事件の判定(全回の延べ)\n')
LB = {'scheduled': '発生予定', 'historic': '史実発生', 'deferred': '延期', 'altered': '歴史改変', 'cancelled': '消滅', 'changed': '結果変更'}
hist = collections.Counter(); han = 0
for r in N:
    for k, v in (r.get('history') or {}).items(): hist[k] += v
    han += r.get('hanCancelled', 0)
print('・'.join(f'{LB[k]}{hist.get(k, 0)}' for k in LB) + f'(うち楚・漢による消滅 {han})')
A = [r for r in R if r['_m'] == 'noHan']
if A:
    print('\n### 試験A:楚・漢の不介入(楚のAIを止め、初期の領土にとどめる)\n')
    keys = ['changan316', 'dongjin318', 'houzhao319', 'qianyan337', 'fujian351', 'unify376', 'feishui383', 'beiwei386', 'pingcheng398', 'song420']
    print('| 事件 | ' + ' | '.join(r['_s'] for r in A) + ' |\n|---|' + '---|' * len(A))
    for k in keys:
        print(f'| {k} | ' + ' | '.join(next((LB[e[2]] + ('(' + e[3][:20] + ')' if e[2] in ('cancelled', 'deferred') else '') for e in r.get('histEvents', []) if e[0] == k), '—') for r in A) + ' |')
    for r in A: print(f"\n{r['_s']}:" + '・'.join(f'{LB[k]}{v}' for k, v in (r.get('history') or {}).items()))
# ---- 8. メモリ ----
print('\n## 8. メモリ(JavaScriptのヒープ、MB)の推移(500年の回)\n')
for r in [r for r in N if r['_y'] == 500]: print(f"- {r['_s']}:" + '・'.join(f'{y}年 {m}' for y, m in r.get('heapTrace', [])) + f"・終わり {r['heapMB']}")
# ---- 9. Version 68 との比べ ----
if R68:
    print('\n## 9. Version 68 との比べ(同じ種の回)\n')
    print('| 年数 | 種の数 | V68 存続 | V69 存続 | V68 統一 | V69 統一 | V68 最後の領土 | V69 最後の領土 |\n|---|---|---|---|---|---|---|---|')
    m68 = {(r['_y'], r['_s']): r for r in R68 if not r['_m']}
    for y in sorted(by):
        pairs = [(m68[(y, r['_s'])], r) for r in by[y] if (y, r['_s']) in m68]
        if not pairs: continue
        n = len(pairs)
        print(f"| {y} | {n} | {P(sum(surv(a) for a, _ in pairs), n)} | {P(sum(surv(b) for _, b in pairs), n)} | {P(sum(bool(a.get('unified')) for a, _ in pairs), n)} | {P(sum(bool(b.get('unified')) for _, b in pairs), n)} | {sum(a['final']['cities'] for a, _ in pairs) / n:.1f} | {sum(b['final']['cities'] for _, b in pairs) / n:.1f} |")
