# ChatGPT などで画像を作るための制作リスト（Excel）を作る。
# 実行: python3 scripts/gen-image-list.py  → docs/画像制作リスト.xlsx
import json, re, pathlib
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

root = pathlib.Path(__file__).resolve().parent.parent
chars = json.loads((root / 'design/initial-characters.json').read_text())
chars = chars['characters'] if isinstance(chars, dict) else chars
pmap = dict(re.findall(r"(A\d\d): '([^']+)'", (root / 'design/characters.mjs').read_text()))
facs = re.findall(r"\{ id: '([a-z_0-9]+)', name: '([^']+)', zone: '([^']+)'", (root / 'src/data/estate.ts').read_text())

EXPR = [  # id, 名前, 描き方, ゲームで出る場面, 優先度
    ('normal', '通常', '落ち着いた穏やかな表情、口を閉じて正面を見る', '感情が平静なとき（すべての表情の代用にもなる）', 'P1'),
    ('smile', '微笑み', '口元だけでやさしく微笑む、目はやわらかく細める', '好感度が高いとき・命令に答えるとき', 'P1'),
    ('laugh', '笑顔', '歯を見せて楽しそうに笑う、目を細める', '幸福度が高く感情表現が豊かなとき・ねぎらわれたとき', 'P2'),
    ('shy', '照れ', '頬を赤らめて視線をそらす、口元に指先を添える', 'ときめきが高いとき', 'P2'),
    ('sultry', '見つめる', 'やや伏し目で、うっとりとこちらを見つめる', 'ときめきと親密度が高いとき', 'P3'),
    ('wink', 'いたずら', '片目をつぶって茶目っ気たっぷりに微笑む', '幸福度が高く積極的な性格のとき', 'P3'),
    ('surprise', '驚き', '目を大きく見開き、口を小さく開ける', '就寝中に訪ねたとき・稽古中に声をかけたとき', 'P2'),
    ('angry', '不満', '眉を寄せて、むっとした表情', '嫉妬心が高いとき', 'P2'),
    ('sad', '悲しみ', '目を伏せ、涙ぐむ', 'ストレスが高い・幸福度が低いとき', 'P2'),
    ('worried', '困惑', '眉を下げて困ったように、切なげな表情', '寂しさが高いとき', 'P3'),
    ('rapt', '陶酔', '目を閉じ、歌や舞に没入している穏やかな表情', '舞踊・音楽の稽古中', 'P3'),
    ('sleepy', '眠そう', 'まぶたが重く、少しぼんやりした表情', '起床直後・疲労が高いとき', 'P3'),
]
SAMPLE = {'C005': '見本あり（ユーザー提供・一般侍女の画像）', 'C010': '見本あり（ユーザー提供・琵琶の踊り子の画像）', 'C012': '見本あり（ユーザー提供・踊り子2の画像）', 'C023': '見本あり（ユーザー提供・ペルシアの女性の画像）'}

