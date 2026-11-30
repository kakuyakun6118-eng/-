#!/usr/bin/env python3
"""史実の歴史事件の文書と台帳を作る(Version 70。Version 69 の版は events_doc.py)。
  python3 tools/virtual/history/events_doc.py <defs.json> [長期試験の結果のフォルダ]
defs.json は tools/virtual/history/dump-defs.cjs で、ゲームから書き出した事件の一覧。
出すもの:docs/v70-historical-events.md・docs/v70-historical-event-ledger.xlsx(結果のフォルダがあれば、事件ごとの判定の集計も)"""
import json, os, sys, glob, collections
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', '..')
defs = json.load(open(sys.argv[1], encoding='utf-8'))
batch = sys.argv[2] if len(sys.argv) > 2 else None
data = {e['id']: e for e in json.load(open(os.path.join(ROOT, 'src', 'data', 'rules', 'historicalEvents.json'), encoding='utf-8'))['events']}
ERA = [(1, 304, 316, '西晋の崩壊'), (2, 317, 350, '前趙・後趙の興亡'), (3, 351, 383, '前秦・前燕の興亡'), (4, 384, 409, '前秦の崩壊と諸国の再興'), (5, 410, 439, '劉裕の北伐と南北朝の成立'), (6, 440, 589, '南北朝の興亡')]
def era(y):
    for n, a, b, l in ERA:
        if a <= y <= b: return n, l
    return 0, '開始前(301〜303)'
S7 = {'before': '発生前', 'ready': '発生条件成立', 'onTime': '史実通り発生', 'shifted': '時期変更で発生', 'contentChanged': '内容変更で発生', 'erased': '歴史改変により消滅', 'unmet': '発生条件不足'}
CA = {'han': '楚・漢の介入', 'ai': 'ほかの国のAI', 'impl': '実装の不足'}
class _L(dict):
    def __getitem__(self, k):
        a, _, b = k.partition('/'); return S7.get(a, a) + (f'({CA.get(b, b)})' if b else '')
LABEL = _L()
stats = collections.defaultdict(collections.Counter); runs = 0
if batch:
    for f in glob.glob(os.path.join(batch, 'v70-*.json')):
        d = json.load(open(f)); runs += 1
        for e in d.get('state7', []): stats[e[0]][e[2] + ('/' + e[3] if e[3] else '')] += 1
# 文書
L = ['# Version 70 史実連動型の歴史事件', '', '仮想シナリオ「炎漢再興」で、楚・漢(劉皓と子孫の国)以外の国に起こる史実の事件の一覧です。',
     '史実のシナリオの事件(Version 37〜66 で作ったもの)70件と、Version 69・70 で加えたデータの事件60件(Version 70 で柔然の興り・北魏の柔然遠征・元嘉の治・孝文帝の改革の4件)(src/data/rules/historicalEvents.json)を合わせた、全' + str(len(defs)) + '件です。', '',
     '- 史実の年月に達しただけでは起こりません。関係する国・人物・都市・前提の事件の条件がそろったときに起こります。',
     '- 主要人物が楚・漢に仕えている・捕らわれているとき、楚・漢の国そのものが主役のときは、「楚・漢による歴史改変」で消滅します(強制的に移籍・独立させない)。',
     '- 事件の結果で楚・漢の都市や人物が動いたら、もとに戻します(楚・漢を史実のために負けさせない。戦いで失うことは別)。',
     '- 都市の持ち主を事件だけで変えるのは、戦いを伴わない政権交代(禅譲・降伏)だけです。征服は、宣戦と国家目標(目標の都市)で実際の軍団に行わせます。',
     '- 人物を事件で強制的に死なせません(王猛の死・太武帝の死・文帝の弑逆などは、亡くなったあとで起こる事件か、宮廷の混乱として扱う)。',
     '- 歴史の進め方:A 史実重視(初期設定)・B 歴史改変・C 完全仮想(史実の事件を起こさない)。開始のときに選べ、セーブに残ります。前の版の「自由歴史」も残しています。', '']
