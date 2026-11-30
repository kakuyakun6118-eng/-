#!/usr/bin/env python3
"""ChatGPTに肖像を作ってもらうための、未制作の人物の一覧(Excel)を作る。
  python3 tools/portraits/request_list.py [出力先.xlsx]
読むもの:
  docs/virtual-portrait-ledger.md   … 仮想シナリオ「炎漢再興」の人物(VH)・皇族の年代別(VR)
  docs/portraits/prompts.json       … 史実の人物の顔の設計と装い
  public/portraits/                 … 置いてある画像(あるものは「済」として一覧から外す)
"""
import json, os, re, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'docs', 'portrait-request-list.xlsx')
have = {os.path.splitext(f)[0] for f in os.listdir(os.path.join(ROOT, 'public', 'portraits'))}

COMMON = ('写実的で重厚な歴史人物の肖像画(三國志14やTotal Warシリーズのような重厚さ)。油彩のような質感、落ち着いた光、暗い無地の背景。'
          '胸から上の構図で、顔がはっきり見える。正方形。1枚に1人だけを描く。'
          '4世紀の中国(西晋〜東晋・五胡十六国)の装い。明・清の官服、満洲式の辮髪、近世以降の甲冑、日本式の兜、西洋の板金鎧、現代の小物は描かない。'
          '文字・印・枠・透かしは入れない。ほかの人物と同じ顔にしない。')
VIRTUAL_NOTE = 'この人物は架空の人物で、容姿はゲームの創作です。実在の人物や既存の作品の人物に似せないでください。'

rows = []  # 1行 = 1枚の絵

def add(prio, group, pid, name, scen, gender, stage, file, look, dress, extra, prompt):
    rows.append(dict(prio=prio, group=group, pid=pid, name=name, scen=scen, gender=gender, stage=stage, file=file,
                     look=look, dress=dress, extra=extra, prompt=prompt))

# ---------- 1. 劉皓の差分(Version 69 の6種類のうち、まだ無いもの) ----------
HAO_LOOK = '歴代で最も美しい若き覇王。切れ長で澄んだ目、通った鼻筋、引き締まった口元。気品と威厳が同居する整った顔。黒髪を高く結い上げる。長身でしなやか、肩幅が広く均整がとれている'
HAO_ALREADY = 'すでにある劉皓の絵(青年・戦場/壮年・戦場/壮年・宮廷/老年・宮廷)と同じ顔にしてください(同じ人物の年齢・姿の違いです)'
hao = [
    ('youth-king', '青年(24歳ごろ)・楚王', '即位の前の宮廷の画面',
     '朱と黒の楚王の袍に金糸の龍紋、遠遊冠(皇帝の冕冠は付けない)。玉の佩、金の帯鉤', '穏やかな自信を湛えた微笑み。目には強い意志',
     'いただく予定の絵があれば、それを使います(作らなくてよい)'),
    ('youth-emperor', '青年(30歳ごろ)・漢皇帝', '若くして即位した場合の宮廷の画面',
     '黒と朱の十二章の冕服、前後に旒(玉すだれ)の垂れた冕冠', '若い皇帝の威厳。静かで力強いまなざし', ''),
    ('old-battle', '老年(65歳ごろ)・戦場', '老年に軍団を率いるときの軍団・会戦の画面',
     '金の龍の装飾の札甲に朱の戦袍、兜は脱いで髷に冠。白髪まじりの髪と長い白いひげ', '老いてなお衰えない覇気',
     ''),
]
for key, stage, use, dress, face, extra in hao:
    f = f'vh_liu_hao--{key}'
    if f in have: continue
    add('最優先', '劉皓の差分', 'vh_liu_hao', '劉皓(りゅうこう)', '炎漢再興(架空)', '男性', stage, f + '.webp',
        HAO_LOOK + '。表情:' + face, dress, (use + '。' + extra).rstrip('。'),
        f'{COMMON}{VIRTUAL_NOTE}人物:劉皓。{stage}。{HAO_LOOK}。装い:{dress}。表情:{face}。{HAO_ALREADY}。')