FAC_DESC = {
    'study': '主人の書斎。壁一面の書棚と巻物、黒檀の大きな机、硯と筆、香炉',
    'master_bedroom': '主人の寝室。天蓋付きの大きな寝台、紅と金の帳、螺鈿の調度、香炉と灯籠',
    'private_bath': '主人専用の浴室。大理石の湯船、湯気、花びらを浮かべた湯、金の湯口',
    'dressing_room': '衣装室。衣桁に掛かった色とりどりの絹の衣、姿見、宝石箱',
    'office': '執務室。書類の積まれた机、領地の地図、印章',
    'private_salon': '私的応接室。低い卓と座布団、屏風、茶器、花瓶',
    'master_garden': '主人専用の庭園。手入れされた花木、小さな池と石灯籠、静かな四阿',
    'north_corridor': '北回廊。朱塗りの柱が並ぶ屋根付きの廊下、吊り灯籠、庭が見える',
    'wife_chamber': '正妻の居室。最も格式の高い豪華な寝所と居間、金の装飾',
    'consort_hall': '側室用居住棟の一室。上品な寝台と鏡台、刺繍の帳',
    'lover_hall': '恋人用居住棟の一室。花の飾られた明るい居室と寝台',
    'guest_hall': '客殿。来客をもてなす広間、豪華な椅子と卓、掛け軸',
    'treasury': '宝物庫。金貨の箱、宝石、金銀の器、薄暗い中で輝く財宝',
    'admin_office': '管理事務室。帳簿と算盤、棚に並ぶ書類箱',
    'middle_corridor': '中回廊。朱塗りの柱の廊下、両側に庭園',
    'banquet_hall': '宴会殿。長い宴席、舞台、多数の灯籠、華やかな装飾',
    'great_hall': '大広間。高い天井、太い朱の柱、大きな絨毯、玉座のような主人の席',
    'central_garden': '中央庭園。大きな池と石橋、桜や梅の木、石灯籠、遠くに宮殿の屋根',
    'pond': '池。蓮の浮かぶ池と石橋',
    'pavilion': '東屋（四阿）。池のほとりの小さな屋根付きの休憩所、石の卓と椅子',
    'dance_hall': '舞踊殿。磨かれた木の舞台、両側の帳、楽器、天井から下がる絹布',
    'music_room': '音楽室。琴・琵琶・笛などの楽器、譜面台、静かな室内',
    'dining_hall': '晩餐室。豪華な料理の並ぶ大きな卓、燭台、壁の絵',
    'great_bath': '大浴殿。広い湯船と湯気、柱と高い天井、湯に浮かぶ花',
    'south_corridor': '南回廊。朱塗りの柱の廊下、南庭が見える',
    'head_maid_room': '侍女長の部屋。整頓された落ち着いた居室、帳簿の机、茶器',
    'maid_room_east': '専属侍女の個室（東）。小さく上品な寝台と鏡台',
    'maid_room_west': '専属侍女の個室（西）。小さく上品な寝台と鏡台',
    'maid_room_south': '専属侍女の個室（南）。小さく上品な寝台と鏡台',
    'maid_quarters': '一般侍女居住棟。質素だが清潔な寝台が並ぶ部屋',
    'dancer_quarters': '踊り子居住棟。舞衣や装身具が掛けられた華やかな部屋',
    'kitchen': '厨房。かまどの火、鍋や蒸籠、吊るされた食材、木の調理台',
    'pantry': '食料庫。米俵、壺、干物や香辛料の袋が並ぶ',
    'wardrobe_store': '衣装庫。色とりどりの衣が収められた棚と箱',
    'servant_quarters': '使用人居住棟。質素な寝台と箪笥の並ぶ部屋',
    'stable': '馬屋。木の柵と飼い葉、馬具',
    'south_yard': '南庭。広い石畳の中庭と植え込み',
    'main_gate': '正門。大きな朱塗りの門と金の装飾、門前の石畳',
}
FAC_P1 = {'dining_hall', 'kitchen', 'dance_hall', 'music_room', 'great_hall', 'central_garden', 'maid_quarters', 'dancer_quarters', 'servant_quarters', 'master_bedroom', 'great_bath'}

STYLE = '東洋の宮廷を舞台にした美麗な一枚絵。写実的で繊細な半写実（セミリアル）調、やわらかな光'
def char_base(c):
    a = c['appearance']
    return (f"{c['age']}歳の成人女性、{c['origin']}出身。{a['face']}。髪は{a['hairColor']}で{a['hairStyle']}。"
            f"瞳は{a['eyes']}、肌は{a['skin']}、身長{a['heightCm']}cm、{a['build']}。衣装は{a['outfit']}。")

def portrait_prompt(c, e):
    return (f"{STYLE}。{char_base(c)}表情: {e[2]}。構図: 頭から太ももまでの立ち姿、体はやや斜め・顔はこちら向き、縦3:4（1086×1448px程度）。"
            f"背景は透過、無理なら白一色。首輪は描かない（ゲーム側で重ねて描く）。前の画像と同じ人物・同じ衣装・同じ髪型で描くこと。")

def bg_prompt(fid, name, band):
    t = {'昼': '昼の明るい自然光', '夜': '夜。灯籠と燭台の暖かな灯り、窓の外は月夜'}[band]
    return (f"東洋の宮廷の邸宅『百花の館』の「{name}」の背景イラスト。{FAC_DESC.get(fid, name)}。{t}。"
            f"人物は描かない。ノベルゲームの背景として、画面中央に人物を立たせる余白をとる。横16:9（1920×1080px）。写実的で繊細な半写実調。")

