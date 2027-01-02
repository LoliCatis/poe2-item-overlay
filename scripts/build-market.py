"""Собирает src/data/market.json: названия товаров обмена, основы всех классов и ступени их свойств.

Источники:
  mods.json, base_items.json  https://github.com/repoe-fork/poe2
  тексты                      https://github.com/Kvan7/Exiled-Exchange-2 (renderer/public/data, MIT)

Запуск: python3 scripts/build-market.py <mods.json> <base_items.json> <папка Exiled-Exchange-2> <версия игры>
"""
import json
import pathlib
import re
import sys

mods_path, bases_path, ee2, version = sys.argv[1:5]
out = pathlib.Path(__file__).resolve().parent.parent / "src" / "data"
ee2 = pathlib.Path(ee2) / "renderer" / "public" / "data"
SLOT = {
    "Body Armour": "body_armour", "Helmet": "helmet", "Gloves": "gloves", "Boots": "boots", "Shield": "shield", "TowerShield": "shield", "CrestShield": "shield",
    "Targe": "shield", "Buckler": "shield", "Focus": "focus", "One Hand Mace": "mace1", "Two Hand Mace": "mace2", "Warstaff": "quarterstaff", "Crossbow": "crossbow",
    "Two Hand Sword": "sword2", "One Hand Sword": "sword1", "Spear": "spear", "Bow": "bow", "Talisman": "talisman", "Dagger": "dagger", "Claw": "claw", "Two Hand Axe": "axe2",
    "One Hand Axe": "axe1", "Flail": "flail", "Wand": "wand", "Staff": "staff", "Sceptre": "sceptre", "Quiver": "quiver", "Ring": "ring", "Amulet": "amulet", "Belt": "belt", "Jewel": "jewel",
}


def rows(lang, name):
    with open(ee2 / lang / name, encoding="utf-8") as f:
        return [json.loads(x) for x in f if x.strip()]


refs = {}
for r in rows("en", "stats.ndjson"):
    for stat in r.get("stats", [r]):
        for m in stat.get("matchers", []):
            refs.setdefault(re.sub(r"\s+", " ", m["string"]).strip().lower(), stat["ref"])
russian = {}
for r in rows("ru", "items.ndjson"):
    if "name" in r:
        russian.setdefault(r["refName"], r["name"])

NUM = r"\(?-?\d+(?:\.\d+)?(?:-+\d+(?:\.\d+)?)?\)?"
plain = lambda t: re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", t)


def parse(text):
    """Строки свойства: английское имя и самое большое среднее число на каждой."""
    found = []
    for line in plain(text).split("\n"):
        ref = refs.get(re.sub(r"\s+", " ", re.sub(r"[+]?" + NUM, "#", line)).strip().lower())
        if not ref:
            return None
        nums = [[abs(float(x)) for x in re.findall(r"\d+(?:\.\d+)?", n)] for n in re.findall(NUM, line)] or [[1.0]]
        found.append((ref, round(sum(n[0] for n in nums) / len(nums), 2), round(sum(n[-1] for n in nums) / len(nums), 2)))
    return found


mods = json.load(open(mods_path, encoding="utf-8"))
items = json.load(open(bases_path, encoding="utf-8"))
usable = [m for m in mods.values() if m["domain"] in ("item", "misc") and m["generation_type"] in ("prefix", "suffix") and m["text"] and not m.get("is_essence_only")]
known = {w["tag"] for m in usable for w in m["spawn_weights"]}

bases, groups = {}, {}
for b in items.values():
    slot = SLOT.get(b["item_class"])
    if not slot or b["release_state"] != "released" or b["name"].startswith("[") or b["name"] not in russian:
        continue
    tags = tuple(t for t in b["tags"] if t in known)
    key = (slot, b["domain"], tags)
    groups.setdefault(key, None)
    implicit = [ref for i in b["implicits"] if i in mods and mods[i]["text"] for ref, *_ in (parse(mods[i]["text"]) or [])]
    bases.setdefault(b["name"], [russian[b["name"]], key, b["drop_level"], implicit])

lost = set()
tables = {}
for key in groups:
    slot, domain, tags = key
    table = {}
    for m in usable:
        if m["domain"] != domain:
            continue
        # Первая подходящая метка решает, выпадает ли свойство: так устроены данные игры.
        if not next((w["weight"] for w in m["spawn_weights"] if w["tag"] in tags), 0):
            continue
        found = parse(m["text"])
        if not found:
            lost.add(plain(m["text"]).split("\n")[0][:90])
            continue
        name = " + ".join(f[0] for f in found)
        table.setdefault(name, {"type": m["generation_type"][0], "tiers": []})["tiers"].append([m["required_level"], *[[lo, hi] for _, lo, hi in found]])
    for g in table.values():
        g["tiers"].sort(key=lambda t: (t[0], t[1]))
    tables[key] = table

# Одинаковые таблицы храним один раз.
order, index = [], {}
for key, table in tables.items():
    text = json.dumps([key[0], table], sort_keys=True)
    if text not in index:
        index[text] = len(order)
        order.append({"slot": key[0], "mods": table})
    tables[key] = index[text]
goods = {i: b["name"] for i, b in items.items() if b["item_class"] not in SLOT and b["release_state"] == "released" and not b["name"].startswith("[") and b["name"]}
data = {
    "version": version,
    "goods": goods,
    "names": {n: russian[n] for n in sorted(set(goods.values())) if n in russian},
    "bases": {n: [ru, tables[k], drop, imp] for n, (ru, k, drop, imp) in bases.items()},
    "tables": order,
}
(out / "market.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
print("товаров", len(goods), "по-русски", len(data["names"]), "| основ", len(bases), "| таблиц", len(order))
print("без текста:", len(lost))
for s in sorted(lost):
    print("  ", s)