# ---------- 2. 仮想シナリオの人物(台帳の VH の行) ----------
ledger = open(os.path.join(ROOT, 'docs', 'virtual-portrait-ledger.md'), encoding='utf-8').read().splitlines()
persons = json.load(open(os.path.join(ROOT, 'src', 'data', 'scenarios', 'persons.virtual.json'), encoding='utf-8'))
persons = persons if isinstance(persons, list) else persons['persons']
pinfo = {p['id']: p for p in persons}
for line in ledger:
    c = [x.strip() for x in line.strip().strip('|').split('|')]
    if not line.startswith('| VH') or len(c) < 13: continue
    num, pid, name, age, prio, face, hair, body, dress, deco, expr, comp, state = c[:13]
    if pid in have: continue
    p = pinfo.get(pid, {})
    gender = '女性' if p.get('gender') == 'female' else '男性'
    title = p.get('title') or ''
    look = f'{face}。髪:{hair}。体格:{body}。表情:{expr}'
    if gender == '女性': look = look if look.startswith('成人') else '成人の女性。' + look
    reading = p.get('reading', '')
    bio = (p.get('bio') or '')[:80].rstrip('。')
    add('高' if prio.startswith('高') or prio.startswith('最') else '中', '炎漢再興の人物', pid, f'{name}({reading})', '炎漢再興(架空)', gender,
        f'{age}歳ごろ' + (f'・{title}' if title else ''), pid + '.webp', look, f'{dress}。装飾:{deco}', f'構図:{comp.replace("背景透明", "暗い無地の背景")}。{bio}',
        f'{COMMON}{VIRTUAL_NOTE}人物:{name}({gender}・{age}歳ごろ・{title or "楚の人物"})。{bio}。顔:{face}。髪:{hair}。体格:{body}。'
        f'装い:{dress}。装飾:{deco}。表情:{expr}。')

# ---------- 3. 皇族の年代別(台帳の VR の行) ----------
for line in ledger:
    c = [x.strip() for x in line.strip().strip('|').split('|')]
    if not line.startswith('| VR') or len(c) < 10: continue
    num, pid, name, era, agehint, face, feat, dress, expr, state = c[:10]
    key = {'幼年': 'child', '青年': 'youth', '壮年': 'prime', '老年': 'old'}.get(era, era)
    f = f'{pid}--{key}'
    if f in have: continue
    p = pinfo.get(pid, {})
    gender = '女性' if p.get('gender') == 'female' else '男性'
    note = '子どもの肖像です。年齢にふさわしい、健やかで品のある姿にしてください。' if era == '幼年' else ''
    add('中', '皇族の年代別', pid, f'{name}({p.get("reading", "")})', '炎漢再興(架空)', gender, f'{era}・{agehint}', f + '.webp',
        f'{face}。{feat}。表情:{expr}', dress, '同じ人物の年代の違い。先祖(劉皓・謝蓉など)に似せる',
        f'{COMMON}{VIRTUAL_NOTE}{note}人物:{name}({gender}・{era}・{agehint})。顔:{face}。年代の特徴:{feat}。装い:{dress}。表情:{expr}。'
        f'同じ人物の別の年代の絵と、同じ顔だと分かるようにしてください。')

# ---------- 4. 史実の人物(prompts.json のうち、まだ無いもの) ----------
prompts = json.load(open(os.path.join(ROOT, 'docs', 'portraits', 'prompts.json'), encoding='utf-8'))['prompts']
for k, v in prompts.items():
    base = os.path.splitext(k)[0]
    if base in have: continue
    pid, _, var = base.partition('@')
    person = v.get('person', '')
    name = person.split('。')[0]
    scen = f'{var}年のシナリオ用の年代差分' if var else '史実'
    add('中' if not var else '低', '史実の人物' + ('(年代差分)' if var else ''), pid, name, scen, v.get('gender', ''),
        '。'.join(person.split('。')[1:2]), base + '.webp', v.get('face_fiction', ''), v.get('attire', ''),
        '。'.join(person.split('。')[2:]).strip('。'),
        f"{v.get('style', COMMON)}人物:{person}性別:{v.get('gender', '')}。装い:{v.get('attire', '').rstrip('。')}。顔の設計(創作):{v.get('face_fiction', '').rstrip('。')}。")