wb = Workbook()
F = 'Arial'
head_fill = PatternFill('solid', start_color='5C1A1A')
head_font = Font(name=F, bold=True, color='FFFFFF')
thin = Side(style='thin', color='BBBBBB')
def sheet(ws, headers, rows, widths):
    ws.append(headers)
    for r in rows: ws.append(r)
    for i, w in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = w
    for cell in ws[1]:
        cell.fill = head_fill; cell.font = head_font; cell.alignment = Alignment(vertical='center', wrap_text=True)
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.font = Font(name=F, size=10); cell.alignment = Alignment(vertical='top', wrap_text=True); cell.border = Border(bottom=thin)
    ws.freeze_panes = 'C2'
    ws.auto_filter.ref = ws.dimensions

# 1. 使い方
ws = wb.active; ws.title = '使い方'
guide = [
    ['『東方領主 ― 百花の館 ―』画像制作リスト'],
    [''],
    ['このファイルの使い方'],
    ['1. 「人物一覧」で作る人物を選び、「ChatGPT用の人物設定」をChatGPTに貼って、最初に「通常」の立ち絵を作ってもらいます。'],
    ['2. 同じ会話の続きで「立ち絵（表情）」シートのプロンプトを順に貼ると、同じ人物の別の表情を作りやすくなります。'],
    ['3. できた画像は、iPhoneのゲーム画面「目録 → 画像」から人物と表情を選んで読み込みます（ファイル名は自由ですが、整理用に「ファイル名」列の名前をおすすめします）。'],
    ['4. 背景は「背景イラスト」シートのプロンプトで作り、「目録 → 画像 → 背景」から施設ごとに読み込みます。'],
    ['5. 作り終えたら「制作状況」列を「制作済み」に変えると、下の集計が更新されます。'],
    [''],
    ['共通のきまり'],
    ['・登場人物は全員18歳以上の成人女性です。プロンプトにも年齢を明記しています。'],
    ['・立ち絵は縦3:4、頭から太ももまで。背景は透過が最適です（白一色なら、ゲームの「白い背景を消す」で透明にできます）。'],
    ['・奴隷身分の人物も首輪は描かないでください。ゲームが身分に合わせて首輪を重ねて描き、解放すると自動で外れます。'],
    ['・同じ人物は、同じ顔・髪型・衣装で揃えてください（ChatGPTでは同じ会話の中で続けて作ると揃いやすくなります）。'],
    ['・優先度: P1 = 先に必要 / P2 = 次に / P3 = あとで。P1 は「通常」「微笑み」と、女性がよくいる施設の背景です。'],
    [''],
    ['集計'],
]
for g in guide: ws.append(g)
ws['A1'].font = Font(name=F, bold=True, size=14, color='5C1A1A')
for r in (3, 10, 17): ws.cell(r, 1).font = Font(name=F, bold=True, size=11, color='5C1A1A')
for row in ws.iter_rows(min_row=2, max_row=16):
    for cell in row:
        if cell.font.bold is not True: cell.font = Font(name=F, size=10)
ws.column_dimensions['A'].width = 28; ws.column_dimensions['B'].width = 14; ws.column_dimensions['C'].width = 14; ws.column_dimensions['D'].width = 14
ws.append(['シート', '全件', '制作済み', '残り'])
for cell in ws[ws.max_row]: cell.font = Font(name=F, bold=True)
start = ws.max_row + 1
n_portrait = len(chars) * len(EXPR); n_bg = len(facs) * 2
ws.append(['立ち絵（表情）', f"=COUNTA('立ち絵（表情）'!A2:A{n_portrait + 1})", f"=COUNTIF('立ち絵（表情）'!L2:L{n_portrait + 1},\"制作済み\")", f'=B{start}-C{start}'])
ws.append(['背景イラスト', f"=COUNTA('背景イラスト'!A2:A{n_bg + 1})", f"=COUNTIF('背景イラスト'!I2:I{n_bg + 1},\"制作済み\")", f'=B{start + 1}-C{start + 1}'])
for row in ws.iter_rows(min_row=start, max_row=start + 1):
    for cell in row: cell.font = Font(name=F, size=10)
for row in ws.iter_rows(min_row=1, max_row=16):
    row[0].alignment = Alignment(wrap_text=False)

