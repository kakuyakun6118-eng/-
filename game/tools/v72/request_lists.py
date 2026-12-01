#!/usr/bin/env python3
"""Version 72:ChatGPT に絵を頼むための Excel の一覧を2つ作る(未制作の絵だけ)。

  python3 tools/v72/request_lists.py

入力:docs/portrait-request-list.xlsx(制作台帳。制作番号は変えない)、人物の記録(persons.extra.json)、歴史事件の定義(src/sim/history*.ts・historicalEvents.json)
出力:docs/v72-event-image-requests.xlsx(歴史事件の一枚絵 13枚)・docs/v72-portrait-requests.xlsx(残りの肖像 25枚)
"""
import glob
import json
import os
import re

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
DOCS = os.path.join(ROOT, "docs")


def ledger():
    wb = openpyxl.load_workbook(os.path.join(DOCS, "portrait-request-list.xlsx"), read_only=True)
    rows = list(wb["制作台帳"].iter_rows(values_only=True))
    hdr = rows[0]
    return [dict(zip(hdr, r)) for r in rows[1:] if r and r[-1] == "未制作"]


def persons():
    out = {}
    for f in glob.glob(os.path.join(ROOT, "src", "data", "**", "*.json"), recursive=True):
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue

        def walk(o):
            if isinstance(o, dict):
                if isinstance(o.get("id"), str) and "bio" in o and "name" in o:
                    out.setdefault(o["id"], o)
                for v in o.values():
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)
        walk(d)
    return out


def events(ids):
    src = "".join(open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(ROOT, "src", "sim", "history*.ts")))
    out = {}
    for i in ids:
        m = re.search(r'id: "' + i + r'",(.*?)(?=\n  \{\n|\n  // =====|\n\];)', src, re.S)
        if not m:
            continue
        b = m.group(1)
        g = lambda k: (re.search(k + r': "([^"]*)"', b) or [None, ""])[1]
        out[i] = dict(name=g("name"), year=(re.search(r"year: (\d+)", b) or [0, ""])[1], month=(re.search(r"month: (\d+)", b) or [0, ""])[1],
                      place=(re.search(r'place: \{ name: "([^"]*)"', b) or [0, ""])[1], persons=re.findall(r'"([a-z_0-9]+)"', (re.search(r"persons: \[([^\]]*)\]", b) or [0, ""])[1]),
                      background=g("background"), history=g("history"))
    d = json.load(open(os.path.join(ROOT, "src", "data", "rules", "historicalEvents.json"), encoding="utf-8"))
    for e in (d if isinstance(d, list) else d.get("events", [])):
        if e.get("id") in ids and e["id"] not in out:
            pl = e.get("place")
            out[e["id"]] = dict(name=e.get("name"), year=e.get("year"), month=e.get("month"), place=pl.get("name") if isinstance(pl, dict) else (pl or ""),
                                persons=e.get("persons", []), background=e.get("background", ""), history=e.get("history", ""))
    return out


# 一枚絵の構図の案(事件ごと。時代に合う装い・地形を書く)
SCENE = {
    "yongjia311": "燃え上がる洛陽の宮殿と城門。黒煙の空。城壁の下を逃げまどう官人と民。遠くの丘に、匈奴の漢の騎馬の軍勢と旗。夕暮れ",
    "changan316": "冬の長安の城門の前。飢えにやつれた晋の兵と官人。白い喪服で羊を引き、棺を担いで降る若い皇帝(愍帝)の小さな姿。城外に整列する劉曜の軍勢と旗。曇天",
    "dongjin318": "江南の建康の宮殿の前庭。春。即位の礼に臨む司馬睿の小さな後ろ姿と、並ぶ王導ら琅邪王氏の重臣たち。背後に長江と緑の丘",
    "houzhao319": "華北の襄国の城。冬の平原。城壁の上で趙王を称する石勒の小さな姿と、見上げる羯族・漢人の将兵。翻る「趙」の旗",
    "unify376": "河西回廊の姑臧の城。乾いた荒野と祁連山の雪の峰。城門を開いて降る前涼の人々と、迎える前秦の大軍の隊列",
    "feishui383": "淝水の川岸。秋の夕方。崩れて退く前秦の大軍(騎兵・歩兵・旗が倒れる)と、浅瀬を渡って攻め込む東晋の北府兵。遠くの八公山の草木",
    "beiwei386": "草原の牛川。早春の雪解けの草原。天幕と馬の群れ。諸部の長に推されて代王に即く若い拓跋珪の小さな姿",
    "beifa416": "黄河をさかのぼる東晋の大船団(楼船・艨艟)と、岸を進む歩兵の隊列。遠くに洛陽の城壁。夏の晴天",
    "song420": "建康の宮殿の大殿。禅譲の儀式。玉璽を捧げる晋の官人と、壇上に進む劉裕の小さな姿。並ぶ百官",
    "beiliang439": "河西回廊の姑臧の城を囲む北魏の大軍(鮮卑の騎兵)。乾いた大地と砂塵。城門から出て降る北涼の人々",
    "liuzhen523": "北辺の六鎮の砦(沃野鎮)。荒れた草原と土の城壁。蜂起する鎮兵と、燃える倉。冬の灰色の空",
    "sui581": "長安の宮殿。即位の礼。北周の静帝から位を譲られる楊堅の小さな姿と、並ぶ百官。新しい国の旗",
    "sui589": "長江を渡る隋の大軍船と、対岸の建康の城。夜明け。上陸する兵と、燃える陳の宮殿",
}

