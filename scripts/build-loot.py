#!/usr/bin/env python3
"""Валюта, предзнаменования, усилители и свойства путевых камней: src/data/loot.json.
Берём из https://github.com/repoe-fork/poe2 (data и data/Russian: base_items/*.json, augments.json, mods.json).
Запуск: build-loot.py <data>"""
import json, re, sys
from pathlib import Path

data, out = Path(sys.argv[1]), Path(__file__).parent.parent / "src" / "data" / "loot.json"
load = lambda p: json.loads((data / p).read_text())
plain = lambda s: " ".join(re.sub(r"\[(?:[^|\]]*\|)?([^\]]*)\]", r"\1", s or "").split())
# Числа у каждого камня свои, поэтому строки сравниваем без них. То же самое делает norm в src/loot.js.
def norm(s):
    s = re.sub(r"\(-?[\d.,]+-+[\d.,]+\)", "#", plain(s))
    return re.sub(r"[+−-]#", "#", re.sub(r"\d+(?:[.,]\d+)?", "#", s)).lower()

things = {}
for file, kind in (("StackableCurrency", "currency"), ("Omen", "omen"), ("SoulCore", "rune")):
    russian = load(f"Russian/base_items/{file}.json")
    for key, item in load(f"base_items/{file}.json").items():
        ru = russian.get(key)
        if not ru or item.get("release_state") != "released" or "[DNT" in item["name"]: continue
        text = plain(ru["properties"]["description"])
        if kind == "currency" and not text: continue
        things.setdefault(item["name"], [ru["name"], kind, text, key])
augments = load("Russian/augments.json")
for row in things.values():
    key = row.pop()
    if row[1] == "rune": row.append({place: [plain(t) for t in e.get("stat_text") or []] for place, e in augments.get(key, {}).get("categories", {}).items() if e.get("stat_text")})

# tops: свойства путевых камней для строки поиска. Худшее число в каждой группе уровней (1–5, 6–10, 11–15, 16) и строки, как их пишет игра.
GROUPS = ["map_key_low", "map_key_medium", "map_key_high", "map_key_highest"]
# pays: чем платит каждое свойство. Игра складывает эти числа в верхние строки камня.
PAYS = {"map_map_item_drop_chance": "stones", "map_item_drop_rarity": "rarity", "map_pack_size": "pack", "map_monster_potency": "power", "map_number_of_magic_and_rare_packs": "rare"}
maps, tops, pays, russian = {}, {}, {}, load("Russian/mods.json")
for key, mod in load("mods.json").items():
    if mod["domain"] != "area" or mod["generation_type"] not in ("prefix", "suffix") or not any(w["weight"] > 0 for w in mod["spawn_weights"]): continue
    name = re.sub(r"^Map|\d+$", "", key)
    first = [plain(mod["text"].split("\n")[0]), plain(russian[key]["text"].split("\n")[0])]
    number = re.search(r"\((\d+)-(\d+)\)", first[0])
    top = tops.setdefault(name, [[0] * 4, *(re.sub(r"\(\d+-\d+\)|\d+", "#", t) for t in first)])
    pays[name] = {PAYS[s["id"].split("_+%")[0]]: s["min"] for s in mod["stats"] if s["id"].split("_+%")[0] in PAYS and s["id"].endswith("_from_map")}
    for tag in (w["tag"] for w in mod["spawn_weights"] if w["weight"] > 0):
        for i in ([GROUPS.index(tag)] if tag in GROUPS else range(4)): top[0][i] = max([int(n) for n in number.groups()] if number else [0])
    for text in (mod["text"], russian[key]["text"]):
        for line in text.split("\n"):
            maps[norm(line)] = "Reward" if re.search(r"Waystones found|Rarity of Items|Pack size|Magic and Rare Monsters|chance of Monster Modifiers|путевых камней|редкости находимых|размера групп|волшебных и редких|шанса появления свойств", plain(line)) \
                else "Effectiveness" if re.search(r"more Effectiveness|эффективности монстров", plain(line)) else name
rows = lambda d: "{\n" + ",\n".join(f"{json.dumps(k, ensure_ascii=False)}:{json.dumps(v, ensure_ascii=False)}" for k, v in sorted(d.items())) + "\n}"
out.write_text('{"things":' + rows(things) + ',\n"maps":' + rows(maps) + ',\n"tops":' + rows(tops) + ',\n"pays":' + rows(pays) + "}\n")
print(len(things), len(maps))
