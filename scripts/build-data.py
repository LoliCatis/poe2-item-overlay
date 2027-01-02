"""Собирает src/data/{tiers,lines,bases,names,passives}.json.

Источники:
  mods.json  https://github.com/repoe-fork/poe2 (data/mods.json)
  тексты     https://github.com/Kvan7/Exiled-Exchange-2 (renderer/public/data, MIT)

Запуск: python3 scripts/build-data.py <mods.json> <папка Exiled-Exchange-2> <версия игры>
"""
import json
import pathlib
import re
import sys

mods_path, ee2, version = sys.argv[1:4]
out = pathlib.Path(__file__).resolve().parent.parent / "src" / "data"
ee2 = pathlib.Path(ee2) / "renderer" / "public" / "data"

ARMOUR = ["dex", "str", "int", "str_dex", "str_int", "dex_int", "str_dex_int"]
SLOTS = {
    "bow": ["bow", "ranged", "two_hand_weapon", "weapon"],
    "quiver": ["quiver"],
    "ring": ["ring"],
    "amulet": ["amulet"],
    "belt": ["belt"],
}
# Остальное оружие: те же имена, что в src/value.js. Метки основ взяты из самой игры.
ONE, TWO = ["one_hand_weapon", "weapon"], ["two_hand_weapon", "weapon"]
SLOTS.update({f"{kind}{n}": [kind, *tags] for kind in ("sword", "axe", "mace") for n, tags in ((1, ONE), (2, TWO))})
SLOTS.update({kind: [kind, *ONE] for kind in ("spear", "flail", "dagger", "claw")})
SLOTS.update({"quarterstaff": ["warstaff", *TWO], "talisman": ["talisman", *TWO], "crossbow": ["crossbow", "ranged", *TWO],
              "wand": ["wand"], "sceptre": ["sceptre"], "staff": ["staff"], "focus": ["focus", "int_armour", "armour"]})
for a in ("str", "dex", "str_dex", "str_int"):
    SLOTS[f"shield:{a}"] = ["shield", f"{a}_shield", f"{a}_armour", "armour", *{"dex": ["buckler"], "str_dex": ["targe"]}.get(a, [])]
for slot in ("body_armour", "helmet", "gloves", "boots"):
    for a in ARMOUR:
        SLOTS[f"{slot}:{a}"] = [slot, f"{a}_armour", "armour"]

CATEGORY = {"Bow": "bow", "Quiver": "quiver", "Ring": "ring", "Amulet": "amulet", "Belt": "belt",
            "Body Armour": "body_armour", "Helmet": "helmet", "Gloves": "gloves", "Boots": "boots", "Jewel": "jewel",
            "One Hand Sword": "sword1", "Two Hand Sword": "sword2", "One Hand Axe": "axe1", "Two Hand Axe": "axe2", "One Hand Mace": "mace1", "Two Hand Mace": "mace2",
            "Spear": "spear", "Flail": "flail", "Dagger": "dagger", "Claw": "claw", "Warstaff": "quarterstaff", "Talisman": "talisman", "Crossbow": "crossbow",
            "Wand": "wand", "Sceptre": "sceptre", "Staff": "staff", "Focus": "focus", "Shield": "shield", "Buckler": "shield", "Targe": "shield", "CrestShield": "shield"}
# Самоцветы: своя область свойств и метки у каждой основы. Утерянные и вневременной пропускаем: их свойства на вещи написаны иначе.
JEWELS = {"Ruby": ["strjewel"], "Emerald": ["dexjewel"], "Sapphire": ["intjewel"], "Diamond": ["strjewel", "dexjewel", "intjewel"]}


def rows(lang, name):
    with open(ee2 / lang / name, encoding="utf-8") as f:
        return [json.loads(x) for x in f if x.strip()]


lines = {}
for lang in ("en", "ru"):
    table = {}
    for r in rows(lang, "stats.ndjson"):
        # Часть записей держит несколько вариантов одного текста в "stats".
        for stat in r.get("stats", [r]):
            for m in stat.get("matchers", []):
                s = re.sub(r"\s+", " ", m["string"]).strip().lower()
                entry = [stat["ref"]]
                if m.get("negate"):
                    entry.append(-1)
                table.setdefault(s, entry)
    lines[lang] = table

