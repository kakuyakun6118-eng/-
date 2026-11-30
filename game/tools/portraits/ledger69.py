#!/usr/bin/env python3
"""Version 69 の肖像の制作台帳(docs/v69-portrait-ledger.xlsx)。
人物ID・人物名・年齢区分・身分・使用場面・画像ファイル名・制作状況・登録状況を並べる。
制作状況:済=ChatGPTで制作し受け取った/未制作。登録状況:登録済み=public/portraits にあり、ゲームで使う/未登録。
画像そのものはChatGPTで制作する(ここでは作らない。図形の代用画像も作らない)。"""
import json, os, re, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'docs', 'v69-portrait-ledger.xlsx')
have = {os.path.splitext(f)[0] for f in os.listdir(os.path.join(ROOT, 'public', 'portraits'))}
rows = []
seen = set()
def add(pid, name, age, rank, scene, file, done=None):
    if file in seen: return
    seen.add(file)
    reg = os.path.splitext(file)[0] in have
    rows.append([pid, name, age, rank, scene, file, '済' if (done if done is not None else reg) else '未制作', '登録済み' if reg else '未登録'])
# 劉皓の6種類と基本の絵
HAO = [('youth-king', '青年(18〜34歳)', '楚王', '即位の前の宮廷の画面・人物の画面'), ('youth-emperor', '青年(18〜34歳)', '漢皇帝', '若くして即位したときの宮廷の画面・皇帝生活'),
       ('prime-battle', '壮年(35〜59歳)', '戦場', '軍団・会戦の画面'), ('prime-emperor', '壮年(35〜59歳)', '宮廷(漢皇帝)', '宮廷の画面・皇帝生活'),
       ('old-battle', '老年(60歳〜)', '戦場', '軍団・会戦の画面'), ('old-emperor', '老年(60歳〜)', '宮廷(漢皇帝)', '宮廷の画面・皇帝生活'),
       ('youth-battle', '青年(18〜34歳)', '戦場(追加の差分)', '青年期の軍団・会戦の画面')]
add('vh_liu_hao', '劉皓', 'すべて', '基本の絵', '差分の無いとき', 'vh_liu_hao.webp')
for k, a, r, sc in HAO: add('vh_liu_hao', '劉皓', a, r, sc, f'vh_liu_hao--{k}.webp')
# 仮想シナリオの人物
vp = json.load(open(os.path.join(ROOT, 'src', 'data', 'scenarios', 'persons.virtual.json'), encoding='utf-8'))
vp = vp if isinstance(vp, list) else vp['persons']
for p in vp:
    if p['id'] == 'vh_liu_hao': continue
    add(p['id'], p['name'], '基本', p.get('title') or '楚・漢の人物', '人物・宮廷・軍団の画面', p['id'] + '.webp')
# 皇族の年代別(台帳)
for line in open(os.path.join(ROOT, 'docs', 'virtual-portrait-ledger.md'), encoding='utf-8'):
    c = [x.strip() for x in line.strip().strip('|').split('|')]
    if line.startswith('| VR') and len(c) >= 10:
        key = {'幼年': 'child', '青年': 'youth', '壮年': 'prime', '老年': 'old'}.get(c[3], c[3])
        add(c[1], c[2], f'{c[3]}({c[4]})', '皇族', '年齢による切り替え(いまは基本の絵だけを使う)', f'{c[1]}--{key}.webp')
# Version 69 の史実の人物
ex = json.load(open(os.path.join(ROOT, 'src', 'data', 'scenarios', 'persons.extra.json'), encoding='utf-8'))['persons']
for pid in ['tuoba_shiyijian', 'xiao_daocheng', 'yuan_hong', 'xiao_yan', 'erzhu_rong', 'gao_huan', 'yuwen_tai', 'hou_jing', 'chen_baxian', 'gao_yang', 'yuwen_jue', 'yuwen_yong', 'yang_jian']:
    p = next((x for x in ex if x['id'] == pid), None)
    if p: add(pid, p['name'], '基本', p.get('title') or '史実の人物(南北朝)', '人物・事件の画面', pid + '.webp')
# 史実の人物(prompts.json)
pr = json.load(open(os.path.join(ROOT, 'docs', 'portraits', 'prompts.json'), encoding='utf-8'))['prompts']
for k, v in pr.items():
    base = os.path.splitext(k)[0]; pid, _, var = base.partition('@')
    add(pid, v.get('person', '').split('。')[0], f'{var}年の差分' if var else '基本', '史実の人物', '人物・宮廷・軍団の画面', base + '.webp')
# 歴史事件の一枚絵(Version 69。未制作)
for eid, name in [('ev_yongjia311', '永嘉の乱'), ('ev_changan316', '西晋の滅亡'), ('ev_dongjin318', '東晋の成立'), ('ev_houzhao319', '後趙の建国'), ('ev_unify376', '前秦の華北統一'), ('ev_feishui383', '淝水の戦い'), ('ev_beiwei386', '北魏の建国'), ('ev_beifa416', '劉裕の北伐'), ('ev_song420', '劉宋の成立'), ('ev_beiliang439', '北魏の華北統一'), ('ev_liuzhen523', '六鎮の乱'), ('ev_sui581', '隋の建国'), ('ev_sui589', '隋の中国統一')]:
    add(eid, name, '—', '歴史事件の一枚絵', '重要な歴史事件の画面(予定)', eid + '.webp')
wb = Workbook(); ws = wb.active; ws.title = '肖像の台帳'
head = ['人物ID', '人物名', '年齢区分', '身分', '使用場面', '画像ファイル名', '制作状況', '登録状況']
ws.append(head)
for r in rows: ws.append(r)
for i, w in enumerate([22, 28, 22, 26, 36, 36, 10, 10], 1): ws.column_dimensions[chr(64 + i)].width = w
for c in ws[1]: c.font = Font(bold=True); c.fill = PatternFill('solid', fgColor='DDE6F0')
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical='top')
ws.freeze_panes = 'C2'; ws.auto_filter.ref = ws.dimensions
s2 = wb.create_sheet('まとめ')
done = sum(r[6] == '済' for r in rows)
for line in [['全体', len(rows)], ['済(登録済み)', done], ['未制作', len(rows) - done], ['', ''], ['注', '未制作の絵は、ゲームでは同じ人物のいちばん近い差分か、仮のシルエットになります。別の人物の絵は使いません。'], ['注', '劉皓の青年・楚王の絵は、いただく予定の絵を待っています(届けば登録します)。']]:
    s2.append(line)
s2.column_dimensions['A'].width = 16; s2.column_dimensions['B'].width = 100
wb.save(OUT); print(OUT, len(rows), done)