COMMON_EV = ("写実的で重厚な歴史画(油彩のような質感・三國志14やTotal Warシリーズのような重厚さ)。横長(16:9)。人物の顔は小さく、場面の雰囲気と規模を描く。"
             "時代(4〜6世紀の中国・五胡十六国〜南北朝)に合う装い・建物・武具だけを描く。明・清の官服や官帽、満洲式の辮髪、近世以降の甲冑、日本式の兜、西洋の板金鎧、現代の小物は描かない。"
             "文字・印・枠・透かしは入れない(旗の字だけは可)。実在の画家・作品の模写にしない。")


def era_wear(year):
    try:
        y = int(year)
    except (TypeError, ValueError):
        return "4世紀の中国(西晋〜東晋・五胡十六国)の装い"
    return "5〜6世紀の中国(南北朝)の装い" if y >= 420 else "4〜5世紀の中国(東晋・五胡十六国)の装い"


def style(ws, widths):
    head = PatternFill("solid", fgColor="DDE6F0")
    for c in ws[1]:
        c.font = Font(bold=True)
        c.fill = head
        c.alignment = Alignment(wrap_text=True, vertical="top")
    for col, w in widths.items():
        ws.column_dimensions[col].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "C2"


def readme(wb, title, lines):
    ws = wb.active
    ws.title = "説明"
    ws.append([title])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append([])
    for k, v in lines:
        ws.append([k, v])
    ws.column_dimensions["A"].width = 18
    ws.column_dimensions["B"].width = 110
    for row in ws.iter_rows(min_row=3):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")


