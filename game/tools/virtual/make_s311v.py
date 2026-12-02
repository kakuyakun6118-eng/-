#!/usr/bin/env python3
"""Version 72:仮想シナリオ「炎漢再興 ― 洛陽炎上」(s311v・311年7月)を作る。

史実の311年のシナリオ(s311)を土台に、304年の仮想シナリオ(s304v)の楚(劉皓とその家臣・軍団・皇族)を加える。
  python3 tools/virtual/make_s311v.py
作るもの:src/data/scenarios/s311v.json。あわせて、シナリオごとのデータ(首都・人物の居所・開始時の外交・
皇室の位・史実の人物の登場・名品の持ち主・目録)に s311v の項目を加える(何度実行しても同じ結果になる)。
"""
import collections
import copy
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SC = os.path.join(ROOT, "src", "data", "scenarios")
RULES = os.path.join(ROOT, "src", "data", "rules")
OD = collections.OrderedDict


def load(p):
    return json.load(open(p, encoding="utf-8"), object_pairs_hook=OD)


def save(p, d):
    raw = open(p, encoding="utf-8").read() if os.path.exists(p) else "{\n "
    ind = 1 if raw.startswith("{\n ") and not raw.startswith("{\n  ") else 2
    open(p, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=ind) + "\n")


base = load(os.path.join(SC, "s311.json"))
v = load(os.path.join(SC, "s304v.json"))
s = copy.deepcopy(base)
s["id"] = "s311v"
s["name"] = "炎漢再興 ― 洛陽炎上"
s["summary"] = ("311年、漢(劉聡)の軍が洛陽を落とし、晋の懐帝は捕らえられた。荊州の襄陽に拠る楚王 劉皓(31歳)は、"
                "荊州をほぼ収めて国の土台を築いている。晋の諸州は秦王 司馬鄴を立てて抗い、石勒・王弥は漢の将として華北を荒らす。"
                "洛陽を取り戻し、漢室の正統を劉聡の漢と争え(仮想シナリオ)。")
s["scenarioNote"] = ("仮想シナリオ「炎漢再興」の311年版(Version 72)。史実の311年のシナリオに、架空の楚(劉皓)を加えた。"
                     "楚は304年の挙兵から7年、荊州の6都市を収めた(長沙は流民の杜弢が拠る)。晋の諸州は、のちの愍帝 司馬鄴(秦王・12歳)を"
                     "君主とした(史実では313年に長安で即位。ゲームでは西晋の皇統がまだ続いていることを表すため)。")
s["virtual"] = True
s["statCap"] = v.get("statCap", 120)

# 勢力:楚を先頭に。柔然と諸部族(漠北・漠南の牧地)を加える
chu = [f for f in v["factions"] if f["id"] == "chu"][0]
extra_f = [f for f in v["factions"] if f["id"] in ("rouran", "tribes")]
have = {f["id"] for f in s["factions"]}
s["factions"] = [copy.deepcopy(chu)] + s["factions"] + [copy.deepcopy(f) for f in extra_f if f["id"] not in have]
for f in s["factions"]:
    if f["id"] == "jin":
        f["name"] = "晋(秦王 司馬鄴)"
        f["ruler"] = "司馬鄴"

# 都市:楚は荊州の6都市(長沙は杜弢)。仮想シナリオだけの都市(新野・柔然の牧地・漠北の牧地)を加える
s["extraCities"] = copy.deepcopy(v["extraCities"])
CHU = ["xiangyang", "jiangling", "wan", "wuchang", "xinye", "shangyong"]
for c in CHU:
    s["cityOwners"][c] = "chu"
for e in v["extraCities"]:
    if e["id"] not in CHU:
        s["cityOwners"][e["id"]] = v["cityOwners"][e["id"]]
s["ownerNote"] = base.get("ownerNote", "") + " 仮想シナリオ:楚が荊州の襄陽・江陵・宛・武昌・新野・上庸を持つ(架空)。漠北・漠南の牧地は柔然と諸部族。"

# 太守:楚の都市は楚の家臣(s304v の配置。上庸は馬玄)。晋の太守だった人は、太守の任を解く(人物は晋に残る)
for c in CHU:
    s["governors"].pop(c, None)
for c, pid in v["governors"].items():
    if v["cityOwners"].get(c) == "chu":
        s["governors"][c] = pid
s["governors"]["shangyong"] = "vh_ma_xuan"  # 軍団長でない家臣(指揮官は太守を兼ねない決まり)

# 人物:楚の家臣・皇族(劉承・劉威・劉睿・劉瑛・韓瑤)を加える。晋の君主は秦王 司馬鄴(荀藩は臣下に)
for pid, r in v["roster"].items():
    if r.get("factionId") == "chu":
        s["roster"][pid] = copy.deepcopy(r)
# 皇族の子(劉承・劉威・劉睿・劉瑛・韓瑤)は名簿に書かない(12歳未満は名簿に載せない決まり)。開始のときに、父母のもとに生まれていることになる(Court の開始の処理)
for pid in ["vh_liu_cheng", "vh_liu_wei", "vh_liu_rui", "vh_liu_ying", "vh_han_yao"]:
    s["roster"].pop(pid, None)
