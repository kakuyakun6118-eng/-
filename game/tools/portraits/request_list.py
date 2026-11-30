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
    pid, _, var = base.partition('@')
    person = v.get('person', '')
    name = person.split('。')[0]
    scen = f'{var}年のシナリオ用の年代差分' if var else '史実'
    add('中' if not var else '低', '史実の人物' + ('(年代差分)' if var else ''), pid, name, scen, v.get('gender', ''),
        '。'.join(person.split('。')[1:2]), base + '.webp', v.get('face_fiction', ''), v.get('attire', ''),
        '。'.join(person.split('。')[2:]).strip('。'),
        f"{v.get('style', COMMON)}人物:{person}性別:{v.get('gender', '')}。装い:{v.get('attire', '').rstrip('。')}。顔の設計(創作):{v.get('face_fiction', '').rstrip('。')}。")

# ---------- 5. Version 69 で加えた史実の人物(南北朝。prompts.json にまだ無いもの) ----------
# 顔立ちは、ほかの人物と描き分けるための創作(史料にもとづくものではない)。装いは時代(5〜6世紀)に合わせる
STYLE6 = COMMON.replace("4世紀の中国(西晋〜東晋・五胡十六国)の装い", "5〜6世紀の中国(南北朝)の装い")
V69 = [
  ("tuoba_shiyijian", "拓跋什翼犍(たくばつじゅうよくけん)", "男性", "338年ごろ・19歳ごろ・代王", "鮮卑の若い王。面長で頬骨が高く、細く鋭い目、薄い口ひげ。髪を編んで後ろに垂らす", "毛皮の縁取りの胡服、金の帯飾り"),
  ("xiao_daocheng", "蕭道成(しょうどうせい)", "男性", "479年ごろ・52歳・南斉の高帝", "がっしりした四角い顔、太い眉、整えた長いひげ、落ち着いた威厳", "黒と朱の皇帝の礼服、冕冠(即位前の版は武官の衣と冠)"),
  ("yuan_hong", "元宏(げんこう)", "男性", "494年ごろ・27歳・北魏の孝文帝", "細面で知的な顔、澄んだ目、薄いひげ。鮮卑の出だが漢風の装い", "漢風の皇帝の礼服と冠(胡服ではない)"),
  ("xiao_yan", "蕭衍(しょうえん)", "男性", "502年ごろ・38歳・梁の武帝", "穏やかな丸みのある顔、学者らしい細い目、整った長いひげ", "皇帝の礼服、手に経巻"),
  ("erzhu_rong", "爾朱栄(じしゅえい)", "男性", "528年ごろ・35歳・契胡の首領", "彫りの深い精悍な顔、鋭い眼光、濃いひげ、日に焼けた肌", "札甲に毛皮の外套"),
  ("gao_huan", "高歓(こうかん)", "男性", "534年ごろ・38歳・東魏の大丞相", "鼻筋の通った長い顔、冷静な目、短く整えたひげ、堂々とした体格", "大臣の正装に武冠"),
  ("yuwen_tai", "宇文泰(うぶんたい)", "男性", "535年ごろ・28歳・西魏の大丞相", "鮮卑らしい広い顔、太い眉、引き締まった口元、豊かな頬ひげ", "大臣の正装、腰に剣"),
  ("hou_jing", "侯景(こうけい)", "男性", "548年ごろ・45歳・反乱の将", "痩せて鋭い顔、狡猾な目つき、まばらなひげ、片足が短いと伝わる(立ち姿は描かず胸から上)", "黒い鎧に赤い外套"),
  ("chen_baxian", "陳霸先(ちんはせん)", "男性", "557年ごろ・54歳・陳の武帝", "角ばった意志の強い顔、深いしわ、白髪まじりのひげ", "皇帝の礼服(即位前の版は武将の鎧)"),
  ("gao_yang", "高洋(こうよう)", "男性", "550年ごろ・24歳・北斉の文宣帝", "色黒で頬の張った顔、大きな口、どこか狂気を含んだ目", "皇帝の礼服、乱れた冠"),
  ("yuwen_jue", "宇文覚(うぶんかく)", "男性", "557年ごろ・15歳・北周の孝閔帝", "若く線の細い顔、不安げな目", "天王の礼服"),
  ("yuwen_yong", "宇文邕(うぶんよう)", "男性", "577年ごろ・34歳・北周の武帝", "引き締まった細面、意志の強い目、短いひげ", "簡素な皇帝の衣(質素で知られた)、軍の中では鎧"),
  ("yang_jian", "楊堅(ようけん)", "男性", "581年ごろ・40歳・隋の文帝", "額の広い威厳ある顔、切れ長の目、整えた長いひげ", "黄色を基調とした皇帝の礼服と冕冠"),
]
for pid, name, gender, stage, look, dress in V69:
    if f'{pid}.webp' in prompts: continue  # prompts.json にあれば、史実の人物の欄に出る
    add('中', 'Version 69 の史実の人物', pid, name, '史実(南北朝)', gender, stage, pid + '.webp', look, dress, '史料にもとづく顔ではなく、描き分けのための創作',
        f'{STYLE6}人物:{name}({gender}・{stage})。顔:{look}。装い:{dress}。この顔立ちは描き分けのための創作で、史料にもとづくものではありません。')