cnt_era = collections.Counter(era(d['year'])[1] for d in defs)
L += ['## 年代ごとの件数', '', '| 時代 | 件数 |', '|---|---|'] + [f'| {l} | {cnt_era.get(l, 0)} |' for _, _, _, l in [(0, 0, 0, '開始前(301〜303)')] + ERA] + ['']
kinds = collections.Counter(data[d['id']]['kind'] for d in defs if d['id'] in data)
L += ['## データの事件の種類', '', '| 種類 | 件数 |', '|---|---|'] + [f'| {k} | {v} |' for k, v in kinds.most_common()] + ['']
L += ['## 事件の一覧', '', '「データ」は Version 69・70 で加えた事件。「扱い」は、ゲームでの扱いと史実の違い。' + (f'「試験の判定」は、長期試験{runs}回での7つの状態(原因)の数。' if runs else ''), '']
L += ['| 年月 | 事件 | 時代 | 種類 | 人物 | 出典 | データ | 扱い' + (' | 試験の判定' if runs else '') + ' |', '|---|---|---|---|---|---|---|---' + ('|---' if runs else '') + '|']
for d in defs:
    m = data.get(d['id'], {})
    st = '・'.join(f'{LABEL[k]}{v}' for k, v in stats[d['id']].most_common()) if runs else ''
    L.append(f"| {d['year']}年{d['month']}月 | {d['name']} | {era(d['year'])[1]} | {m.get('kind', '')} | {'・'.join(d['persons'][:3])} | {'、'.join(d['sources'][:3])} | {'○' if d['data'] else ''} | {m.get('diff', '')}" + (f' | {st}' if runs else '') + ' |')
L += ['', '## 未実装の事件', '', '- 柔然:Version 70 で国として加え、402年の可汗の即位を事件にした(地図は北へ広げていない)。', '- 589年より後(隋・唐):今回は対象外。事件はデータ(JSON)なので、同じ形で足せる。',
      '- 東晋の再興(405年)・司馬睿の晋王即位(317年)・前涼の滅亡(376年):既存の事件(劉裕の挙兵・東晋の成立・前秦の華北統一)が同じ出来事を受け持つため、重ねて作っていない。',
      '- 災害:Version 70 で災害の仕組み(src/sim/empire.ts)を作った。個々の史実の災害を年を決めた事件にはしていない。', '']
open(os.path.join(ROOT, 'docs', 'v70-historical-events.md'), 'w', encoding='utf-8').write('\n'.join(L) + '\n')
# 台帳
wb = Workbook(); ws = wb.active; ws.title = '歴史事件の台帳'
head = ['イベントID', 'イベント名', '史実の年', '月', '時代', '種類', '関係人物', '史料・参考文献', 'Version 69・70 で追加', '重要度', '史実の出来事', 'ゲームでの扱い(史実との相違点)'] + (['試験の判定(7つの状態・回数)'] if runs else [])
ws.append(head)
for d in defs:
    m = data.get(d['id'], {})
    ws.append([d['id'], d['name'], d['year'], d['month'], era(d['year'])[1], m.get('kind', ''), '・'.join(d['persons']), '、'.join(d['sources']), '○' if d['data'] else '', d.get('importance', ''), d['history'], m.get('diff', '')] + (['・'.join(f'{LABEL[k]}{v}' for k, v in stats[d['id']].most_common())] if runs else []))
for c in ws[1]: c.font = Font(bold=True); c.fill = PatternFill('solid', fgColor='DDE6F0')
for i, w in enumerate([16, 34, 8, 5, 22, 16, 24, 40, 10, 8, 60, 50, 40], 1): ws.column_dimensions[chr(64 + i)].width = w
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical='top')
ws.freeze_panes = 'C2'; ws.auto_filter.ref = ws.dimensions
wb.save(os.path.join(ROOT, 'docs', 'v70-historical-event-ledger.xlsx'))
print(len(defs), 'events', runs, 'runs')
