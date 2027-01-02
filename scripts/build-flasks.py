#!/usr/bin/env python3
"""Флаконы и обереги: src/data/flasks.json. Числа и русские имена из https://github.com/repoe-fork/poe2
(data и data/Russian, base_items/{LifeFlask,ManaFlask,UtilityFlask}.json), уровни из Path of Building (src/Data/Bases/flask.lua).
Запуск: build-flasks.py <data> <flask.lua>"""
import json, re, sys
from pathlib import Path

data, lua = Path(sys.argv[1]), Path(sys.argv[2]).read_text()
load = lambda p: json.loads((data / p).read_text())
level = {}
for block in lua.split("itemBases[")[1:]:
    found = re.search(r"req = \{[^}]*level = (\d+)", block)
    level[re.search(r'name = "([^"]+)"', block).group(1)] = int(found.group(1)) if found else 1
rows = []
for file, kind in (("LifeFlask", "life"), ("ManaFlask", "mana"), ("UtilityFlask", "charm")):
    russian = load(f"Russian/base_items/{file}.json")
    for key, item in load(f"base_items/{file}.json").items():
        p = item["properties"]
        if item["name"] not in level: continue  # в игре такой основы нет
        rows.append((item["name"], {"ru": russian[key]["name"], "kind": kind, "amount": p["life_per_use"] or p["mana_per_use"] or 0, "seconds": p["duration"] / 10, "use": p["charges_per_use"], "max": p["charges_max"], "level": level[item["name"]]}))
out = Path(__file__).parent.parent / "src" / "data" / "flasks.json"
out.write_text("{\n" + ",\n".join(f"{json.dumps(n)}: {json.dumps(v, ensure_ascii=False)}" for n, v in rows) + "\n}\n")
print(len(rows))
