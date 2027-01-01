#!/usr/bin/env python3
"""Русские названия камней и уникальных вещей: src/data/gems.json и src/data/uniques.json.
Берём из https://github.com/repoe-fork/poe2 (data и data/Russian: base_items/*Skill Gem.json, uniques.json).
Запуск: build-gems.py <data>"""
import json, sys
from pathlib import Path

data, out = Path(sys.argv[1]), Path(__file__).parent.parent / "src" / "data"
load = lambda p: json.loads((data / p).read_text())
def save(file, rows):
    rows = {k: v for k, v in sorted(rows.items()) if k and v and k != v and not k.startswith("[")}
    (out / file).write_text("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False)}" for k, v in rows.items()) + "\n}\n")
    print(file, len(rows))
gems = {}
for kind in ("Active", "Meta", "Support"):
    russian = load(f"Russian/base_items/{kind} Skill Gem.json")
    for key, item in load(f"base_items/{kind} Skill Gem.json").items(): gems.setdefault(item["name"], russian[key]["name"])
save("gems.json", gems)
russian = load("Russian/uniques.json")
save("uniques.json", {u["name"]: russian[k]["name"] for k, u in load("uniques.json").items() if k in russian})
