#!/usr/bin/env python3
"""Version 70 の長期試験のまとめ(Markdown を標準出力へ)。
  python3 dynasty-summary70.py <v70の結果のフォルダ> [v69の結果のフォルダ]
dynasty-batch.cjs の結果(<版>-<年数>-<種>[-<条件>].json)を読む。結果を選ばず、すべての回を数える。"""
import json, glob, os, sys, collections, re
B = sys.argv[1]; B69 = sys.argv[2] if len(sys.argv) > 2 else None
def load(d, ver):
    out = []
    for f in sorted(glob.glob(os.path.join(d, f'{ver}-*.json'))):
        m = re.match(rf'{ver}-(\d+)-([A-Za-z]+\d+)(?:-(\w+))?\.json', os.path.basename(f))
        if not m: continue
        x = json.load(open(f)); x['_y'] = int(m.group(1)); x['_s'] = m.group(2); x['_m'] = m.group(3) or ''
        out.append(x)
    return out
R = load(B, 'v70'); R69 = load(B69, 'v69') if B69 else []
N = [r for r in R if not r['_m'] and not re.match(r'[abcde]\d', r['_s'])]
T = [r for r in R if re.match(r'[abcde]\d', r['_s'])]
P = lambda a, b: f'{a}/{b}({round(100 * a / b) if b else 0}%)'
def fell_year(r):
    if not r.get('fell'): return None
    m = re.match(r'(\d+)年', r['fell']); return int(m.group(1)) if m else None
def surv(r): return not r.get('fell') and r['final']['cities'] > 0
def alive_at(r, years):
    fy = fell_year(r); return fy is None or fy > 304 + years
print('# Version 70 長期試験のまとめ\n')
print('- 試験の道具:`tools/virtual/investigate/dynasty-batch.cjs`(観戦のモード。全勢力がAI・同じ種なら同じ結果。プレイヤーの国が滅んでも検証は止まらない)と、この `dynasty-summary70.py`。')
print('- 歴史の進め方は、どの回も初期設定の「史実重視」(Version 69 の試験は「歴史改変(当時の名は史実・仮想混合)」で行った。比べるときの違いに注意)。')
print('- 結果は選んでいません(すべての回を数える)。「存続」は終わりに楚・漢が都市を持つこと、「統一」は統一の旗か中国本土の8割。\n')