def main():
    rows = ledger()
    P = persons()
    ev_rows = [r for r in rows if r["種類"] == "歴史事件の一枚絵"]
    pt_rows = [r for r in rows if r["種類"] != "歴史事件の一枚絵"]
    E = events([r["人物ID"][3:] for r in ev_rows])

    # ---- 歴史事件の一枚絵 ----
    wb = openpyxl.Workbook()
    readme(wb, "歴史事件の一枚絵の制作依頼(ChatGPT 用・Version 72)", [
        ("使い方", "「一枚絵の依頼」の「ChatGPTへの指示文(コピー用)」をそのまま貼り付けると、1枚ずつ作れます。1回に1枚ずつ頼んでください。"),
        ("できた絵", "「ファイル名」の名前で保存してください(.webp でも .png でも可)。横長(16:9)。ゲームの public/events/ に置くと、事件の画面に出ます。"),
        ("制作番号", "肖像の制作台帳(docs/portrait-request-list.xlsx)の制作番号と同じです(143〜155)。番号は変えません。"),
        ("内容", "事件の背景と史実の結果は、ゲームの歴史事件の説明と同じ文です。構図の案は、時代に合う場面になるように書いたものです(細部は創作)。"),
        ("数", f"{len(ev_rows)}枚(すべて未制作)"),
    ])
    ws = wb.create_sheet("一枚絵の依頼")
    ws.append(["制作番号", "事件名", "事件ID", "年月", "場所", "登場する人物", "事件の背景", "史実の結果", "構図の案", "絵の形", "ファイル名", "ChatGPTへの指示文(コピー用)", "制作状況"])
    for r in ev_rows:
        eid = r["人物ID"][3:]
        e = E.get(eid, {})
        e["place"] = e.get("place") or {"beifa416": "建康から洛陽・長安へ", "song420": "建康"}.get(eid, "")
        ym = f'{e.get("year", "")}年{e.get("month", "")}月' if e.get("year") else ""
        scene = SCENE.get(eid, "")
        prompt = f'{COMMON_EV}場面:{e.get("name") or r["人物名(読み)"]}({ym}{"・" + e["place"] if e.get("place") else ""})。{scene}。背景:{e.get("background", "")}'
        ws.append([r["制作番号"], e.get("name") or r["人物名(読み)"], eid, ym, e.get("place", ""), "・".join(P.get(x, {}).get("name", x) for x in e.get("persons", [])), e.get("background", ""), e.get("history", ""), scene,
                   "横長 16:9(1920×1080 以上)", r["ファイル名"], prompt, "未制作"])
    style(ws, {"A": 8, "B": 24, "C": 14, "D": 10, "E": 12, "F": 22, "G": 48, "H": 48, "I": 48, "J": 16, "K": 20, "L": 90, "M": 10})
    wb.save(os.path.join(DOCS, "v72-event-image-requests.xlsx"))

    # ---- 残りの肖像 ----
    wb = openpyxl.Workbook()
    readme(wb, "残りの肖像の制作依頼(ChatGPT 用・Version 72)", [
        ("使い方", "「肖像の依頼」の「ChatGPTへの指示文(コピー用)」をそのまま貼り付けると、1枚ずつ作れます。1回に1人(1枚)ずつ頼んでください。"),
        ("できた絵", "「ファイル名」の名前で保存してください(.webp でも .png でも可)。取り込みのときに 256×256 の正方形にそろえます。"),
        ("制作番号", "肖像の制作台帳(docs/portrait-request-list.xlsx)の制作番号と同じです。番号は変えません。"),
        ("人物の経歴", "ゲームの人物の記録(史料にもとづく要約)です。顔立ちは、ほかの人物と描き分けるための創作です。"),
        ("直したこと", "拓跋什翼犍の旗を「秦」から「代」に(代王のため)、鳩摩羅什の装いを僧の衣と剃髪に(学僧のため)、南北朝の人物の装いの年代を「5〜6世紀」に直しました。"),
        ("数", f"{len(pt_rows)}枚(すべて未制作)"),
    ])
    ws = wb.create_sheet("肖像の依頼")
    ws.append(["制作番号", "人物名(読み)", "人物ID", "所属・立場", "民族・文化的背景", "性別", "年齢(描く時点)", "人物の経歴(背景)", "顔立ち", "髪型", "髭", "衣装", "甲冑", "絵の背景", "軍旗", "必要な差分", "ファイル名", "ChatGPTへの指示文(コピー用)", "制作状況"])
    for r in pt_rows:
        pid = r["人物ID"]
        p = P.get(pid, {})
        bio = p.get("bio", "")
        title = p.get("title", "")
        flag = r["軍旗"] or ""
        wear = r["衣装"] or ""
        face = r["顔立ち"] or ""
        prompt = r["ChatGPTへの指示文(コピー用)"] or ""
        if pid == "tuoba_shiyijian":
            flag = "「代」の字の旗"
        if pid == "kumarajiva":
            wear = "赤茶色の袈裟と僧衣、剃髪(仏教の学僧の姿)。"
            face = "面長、穏やかで深い目、高い鼻、薄い唇、白い短い髭、老いた細身、思慮深く落ち着いた表情、人を引きつける静かな佇まい"
            prompt = re.sub(r"装い:.*?。顔の設計\(創作\):.*$", f"装い:{wear}顔の設計(創作):{face}。", prompt)
        y = re.search(r"(\d{3})年", r["年齢"] or "")
        prompt = prompt.replace("4世紀の中国(西晋〜東晋・五胡十六国)の装い", era_wear(y.group(1) if y else None))
        if pid == "tuoba_shiyijian":
            prompt = prompt.replace("後秦", "代")
        if bio and bio not in prompt:
            prompt += f"人物の経歴:{bio}"
        if flag:
            prompt += f"背景:暗い背景に{flag}。"
        ws.append([r["制作番号"], r["人物名(読み)"], pid, (title + "・" if title else "") + (r["所属勢力"] or ""), r["民族・文化的背景"], r["性別"], r["年齢"], bio, face, r["髪型"], r["髭"], wear, r["甲冑"],
                   "暗い背景に所属の国の軍旗", flag, r["必要な差分"], r["ファイル名"], prompt, "未制作"])
    style(ws, {"A": 8, "B": 22, "C": 18, "D": 20, "E": 14, "F": 6, "G": 16, "H": 50, "I": 40, "J": 16, "K": 14, "L": 30, "M": 12, "N": 18, "O": 14, "P": 14, "Q": 22, "R": 90, "S": 10})
    wb.save(os.path.join(DOCS, "v72-portrait-requests.xlsx"))
    print("events", len(ev_rows), "portraits", len(pt_rows))


if __name__ == "__main__":
    main()