# ---------- 6. 重要な歴史事件の一枚絵(Version 69。未制作のまま。図形で代用しない) ----------
EVENT_IMG = [
  ("ev_yongjia311", "永嘉の乱(洛陽の陥落)", "311年、燃える洛陽の城門と宮殿、逃げまどう人々、遠くに騎馬の軍勢"),
  ("ev_changan316", "長安の陥落・西晋の滅亡", "316年、雪の長安城、白い喪服で城を出て降る晋の皇帝の行列"),
  ("ev_dongjin318", "東晋の成立", "318年、建康の宮殿で即位する司馬睿、居並ぶ南北の士大夫"),
  ("ev_houzhao319", "後趙の建国", "319年、襄国で趙王を称する石勒と、騎兵の列"),
  ("ev_unify376", "前秦の華北統一", "376年、長安の宮殿の前に並ぶ諸国の使者と、前秦の大軍の旗"),
  ("ev_feishui383", "淝水の戦い", "383年、淝水の川岸、崩れて退く前秦の大軍と、川を渡って攻める東晋の兵"),
  ("ev_beiwei386", "北魏の建国", "386年、草原の盛楽で代王に推される若い拓跋珪と鮮卑の諸部の長"),
  ("ev_beifa416", "劉裕の北伐", "416〜417年、黄河をさかのぼる晋の水軍の船団と、遠くの長安"),
  ("ev_song420", "劉宋の成立", "420年、建康で禅譲を受ける劉裕の即位の儀式"),
  ("ev_beiliang439", "北魏の華北統一", "439年、姑臧の城の前に並ぶ北魏の騎兵と、降る北涼の王"),
  ("ev_liuzhen523", "六鎮の乱", "523年、北の辺境の鎮の砦が燃え、立ち上がる兵たち"),
  ("ev_sui581", "隋の建国", "581年、長安の宮殿で禅譲を受ける楊堅"),
  ("ev_sui589", "隋の中国統一", "589年、長江を渡る隋の大船団と、建康の城"),
]
EV_STYLE = '写実的で重厚な歴史画(油彩のような質感)。横長(16:9)。人物の顔は小さく、場面の雰囲気を描く。文字・印・枠・透かしは入れない。時代(4〜6世紀の中国)に合わない装い(明・清の官服、近世の甲冑、日本式の兜、西洋の鎧)は描かない。'
for eid, ename, scene in EVENT_IMG:
    add('低', '歴史事件の一枚絵', eid, ename, '天下の歴史(事件の画面)', '—', '場面', eid + '.webp', scene, '—', '重要な歴史事件の画面で使う予定の一枚絵(いまのゲームでは使っていない。未制作)',
        f'{EV_STYLE}場面:{ename}。{scene}。')

# ---------- Version 70:制作番号(変えない)と台帳の列 ----------
NUMF = os.path.join(ROOT, 'docs', 'portraits', 'request_numbers.json')
numdata = json.load(open(NUMF, encoding='utf-8')) if os.path.exists(NUMF) else {'numbers': {}}
nums = numdata['numbers']
ev_have = {os.path.splitext(f)[0] for f in os.listdir(os.path.join(ROOT, 'public', 'events'))} if os.path.isdir(os.path.join(ROOT, 'public', 'events')) else set()
order = {'最優先': 0, '高': 1, '中': 2, '低': 3}
gorder = {'劉皓の差分': 0, '炎漢再興の人物': 1, '皇族の年代別': 2, '史実の人物': 3, '史実の人物(年代差分)': 4, 'Version 69 の史実の人物': 5, '歴史事件の一枚絵': 6}
rows.sort(key=lambda r: (order[r['prio']], gorder[r['group']]))
seen = set(); uniq = []
for r in rows:
    if r['file'] in seen: continue
    seen.add(r['file']); uniq.append(r)