s["roster"]["xun_fan"] = OD([("factionId", "jin"), ("title", "司空")])
s["roster"]["sima_ye"] = OD([("factionId", "jin"), ("role", "ruler"), ("title", "秦王"), ("note", "11歳の幼い君主。晋の諸州の臣(荀藩・閻鼎ら)が奉じる(史実では312年に長安へ入り、313年に即位して愍帝となる)。ゲームでは、西晋の皇統が続いていることを表すため、311年から晋の諸州の君主とする(仮想シナリオの設定)")])

# 軍団:楚の軍団(s304v と同じ顔ぶれ。7年で兵は2割増し)
for a in v["armies"]:
    if a["factionId"] == "chu":
        b = copy.deepcopy(a)
        b["troops"] = {k: int(round(n * 1.2)) for k, n in a["troops"].items()}
        s["armies"].append(b)

# 外交:楚は晋の諸州と荊州を争って戦争中、劉聡の漢・杜弢とも敵対(洛陽を焼いた漢は、漢室再興の敵)
rel = s["relations"]
rel["chu|jin"] = "war"
rel["chu|du_tao"] = "war"
rel["chu|han_zhao"] = "war"
s["relationNote"] = base.get("relationNote", "") + " 仮想シナリオ:楚は晋の諸州と荊州を争い、杜弢・漢(劉聡)とも戦争中。"
s["startTreasury"] = {"chu": {"gold": 240000, "grain": 1100000}}
s.pop("startGarrison", None)
s["pastEvents"] = OD([("vh_sandai", "1"), ("vh_chuwang", "chu")])
save(os.path.join(SC, "s311v.json"), s)

# ---- シナリオごとのデータ ----
cap = load(os.path.join(SC, "capitals.json"))
c311 = copy.deepcopy(cap["scenarios"]["s311"])
for k, x in cap["scenarios"]["s304v"].items():
    if k == "chu":
        c311[k] = copy.deepcopy(x)
cap["scenarios"]["s311v"] = c311
save(os.path.join(SC, "capitals.json"), cap)

pl = load(os.path.join(SC, "placements.json"))
p311 = copy.deepcopy(pl["scenarios"]["s311"])
for k, x in pl["scenarios"]["s304v"].items():
    if k.startswith("vh_"):
        p311[k] = copy.deepcopy(x)
pl["scenarios"]["s311v"] = p311
save(os.path.join(SC, "placements.json"), pl)

dip = load(os.path.join(RULES, "diplomacyStart.json"))
d311 = copy.deepcopy(dip["s311"])
for k, x in dip["s304v"].items():
    if "chu" in k.split("|"):
        d311[k] = copy.deepcopy(x)
dip["s311v"] = d311
save(os.path.join(RULES, "diplomacyStart.json"), dip)

fam = load(os.path.join(RULES, "family.json"))
fam["heirs"]["s311v"] = copy.deepcopy(fam["heirs"].get("s311", {}))
r = copy.deepcopy(fam["ranks"].get("s311", {}))
for k in ("chu", "rouran", "tribes"):
    if k in fam["ranks"]["s304v"]:
        r[k] = fam["ranks"]["s304v"][k]
fam["ranks"]["s311v"] = r
for d in fam["debuts"]:
    if "s304v" in d.get("scenarios", []) and d["year"] > 311 and "s311v" not in d["scenarios"]:
        d["scenarios"].append("s311v")
for m in fam.get("plannedMarriages", []):
    if "s304v" in m.get("scenarios", []) and "s311v" not in m["scenarios"]:
        m["scenarios"].append("s311v")
save(os.path.join(RULES, "family.json"), fam)

tr_p = os.path.join(ROOT, "src", "data", "treasures", "treasures.json")
tr = load(tr_p)
for it in tr["items"]:
    h = it.get("holdings", {})
    if "s311" in h:
        h["s311v"] = h["s311"]
save(tr_p, tr)

cat = load(os.path.join(SC, "catalog.json"))
if not any(x["id"] == "s311v" for x in cat["scenarios"]):
    i = [j for j, x in enumerate(cat["scenarios"]) if x["id"] == "s304v"][0]
    cat["scenarios"].insert(i + 1, OD([("id", "s311v"), ("year", 311), ("title", "炎漢再興 ― 洛陽炎上"),
        ("summary", "漢(劉聡)の軍が洛陽を焼き、懐帝は捕らえられた。荊州を収めた楚王 劉皓は、漢室の正統を劉聡の漢と争う(仮想シナリオ)。"),
        ("status", "ready"), ("category", "virtual"), ("powers", ["楚(劉皓)", "漢(劉聡)", "晋(秦王 司馬鄴)", "琅邪王 司馬睿", "石勒軍"]),
        ("figures", ["劉皓", "劉聡", "石勒", "司馬睿", "司馬鄴"])]))
save(os.path.join(SC, "catalog.json"), cat)
print("s311v:", len(s["factions"]), "勢力・楚の都市", len(CHU), "・人物", len(s["roster"]), "・軍団", len(s["armies"]))
