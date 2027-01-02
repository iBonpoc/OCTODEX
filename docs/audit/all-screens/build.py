#!/usr/bin/env python3
"""index.csv и обзорные листы из results/*.json. Запуск: python3 docs/audit/all-screens/build.py [--sheets]"""
import csv, glob, json, os, re, subprocess, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
res = []
cov = "results/states-coverage.json"
covmap = json.load(open(cov)) if os.path.exists(cov) else {}
for f in sorted(glob.glob("results/*.json")):
    if f.endswith("states-coverage.json") or "probe" in f: continue
    sec = re.match(r"results/(.+)-(\d+)-(dark|light)\.json", f).group(1)
    for r in json.load(open(f)).values(): res.append({**r, "sec": sec})
rows, seen = [], set()
for r in res:
    shot = f"shots/{r['file']}" if r["file"] else ""
    st, note = r["status"], r.get("note", "")
    wide = {"menus-ask-gutters-win", "menus-ask-gutters-new", "menus-gutters-view-more", "menus-gutters-view-who", "menus-help-est-deposit", "gutters-view-who-menu", "gutters-view-panel-menu"}
    if r["width"] == 390 and any(r["name"] == w or w.endswith(r["name"]) for w in wide) and st == "снято":
        note = (note + " " if note else "") + "снято на широком экране (820/1280): на телефоне этого окна нет"
    if st == "снято" and not os.path.exists(shot): st, note, shot = "не снято", "файл снимка не найден", ""
    for k in r["keys"] or [r["name"]]:
        # состояния, тосты, плашки, селекторы: место из описи привязано к снимку того же вида, само оно не открывалось
        if r["sec"] == "states" and k in covmap and st == "снято":
            rows.append([k, r["sec"], shot, "тот же вид", "отдельно это место не открывалось: снят представитель того же вида и варианта", r["title"]])
        else:
            rows.append([k, r["sec"], shot, st, note, r["title"]])
        seen.add(k)
for k, v in covmap.items():
    if k in seen: continue
    rows.append([k, "states-виды", "", "не снято", v[4:].strip(" :") if v.startswith("НЕТ") else f"представитель {v} не снят", ""]); seen.add(k)
# что из списков первого захода не попало ни в один сценарий
for f in sorted(glob.glob("lists/*.tsv")):
    for line in open(f):
        k = line.split("\t")[0].strip()
        if k and k not in seen: rows.append([k, os.path.basename(f)[:-4], "", "не снято", "нет записи в сценариях", ""]); seen.add(k); print("без записи:", k, f)
rows.sort()
with open("index.csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["адрес или файл:строка", "раздел", "снимок", "отметка", "причина / примечание", "что на снимке"]); w.writerows(rows)
from collections import Counter
print(len(rows), Counter(x[3] for x in rows))
if "--sheets" in sys.argv:
    os.makedirs("sheets", exist_ok=True)
    for f in glob.glob("sheets/*"): os.remove(f)
    base = [r for r in res if r["width"] == 390 and r["theme"] == "dark" and r["file"] and os.path.exists("shots/" + r["file"])]
    names = {"sheet": "okna-snizu", "center": "okna-po-centru", "menu": "menyu", "plus": "plyus", "help": "spravka", "selector": "selektory",
             "confirm": "podtverzhdeniya", "toast": "tosty", "banner": "plashki", "state": "sostoyaniya", "gutters": "gutters", "client": "klient", "pdf": "pdf", "screen": "ekrany"}
    ru = {"sheet": "Окна снизу", "center": "Окна по центру", "menu": "Меню «⋯» и выбор", "plus": "«＋»", "help": "Справка «?»", "selector": "Селекторы",
          "confirm": "Подтверждения", "toast": "Тосты", "banner": "Плашки", "state": "Состояния", "gutters": "Gutters", "client": "Страницы клиента", "pdf": "PDF", "screen": "Экраны"}
    for kind in names:
        items = sorted([r for r in base if r["kind"] == kind], key=lambda r: (r["sec"], r["name"]))
        uniq = {r["file"]: r for r in items}.values(); uniq = list(uniq)
        for i in range(0, len(uniq), 32):
            out = f"sheets/{names[kind]}-{i//32+1:02d}.png"
            spec = {"out": out, "title": f"{ru[kind]} · 390 тёмная · лист {i//32+1}", "cols": 8, "w": 260,
                    "items": [{"title": r["title"], "file": "shots/" + r["file"]} for r in uniq[i:i+32]]}
            json.dump(spec, open("/tmp/sheet-spec.json", "w"), ensure_ascii=False)
            subprocess.run(["node", "sheet.cjs", "/tmp/sheet-spec.json"], check=True)
        if uniq: print(kind, len(uniq))