# ---- 1 ----
print('## 1. 年数ごとの結果\n')
print('| 年数 | 回数 | 存続 | 中国統一 | 最大の領土 | 最後の領土 | 皇帝(平均) | 最初の即位(平均の年) | 劉氏の皇統 | 世代(最大) | 盛世(回) | 災害(平均) | 改革(平均) | 異常 | セーブ | メモリMB | 時間(秒) |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
by = collections.defaultdict(list)
for r in N: by[r['_y']].append(r)
for y in sorted(by):
    L = by[y]; n = len(L)
    ey = [r['emperorYear'] for r in L if r.get('emperorYear')]
    blood = sum(all(e['name'].startswith('劉') for e in r.get('emperors', [])) for r in L)
    print(f"| {y} | {n} | {P(sum(surv(r) for r in L), n)} | {P(sum(bool(r.get('unified')) for r in L), n)} | {sum(r['maxCities'] for r in L) / n:.1f} | {sum(r['final']['cities'] for r in L) / n:.1f} | {sum(len(r.get('emperors', [])) for r in L) / n:.1f} | {(sum(ey) / len(ey)) if ey else 0:.0f}({len(ey)}回) | {P(blood, n)} | {max(r.get('generations', 0) for r in L)} | {sum(len(r.get('golden', [])) for r in L)} | {sum(len(r.get('empire', {}).get('disasters', [])) for r in L) / n:.1f} | {sum(len(r.get('empire', {}).get('reforms', {})) for r in L) / n:.1f} | {sum(len(r['anomalies']) + len(r['errs']) for r in L)} | {sum(bool(r['save'].get('ok')) for r in L)}/{n} | {max(r['heapMB'] or 0 for r in L)} | {sum(r['sec'] for r in L) / n:.0f} |")

# ---- 2 ----
print('\n## 2. 存続率の推移(同じ試験の20年・50年・100年の時点)\n')
print('| 試験の年数 | 回数 | 20年の時点 | 50年の時点 | 100年の時点 | 200年の時点 | 300年の時点 | 終わり |')
print('|---|---|---|---|---|---|---|---|')
for y in sorted(by):
    L = by[y]; n = len(L)
    cell = lambda k: P(sum(alive_at(r, k) for r in L), n) if y >= k else '—'
    print(f"| {y} | {n} | {cell(20)} | {cell(50)} | {cell(100)} | {cell(200)} | {cell(300)} | {P(sum(surv(r) for r in L), n)} |")

# ---- 3 ----
print('\n## 3. 達成目標との比べ\n')
def at(k): L = [r for r in N if r['_y'] >= k]; return sum(alive_at(r, k) for r in L), len(L)
u100 = [r for r in N if r['_y'] == 100]
ty = collections.Counter(t for r in N for t in r.get('types9', []) if t)
nine = ['万能型', '覇王型', '軍神型', '智帝型', '明縁型', '明君型', '賢帝型', '守成型', '文化型', '外交型']
types_seen = len([k for k in ['万能型', '覇王型', '軍神型', '智帝型', '明君型', '賢帝型', '守成型', '文化型', '外交型'] if ty.get(k)])
tc_n = sum(r.get('traitCheck', {}).get('n', 0) for r in N); tc_ok = sum(r.get('traitCheck', {}).get('ok', 0) for r in N)
# 不合理な長期停滞:統一の前(段階1〜4)に、40年続けて都市の数が変わらない(休戦・内政の期間を含めて数える厳しい見方)
def long_stall(r):
    run = 0; prev = None
    for t in r.get('trace', []):
        if t.get('phase') == 5 or t.get('phase') is None: run = 0; prev = t['cities']; continue
        run = run + 1 if t['cities'] == prev else 0; prev = t['cities']
        if run >= 40: return True
    return False
stalls = [r['_s'] for r in N if long_stall(r)]
dup = sum(len(r.get('dupPersons', [])) for r in N); rev = sum(len(r.get('revived', [])) for r in N)
rows = [
    ('建国20年の存続率', '100%', P(*at(20))), ('建国50年の存続率', '95%以上', P(*at(50))), ('建国100年の存続率', '95%以上', P(*at(100))),
    ('100年以内の中国統一率', '90%以上', P(sum(bool(r.get('unified')) for r in u100), len(u100)) + '(100年の回)'),
    ('300年の存続率', '95%以上', P(*at(300))), ('500年の存続率', '90%以上', P(*at(500))),
    ('存続中の劉氏皇統維持率', '100%', P(sum(all(e['name'].startswith('劉') for e in r.get('emperors', [])) for r in N if surv(r)), sum(surv(r) for r in N))),
    ('皇帝の型', '全9種類', f'{types_seen}種類(' + '・'.join(f'{k}{v}' for k, v in ty.most_common()) + ')'),
    ('皇帝の固有特性の正常適用', '100%', P(tc_ok, tc_n)),
    ('不合理な長期停滞(統一の前に40年都市が変わらない)', '0件', f'{len(stalls)}件' + (f'({"・".join(stalls)})' if stalls else '')),
    ('セーブ・ロードの異常', '0件', f"{sum(not r['save'].get('ok') for r in N)}件"),
    ('人物の重複・復活', '0件', f'重複{dup}件・復活{rev}件'),
]
print('| 項目 | 目標 | 結果 |\n|---|---|---|')
for a, b, c in rows: print(f'| {a} | {b} | {c} |')

# ---- 4 ----
gr = collections.Counter(e['grade'] for r in N for e in r.get('emperors', []) if e.get('grade'))
print('\n## 4. 皇帝の評価の分布(崩御・退位した皇帝)\n')
print('| 評価 | 人数 |\n|---|---|')
for g in ['聖君', '雄主', '名君', '賢君', '中興の君', '守成の君', '凡君', '暗君', '暴君', '亡国の君']: print(f'| {g} | {gr.get(g, 0)} |')
other = {k: v for k, v in gr.items() if k not in ['聖君', '雄主', '名君', '賢君', '中興の君', '守成の君', '凡君', '暗君', '暴君', '亡国の君']}
if other: print(f'| (前の版の区分) | {sum(other.values())} |')
sc = [e['score'] for r in N for e in r.get('emperors', []) if e.get('score') is not None]
if sc:
    sd = (sum((x - sum(sc) / len(sc)) ** 2 for x in sc) / len(sc)) ** 0.5
    print(f'\n点の平均 {sum(sc) / len(sc):.1f}・標準偏差 {sd:.1f}・最小 {min(sc)}・最大 {max(sc)}(全{len(sc)}人)')
earned = collections.Counter(t for r in N for e in r.get('emperors', []) for t in (e.get('traits') or [])[-2:])

# ---- 5 ----
print('\n## 5. 500年の歴代皇帝(回ごと)\n')
for r in [r for r in N if r['_y'] == 500]:
    print(f"### {r['_s']}({'存続' if surv(r) else '滅亡'}・最後の領土{r['final']['cities']}都市・最初の即位{r.get('emperorYear')}年)\n")
    print('| 代 | 名 | 型 | 在位 | 領土 | 評価 | 廟号・諡号 | 固有特性 |\n|---|---|---|---|---|---|---|---|')
    for e in r.get('emperors', []):
        print(f"| {e['gen']} | {e['name']} | {e['type']} | {e['acc']}〜{e['end'] or ''} | {e['cities'][0]}→{e['cities'][1] if e['cities'][1] is not None else ''} | {e['score'] if e['score'] is not None else '在位中'}{('・' + e['grade']) if e.get('grade') else ''} | {(e['temple'] or '') + ('・' if e['temple'] else '') + (e['post'] or '')} | {'・'.join(e.get('traits') or [])} |")
    print()

# ---- 6 ----
print('## 6. 滅亡した回(失敗した試験も除外しない)\n')
for r in [r for r in N if not surv(r)]:
    tr = r.get('trace', []); last = tr[-1] if tr else {}
    fy = fell_year(r) or 0
    before = [t for t in tr if t['y'] <= fy][-1:] or [last]
    b0 = before[0]
    print(f"- **{r['_y']}年・{r['_s']}**:{r['fell']}に滅亡(最大{r['maxCities']}都市)。直前:{b0.get('cities')}都市・兵{b0.get('troops')}・金{b0.get('gold')}・君主{b0.get('ruler')}・方針{b0.get('posture')}・戦争の相手{'・'.join(b0.get('wars', [])[:4]) or 'なし'}・君主の退避{r.get('ruler', {}).get('evac', 0)}・捕縛{r.get('ruler', {}).get('caught', 0)}")
    for l in (b0.get('log') or [])[-3:]: print(f'  - 判断の記録:{l[:150]}')

# ---- 7 ----
print('\n## 7. 停滞の検知(全回・延べ)\n')
kc = collections.Counter(); rest = collections.Counter()
for r in N:
    for e in r.get('hanStall', []):
        for k in e['kinds']: kc[re.sub(r'「.*?」|\(.*?\)', '', k)] += 1
        rest['停滞に数えない(' + re.sub(r'\(.*', '', e['rest']) + ')' if e['rest'] else '見直しをした'] += 1
for k, v in kc.most_common(): print(f'- {k}:{v}')
print('- 扱い:' + '・'.join(f'{k}{v}' for k, v in rest.most_common()))

# ---- 8 ----
print('\n## 8. 帝国の運営(楚・漢。全回の合計)\n')
dk = collections.Counter(d[1] for r in N for d in r.get('empire', {}).get('disasters', []))
dc = collections.Counter(d[2] for r in N for d in r.get('empire', {}).get('disasters', []))
pk = collections.Counter(p[1] for r in N for p in r.get('empire', {}).get('politics', []))
rk = collections.Counter(k for r in N for k in r.get('empire', {}).get('reforms', {}))
print('- 災害:' + '・'.join(f'{k}{v}' for k, v in dk.most_common()) + '。対応:' + '・'.join(f'{ {"relief": "救済", "tax": "減税", "none": "放置"}.get(k, k)}{v}' for k, v in dc.most_common()))
print('- 制度の改革:' + '・'.join(f'{k}{v}' for k, v in rk.most_common()))
print('- 宮廷政治:' + '・'.join(f'{k}{v}' for k, v in pk.most_common()))
print('- 盛世:' + '・'.join(collections.Counter(g['name'] for r in N for g in r.get('golden', [])).keys()) if any(r.get('golden') for r in N) else '- 盛世:なし')

# ---- 9 ----
print('\n## 9. 史実の再現の試験(A〜E。各3回・150年・史実重視)\n')
names = {'a': 'A 楚・漢が他国へ介入しない(楚のAIを止める)', 'b': 'B 楚・漢が荊州の周辺だけで動く', 'c': 'C 楚・漢が統一をめざす(ふつう)', 'd': 'D 劉皓が早く亡くなる(2年目)', 'e': 'E 楚・漢がいない(史実の比べ)'}
print('| 試験 | 回 | 史実通り | 時期変更 | 内容変更 | 歴史改変により消滅(楚・漢) | 発生条件不足(ほかの国のAI) | 発生条件不足(実装の不足) | 発生前 | 再現率 | 建国した史実の人物 |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for k in 'abcde':
    L = [r for r in T if r['_s'].startswith(k)]
    for r in L:
        s7 = r.get('state7', [])
        c = collections.Counter((x[2], x[3]) for x in s7)
        on = sum(v for (s, _), v in c.items() if s == 'onTime'); sh = sum(v for (s, _), v in c.items() if s == 'shifted'); ch = sum(v for (s, _), v in c.items() if s == 'contentChanged')
        er = sum(v for (s, _), v in c.items() if s == 'erased'); ua = c.get(('unmet', 'ai'), 0); ui = c.get(('unmet', 'impl'), 0); bf = sum(v for (s, _), v in c.items() if s in ('before', 'ready'))
        due = on + sh + ch + er + ua + ui
        rate = f'{round(100 * (on + sh) / due) if due else 0}%(起きる時期の{due}件のうち)'
        fd = [k2 for k2, v in r.get('agents', {}).items() if v[0] == 'founded']
        print(f"| {names[k]} | {r['_s']} | {on} | {sh} | {ch} | {er} | {ua} | {ui} | {bf} | {rate} | {'・'.join(fd) or 'なし'} |")
print('\n再現率 = (史実通り+時期変更で発生)÷(150年のうちに起きる時期の来た史実の事件)。発生条件を満たさなかった事件も、分母から除いていません。')

# ---- 10 ----
print('\n## 10. メモリ(JavaScriptのヒープ、MB)の推移(500年の回)\n')
for r in [r for r in N if r['_y'] == 500]:
    print(f"- {r['_s']}:" + '・'.join(f'{y}年 {m}' for y, m in r.get('heapTrace', [])) + f"・終わり {r['heapMB']}")

# ---- 11 ----
if R69:
    print('\n## 11. Version 69 との比べ(同じ種の回)\n')
    print('| 年数 | 種の数 | V69 存続 | V70 存続 | V69 統一 | V70 統一 | V69 最後の領土 | V70 最後の領土 | V69 最初の即位 | V70 最初の即位 |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    m69 = {(r['_y'], r['_s']): r for r in R69 if not r['_m']}
    for y in sorted(by):
        pairs = [(m69[(y, r['_s'])], r) for r in by[y] if (y, r['_s']) in m69]
        if not pairs: continue
        n = len(pairs)
        def ey(rr): e = rr.get('emperors') or []; return e[0]['acc'] if e else None
        e69 = [ey(a) for a, _ in pairs if ey(a)]; e70 = [ey(b) for _, b in pairs if ey(b)]
        print(f"| {y} | {n} | {P(sum(surv(a) for a, _ in pairs), n)} | {P(sum(surv(b) for _, b in pairs), n)} | {P(sum(bool(a.get('unified')) for a, _ in pairs), n)} | {P(sum(bool(b.get('unified')) for _, b in pairs), n)} | {sum(a['final']['cities'] for a, _ in pairs) / n:.1f} | {sum(b['final']['cities'] for _, b in pairs) / n:.1f} | {(sum(e69) / len(e69)) if e69 else 0:.0f}({len(e69)}) | {(sum(e70) / len(e70)) if e70 else 0:.0f}({len(e70)}) |")