# ---------- Excel ----------
wb = Workbook()
ws0 = wb.active
ws0.title = '説明'
info = [
    ['武将・人物の肖像の制作依頼の一覧(五胡乱華)'],
    [''],
    ['使い方', '「未制作の一覧」の「ChatGPTへの指示文」の欄をそのまま貼り付けると、1枚ずつ作れます。1回に1人(1枚)ずつ頼んでください。'],
    ['できた絵', '「ファイル名」の名前で保存してください(.webp でも .png でも可)。取り込みのときに、256×256 の正方形にそろえます。'],
    ['共通の決まり', COMMON],
    ['架空の人物', '炎漢再興の人物はすべて架空です。実在の人物や、ほかのゲーム・漫画などの人物に似せないでください。女性はすべて成人です。'],
    ['顔の設計', '史実の人物の顔立ちは、ほかの人物と描き分けるための創作です(史料にもとづくものではありません)。装いの「推定」は根拠が乏しいものです。'],
    ['優先度', '最優先 → 高 → 中 → 低 の順に作ると、ゲームで目にする機会の多い順になります。'],
    ['状態', '「状態」の欄は、絵ができたら「済」に書き換えてください。'],
    [''],
    ['数', f'未制作 {len(rows)} 枚(劉皓の差分 {sum(r["group"] == "劉皓の差分" for r in rows)}・炎漢再興の人物 {sum(r["group"] == "炎漢再興の人物" for r in rows)}・'
           f'皇族の年代別 {sum(r["group"] == "皇族の年代別" for r in rows)}・史実の人物 {sum(r["group"] == "史実の人物" for r in rows)}・'
           f'史実の人物の年代差分 {sum(r["group"] == "史実の人物(年代差分)" for r in rows)})'],
    ['ゲームにある絵', f'{len(have)} 枚(この一覧には入れていません)'],
]
for r in info: ws0.append(r)
ws0['A1'].font = Font(bold=True, size=14)
ws0.column_dimensions['A'].width = 16
ws0.column_dimensions['B'].width = 120
for row in ws0.iter_rows():
    for cell in row: cell.alignment = Alignment(wrap_text=True, vertical='top')

ws = wb.create_sheet('未制作の一覧')
head = ['番号', '優先度', '種類', '人物ID', '名前(読み)', 'シナリオ', '性別', '年齢・身分', 'ファイル名', '容姿のイメージ', '装い', '補足・使う場面', 'ChatGPTへの指示文(コピー用)', '状態']
ws.append(head)
order = {'最優先': 0, '高': 1, '中': 2, '低': 3}
gorder = {'劉皓の差分': 0, '炎漢再興の人物': 1, '皇族の年代別': 2, '史実の人物': 3, '史実の人物(年代差分)': 4}
rows.sort(key=lambda r: (order[r['prio']], gorder[r['group']]))
for i, r in enumerate(rows, 1):
    ws.append([i, r['prio'], r['group'], r['pid'], r['name'], r['scen'], r['gender'], r['stage'], r['file'], r['look'], r['dress'], r['extra'], r['prompt'], '未制作'])
widths = [6, 8, 16, 20, 22, 16, 6, 22, 30, 50, 36, 36, 90, 8]
for i, w in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = w
fill = PatternFill('solid', fgColor='DDE6F0')
for cell in ws[1]: cell.font = Font(bold=True); cell.fill = fill
for row in ws.iter_rows(min_row=2):
    for cell in row: cell.alignment = Alignment(wrap_text=True, vertical='top')
ws.freeze_panes = 'E2'
ws.auto_filter.ref = ws.dimensions
os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT)
print(OUT, len(rows), '枚')