bases = {}
for lang in ("en", "ru"):
    for r in rows(lang, "items.ndjson"):
        slot = CATEGORY.get((r.get("craftable") or {}).get("category"))
        if slot and r.get("namespace") == "ITEM":
            bases[r["name"]] = slot

# Английские имена основ и уникальных вещей: Path of Building понимает только их.
names = {}
for r in rows("ru", "items.ndjson"):
    slot = CATEGORY.get((r.get("craftable") or {}).get("category"))
    if "name" in r and ((slot and r.get("namespace") == "ITEM") or r.get("namespace") == "UNIQUE"):
        names[r["name"]] = r["refName"]

# Русские названия крупных талантов дерева, ключ: номер таланта.
passives = {}
for r in rows("ru", "stats.ndjson"):
    for stat in r.get("stats", [r]):
        if stat.get("ref") == "Allocates #":
            for m in stat["matchers"]:
                if "value" in m:
                    passives[str(m["value"])] = m["string"].replace("Активирует ", "")

NUM = r"\(?-?\d+(?:\.\d+)?(?:-+\d+(?:\.\d+)?)?\)?"


def refs_of(text):
    found = []
    for line in text.split("\n"):
        line = re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", line)
        line = re.sub(r"[+]?" + NUM, "#", line)
        hit = lines["en"].get(re.sub(r"\s+", " ", line).strip().lower())
        if not hit:
            return None
        found.append(hit[0])
    return found


mods = json.load(open(mods_path, encoding="utf-8"))
tiers, skipped = {}, set()
for mod in mods.values():
    if mod["domain"] not in ("item", "misc") or mod["generation_type"] not in ("prefix", "suffix") or not mod["text"]:
        continue
    if mod["is_essence_only"]:
        continue
    slots = []
    places = SLOTS if mod["domain"] == "item" else {f"jewel:{n}": t for n, t in JEWELS.items()}
    for slot, tags in places.items():
        weight = next((w["weight"] for w in mod["spawn_weights"] if w["tag"] in tags or w["tag"] == "default"), 0)
        if weight > 0:
            slots.append(slot)
    if not slots:
        continue
    refs = refs_of(mod["text"])
    if not refs:
        skipped.add(mod["text"].split("\n")[0][:90])
        continue
    # Значения берём из текста: там уже игровые единицы, а не внутренние.
    clean = re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", mod["text"])
    values = []
    for line in clean.split("\n"):
        nums = [[abs(float(x)) for x in re.findall(r"\d+(?:\.\d+)?", n)] for n in re.findall(NUM, line)]
        if not nums:
            nums = [[1.0]]
        values.append([round(sum(n[0] for n in nums) / len(nums), 2), round(sum(n[-1] for n in nums) / len(nums), 2)])
    key = " + ".join(refs)
    for slot in slots:
        family = tiers.setdefault(slot, {}).setdefault(key, {"type": mod["generation_type"], "tiers": [], "groups": []})
        family["tiers"].append([mod["required_level"], values])
        family.setdefault("both", {}).setdefault(mod["generation_type"], []).append([mod["required_level"], values])
        # Два свойства из одной группы на одной вещи не уживаются.
        family["groups"] = sorted({*family["groups"], *mod["groups"]})

for table in tiers.values():
    for group in table.values():
        group["tiers"].sort(key=lambda t: (t[0], t[1]))
        # Редкость бывает и префиксом, и суффиксом: тогда на вещи их может быть две.
        both = group.pop("both")
        if len(both) > 1:
            group["both"] = {k: sorted(v, key=lambda t: (t[0], t[1])) for k, v in both.items()}

for name, data in {"tiers": {"version": version, "slots": tiers}, "lines": lines, "bases": bases, "names": names, "passives": passives}.items():
    (out / f"{name}.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
print({k: len(v) for k, v in tiers.items()})
print("без текста:", len(skipped))
for s in sorted(skipped):
    print("  ", s)