# 2. 人物一覧
rows = []
for c in chars:
    a = c['appearance']; p = c['personality']
    collar = f"{c['statusOrnament']['material']}の首輪（ゲームが重ねて描く）" if c.get('statusOrnament') else '—'
    rows.append([c['id'], c['name'], c['kana'], c['age'], c['origin'], c['legalStatus'], '・'.join(c['jobs']), collar,
                 a['face'], a['hairColor'], a['hairStyle'], a['eyes'], a['skin'], a['heightCm'], a['build'], a['outfit'],
                 f"{pmap[p['main']]}／{pmap[p['sub'][0]]}・{pmap[p['sub'][1]]}", c['sampleLine'], SAMPLE.get(c['id'], ''),
                 f"これから作る立ち絵の人物設定です。以後この人物を「{c['name']}」と呼びます。{STYLE}。{char_base(c)}性格は{pmap[p['main']]}。"
                 f"まずは「通常」の表情（{EXPR[0][2]}）で、頭から太ももまでの立ち絵を縦3:4・背景透過（無理なら白一色）で描いてください。首輪は描かないでください。"])
ws = wb.create_sheet('人物一覧')
sheet(ws, ['人物ID', '名前', 'よみ', '年齢', '出身', '身分', '職務', '首輪', '顔立ち', '髪色', '髪型', '瞳', '肌', '身長cm', '体型', '衣装', '性格（主／副）', '口調の例', '見本画像', 'ChatGPT用の人物設定（最初に貼る）'],
      rows, [7, 12, 14, 5, 16, 7, 16, 18, 26, 10, 30, 10, 10, 6, 20, 30, 22, 36, 18, 70])
for r in range(2, ws.max_row + 1):
    if ws.cell(r, 1).value in SAMPLE:
        for cc in range(1, 4): ws.cell(r, cc).fill = PatternFill('solid', start_color='FFF2CC')

# 3. 立ち絵（表情）
rows = []
for c in chars:
    for e in EXPR:
        pri = e[4]
        rows.append([c['id'], c['name'], '・'.join(c['jobs']), e[0], e[1], e[2], e[3], pri,
                     f"portrait_{c['id']}_default_{e[0]}_front.png", f"chars/{c['id']}/", portrait_prompt(c, e), '未制作'])
ws = wb.create_sheet('立ち絵（表情）')
sheet(ws, ['人物ID', '名前', '職務', '表情ID', '表情', '描き方', 'ゲームで出る場面', '優先度', 'ファイル名（おすすめ）', '同梱する場合のフォルダ', 'ChatGPT用プロンプト', '制作状況'],
      rows, [7, 12, 14, 9, 8, 30, 28, 6, 34, 14, 80, 10])
dv = DataValidation(type='list', formula1='"未制作,制作中,制作済み"', allow_blank=True); ws.add_data_validation(dv); dv.add(f'L2:L{ws.max_row}')
for r in range(2, ws.max_row + 1):
    if ws.cell(r, 8).value == 'P1': ws.cell(r, 8).fill = PatternFill('solid', start_color='F4CCCC')

# 4. 背景イラスト
rows = []
for fid, name, zone in facs:
    for band in ('昼', '夜'):
        pri = 'P1' if fid in FAC_P1 and band == '昼' else ('P2' if fid in FAC_P1 or band == '昼' else 'P3')
        rows.append([fid, name, zone, band, FAC_DESC.get(fid, ''), pri, f"bg_{fid}_{'day' if band == '昼' else 'night'}.png", bg_prompt(fid, name, band), '未制作'])
ws = wb.create_sheet('背景イラスト')
sheet(ws, ['施設ID', '施設名', '区画', '時間帯', '描く内容', '優先度', 'ファイル名（おすすめ）', 'ChatGPT用プロンプト', '制作状況'], rows, [16, 14, 14, 6, 40, 6, 28, 80, 10])
dv2 = DataValidation(type='list', formula1='"未制作,制作中,制作済み"', allow_blank=True); ws.add_data_validation(dv2); dv2.add(f'I2:I{ws.max_row}')
for r in range(2, ws.max_row + 1):
    if ws.cell(r, 6).value == 'P1': ws.cell(r, 6).fill = PatternFill('solid', start_color='F4CCCC')

out = root / 'docs/画像制作リスト.xlsx'
wb.save(out)
print(out, len(chars), 'chars', len(chars) * len(EXPR), 'portraits', len(facs) * 2, 'backgrounds')
