"""Номера свойств для поиска на сайте торговли: src/data/trade.json.

Запуск: python3 scripts/build-trade.py <папка Exiled-Exchange-2>/renderer/public/data/en/stats.ndjson
Берём только свойства, которые бывают на вещах, из src/data/tiers.json. Одно и то же свойство на оружии и доспехе
местное, а на украшении общее, и номера у них разные: тогда пишем пару [местное, общее, где местное].
"""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent.parent / "src" / "data"
# Сайт сам складывает одинаковые свойства из всех строк вещи, вместе с основой и слитыми свойствами.
TOTAL = {
    "# to maximum Life": "total_life", "# to maximum Mana": "total_mana",
    "# to Strength": "total_strength", "# to Dexterity": "total_dexterity", "# to Intelligence": "total_intelligence",
    "#% to Fire Resistance": "total_fire_resistance", "#% to Cold Resistance": "total_cold_resistance",
    "#% to Lightning Resistance": "total_lightning_resistance", "#% to Chaos Resistance": "total_chaos_resistance",
    "#% increased Movement Speed": "increased_movement_speed",
}
WHERE = {"WEAPON": ["sword1", "sword2", "axe1", "axe2", "mace1", "mace2", "spear", "flail", "dagger", "claw", "quarterstaff", "talisman", "crossbow", "bow", "wand", "sceptre", "staff"],
         "ARMOUR": ["body_armour", "helmet", "gloves", "boots", "shield", "focus"]}

def main(path):
    slots = json.loads((HERE / "tiers.json").read_text(encoding="utf-8"))["slots"]
    need = {r for s, g in slots.items() if not s.startswith("jewel") for k in g for r in k.split(" + ")}
    known, pseudo = {}, set()
    for line in open(path, encoding="utf-8"):
        x = json.loads(line)
        for s in x.get("stats", [x]):
            ids = (s.get("trade") or {}).get("ids") or {}
            pseudo.update(ids.get("pseudo", []))
            if "ref" in s:
                known.setdefault(s["ref"], []).extend((i, x.get("resolve")) for i in ids.get("explicit", []))
    out, lost = {}, []
    for ref in sorted(need):
        got = known.get(ref, [])
        if ref in TOTAL:
            out[ref] = "pseudo.pseudo_" + TOTAL[ref]
        elif ref == "# to Spirit":
            out[ref] = ["explicit.stat_2704225257", "explicit.stat_3981240776", ["sceptre"]]  # у скипетра свой номер
        elif len(got) == 1:
            out[ref] = got[0][0]
        elif len(got) == 2 and got[0][1]["test"][0] in WHERE:
            out[ref] = [got[0][0], got[1][0], WHERE[got[0][1]["test"][0]]]
        else:
            lost.append(ref)
    bad = [i for i in out.values() if isinstance(i, str) and i.startswith("pseudo") and i not in pseudo]
    print("свойств", len(out), "не нашлось", lost, "нет в списке сайта", bad)
    (HERE / "trade.json").write_text(json.dumps({"stats": out}, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")

main(sys.argv[1])
