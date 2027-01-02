"""Урон и скорость всех основ оружия: src/data/weapons.json.

Запуск: python3 scripts/build-weapons.py <папка src от Path of Building>
"""
import json, pathlib, re, sys

out = pathlib.Path(__file__).resolve().parent.parent / "src" / "data" / "weapons.json"
found = {}
for f in sorted((pathlib.Path(sys.argv[1]) / "Data" / "Bases").glob("*.lua")):
    for body in re.split(r"\nitemBases\[", f.read_text(encoding="utf-8"))[1:]:
        w = re.search(r"\n\tweapon = \{([^}]*)\}", body)
        name = re.search(r'\n\tname = "([^"]+)"', body) or re.match(r'"([^"]+)"', body)
        if not w or not name:
            continue
        v = {k: float(x) for k, x in re.findall(r"(\w+) = (-?[\d.]+)", w[1])}
        if not v.get("AttackRateBase"):
            continue
        pair = lambda kind: [v[f"{kind}Min"], v[f"{kind}Max"]] if v.get(f"{kind}Max") else None
        found[name[1]] = {"phys": pair("Physical") or [0, 0], "ele": [p for p in map(pair, ("Fire", "Cold", "Lightning")) if p], "aps": v["AttackRateBase"],
                          **({"chaos": pair("Chaos")} if pair("Chaos") else {})}
out.write_text(json.dumps(found, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
print("основ оружия:", len(found))