rows = uniq
nxt = max([0] + list(nums.values())) + 1
for r in rows:
    if r['file'] not in nums: nums[r['file']] = nxt; nxt += 1
    r['no'] = nums[r['file']]
    base = os.path.splitext(r['file'])[0]
    r['done'] = base in have or base in ev_have
json.dump({'_note': numdata.get('_note', '肖像の制作番号(変えない。新しい絵は末尾に足す)'), 'numbers': nums}, open(NUMF, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
rows.sort(key=lambda r: r['no'])
# 人物のデータ(所属・民・役職)
allp = {}
for fn in ('s317.persons.json', 'persons.extra.json', 'persons.virtual.json'):
    d = json.load(open(os.path.join(ROOT, 'src', 'data', 'scenarios', fn), encoding='utf-8'))
    for x in (d if isinstance(d, list) else d['persons']): allp.setdefault(x['id'], x)
STATES = ['北魏', '東魏', '西魏', '北斉', '北周', '隋', '陳', '梁', '南斉', '劉宋', '東晋', '西晋', '後趙', '前趙', '前燕', '後燕', '南燕', '北燕', '西燕', '前秦', '後秦', '西秦', '前涼', '後涼', '北涼', '南涼', '西涼', '成漢', '柔然', '高句麗', '百済', '新羅', '吐谷渾', '夏', '代', '宋', '晋', '燕', '秦', '涼', '趙', '魏', '漢', '楚']
def state_of(r):
    if r['pid'].startswith('vh_'): return '楚・漢(劉皓の国)'
    if r['group'] == '歴史事件の一枚絵': return '—'
    p = allp.get(r['pid'], {})
    text = ' '.join([r['name'], r['stage'], r['extra'], p.get('title', ''), p.get('bio', '')[:60]])
    for st in STATES:
        if st in text: return st
    return '(シナリオによる)'
def banner_of(st):
    if st.startswith('楚・漢'): return '楚(即位の前)/漢(即位のあと)'
    if st in ('—', '(シナリオによる)'): return st if st == '—' else '所属の国の旗'
    return f'「{st[-1]}」の字の旗'
def phrases(text, pat):
    ps = [x for x in re.split(r'[、。・]', text or '') if re.search(pat, x)]
    return '・'.join(ps) if ps else ''
def direction(r):
    if r['pid'] == 'vh_liu_hao': return '歴代で最も美しい若き覇王(気品と威厳)'
    if r['group'] == '皇族の年代別': return '劉皓の血筋を感じさせる整った顔立ちと品格(同じ人物の年代差を保つ)'
    if r['gender'] == '女性': return '気品ある成人の美しさ(実在の人物・既存の作品に似せない)'
    if r['group'] == '歴史事件の一枚絵': return '重厚な歴史画の雰囲気'
    return '写実的で重厚な威厳(美化しすぎない。人物ごとに描き分ける)'
def variants(r):
    if r['pid'] == 'vh_liu_hao': return '青年・楚王/青年・戦場/壮年・皇帝・宮廷/壮年・皇帝・戦場/老年・皇帝・宮廷/老年・皇帝・戦場(この行はその1枚)'
    if r['group'] == '皇族の年代別': return '幼年・青年・壮年・老年(この行はその1枚)'
    if '年代差分' in r['group']: return 'シナリオの年代ごとの差分(この行はその1枚)'
    if r['group'] == '歴史事件の一枚絵': return '横長の一枚絵(16:9)'
    return '基本の1枚'

# ---------- Excel ----------
# ---------- Excel ----------
wb = Workbook()
ws0 = wb.active
ws0.title = '説明'
info = [
    ['武将・人物の肖像の制作依頼の一覧(五胡乱華)'],
    [''],
    ['使い方', '「制作台帳」の「ChatGPTへの指示文」の欄をそのまま貼り付けると、1枚ずつ作れます。1回に1人(1枚)ずつ頼んでください。'],
    ['できた絵', '「ファイル名」の名前で保存してください(.webp でも .png でも可)。取り込みのときに、256×256 の正方形にそろえます。'],
    ['共通の決まり', COMMON],
    ['架空の人物', '炎漢再興の人物はすべて架空です。実在の人物や、ほかのゲーム・漫画などの人物に似せないでください。女性はすべて成人です。'],
    ['顔の設計', '史実の人物の顔立ちは、ほかの人物と描き分けるための創作です(史料にもとづくものではありません)。装いの「推定」は根拠が乏しいものです。'],
    ['優先度', '最優先 → 高 → 中 → 低 の順に作ると、ゲームで目にする機会の多い順になります。'],
    ['制作番号', 'Version 70 から、制作番号は変えません(前にお送りした155枚の一覧の番号のまま。新しい絵は末尾に足します)。絵ができても行は消さず、「制作状況」を「制作済み」にします。'],
    [''],
    ['数', f'全 {len(rows)} 枚・未制作 {sum(not r["done"] for r in rows)} 枚(全体の内訳:劉皓の差分 {sum(r["group"] == "劉皓の差分" for r in rows)}・炎漢再興の人物 {sum(r["group"] == "炎漢再興の人物" for r in rows)}・'
           f'皇族の年代別 {sum(r["group"] == "皇族の年代別" for r in rows)}・史実の人物 {sum(r["group"] == "史実の人物" for r in rows)}・'
           f'史実の人物の年代差分 {sum(r["group"] == "史実の人物(年代差分)" for r in rows)}・Version 69 の史実の人物 {sum(r["group"] == "Version 69 の史実の人物" for r in rows)}・歴史事件の一枚絵 {sum(r["group"] == "歴史事件の一枚絵" for r in rows)})'],
    ['ゲームにある絵', f'{len(have)} 枚(この一覧には入れていません)'],
]
for r in info: ws0.append(r)
ws0['A1'].font = Font(bold=True, size=14)
ws0.column_dimensions['A'].width = 16
ws0.column_dimensions['B'].width = 120
for row in ws0.iter_rows():
    for cell in row: cell.alignment = Alignment(wrap_text=True, vertical='top')

ws = wb.create_sheet('制作台帳')
head = ['制作番号', '優先度', '種類', '人物ID', '人物名(読み)', '所属勢力', '民族・文化的背景', '性別', '年齢', '役職', '顔立ち', '髪型', '髭', '衣装', '甲冑', '背景', '軍旗', '威厳・美形の方向性', '必要な差分', 'ファイル名', 'ChatGPTへの指示文(コピー用)', '制作状況']
ws.append(head)
for r in rows:
    st = state_of(r); p = allp.get(r['pid'], {})
    age = r['stage'].split('・')[0] if r['stage'] else ''
    role = '・'.join(r['stage'].split('・')[1:]) or p.get('title', '')
    armor = phrases(r['dress'], r'甲|鎧|兜') or ('なし(平服)' if r['group'] != '歴史事件の一枚絵' else '—')
    hair = phrases(r['look'], r'髪|髷|結') or phrases(r['dress'], r'髪|髷|帽')
    beard = phrases(r['look'], r'ひげ|髭') or ('なし' if r['gender'] == '女性' else '')
    bg = '場面そのもの' if r['group'] == '歴史事件の一枚絵' else '暗い背景に所属の国の軍旗(旗の字は「軍旗」の欄)'
    ws.append([r['no'], r['prio'], r['group'], r['pid'], r['name'], st, p.get('people', '漢' if r['pid'].startswith('vh_') else ''), r['gender'], age, role,
               r['look'], hair, beard, r['dress'], armor, bg, banner_of(st), direction(r), variants(r), r['file'], r['prompt'], '制作済み' if r['done'] else '未制作'])
widths = [7, 8, 16, 20, 22, 14, 14, 6, 14, 22, 50, 24, 20, 36, 24, 24, 18, 30, 30, 30, 90, 9]
for i, w in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = w
fill = PatternFill('solid', fgColor='DDE6F0')
for cell in ws[1]: cell.font = Font(bold=True); cell.fill = fill
for row in ws.iter_rows(min_row=2):
    for cell in row: cell.alignment = Alignment(wrap_text=True, vertical='top')
ws.freeze_panes = 'E2'
ws.auto_filter.ref = ws.dimensions
os.makedirs(os.path.dirname(OUT), exist_ok=True)
wb.save(OUT)
print(OUT, len(rows), '枚', '未制作', sum(not r['done'] for r in rows))
