#!/usr/bin/env python3
"""Русские тексты дерева талантов: src/data/passives.json (имена крупных), smallpassives.json (имена мелких) и src/data/treelines.json (свойства).
Источник: https://github.com/repoe-fork/poe2, папки data и data/Russian:
  passive_skill_trees/Default.json, stat_translations/stat_descriptions.json, stat_translations/passive_skill_stat_descriptions.json
Какие строки нужны, берём из дерева Path of Building: src/TreeData/1_0/tree.json.
Запуск: build-tree.py <data> <tree.json>"""
import json, re, sys
from collections import Counter
from pathlib import Path

data, tree = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
out = Path(__file__).parent.parent / "src" / "data"
load = lambda p: json.loads((data / p).read_text())
# «[Strength|силе]» и «[Strength]»: игра рисует вторую часть.
plain = lambda s: re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", s)

names = load("Russian/passive_skill_trees/Default.json")["passives"]
nodes = {i: n for i, n in tree["nodes"].items() if n.get("stats")}
passives = {i: names[i]["name"] for i, n in nodes.items() if (n.get("isNotable") or n.get("isKeystone")) and i in names and re.search("[а-я]", names[i]["name"])}

# Мелкие узлы: тысячи штук с одинаковыми именами, поэтому переводим само имя, самым частым вариантом.
small = {}
for i, n in nodes.items():
    if i not in passives and i in names and not n.get("ascendancyName") and re.search("[а-я]", names[i]["name"]):
        small.setdefault(n["name"], Counter())[names[i]["name"]] += 1
small = {en: ru.most_common(1)[0][0] for en, ru in small.items()}

def variants(name):
    en, ru = load(f"stat_translations/{name}.json"), load(f"Russian/stat_translations/{name}.json")
    russian = {tuple(x["ids"]): x["Russian"] for x in ru}
    for x in en:
        for i, v in enumerate(x["English"] or []):
            other = russian.get(tuple(x["ids"])) or []
            # У русского бывает больше вариантов (число и падеж), тогда подходит условие, а не номер.
            same = [o for o in other if o["condition"] == v["condition"]] or (other[i:i + 1] if len(other) == len(x["English"]) else [])
            if same: yield v, same[0]

table = {}
for name in ("passive_skill_stat_descriptions", "stat_descriptions"):
    for en, ru in variants(name):
        order = []
        def mark(m):
            order.append(m.group(1)); return "#"
        key = re.sub(r"\s+", " ", re.sub(r"[+]?\{(\d)(?::[^}]*)?\}", mark, plain(en["string"]))).strip().lower()
        text = re.sub(r"\{(\d)(?::[^}]*)?\}", lambda m: "{%d}" % order.index(m.group(1)) if m.group(1) in order else m.group(0), plain(ru["string"]))
        table.setdefault(key, re.sub(r"\s*\n\s*", " ", text).strip())

NUMBER = re.compile(r"[+-]?\d+(?:\.\d+)?")
def template(line):
    found = list(NUMBER.finditer(line))
    for mask in range(1 << min(len(found), 5)):
        s, at = "", 0
        for i, m in enumerate(found):
            s += line[at:m.start()] + (m.group(0) if mask >> i & 1 else "#"); at = m.end()
        s = re.sub(r"\s+", " ", s + line[at:]).strip().lower()
        if s in table: return s
lines, lost = {}, set()
for n in nodes.values():
    if n.get("ascendancyName"): continue
    # Длинное свойство PoB хранит несколькими строками подряд.
    parts, i = [l for s in n["stats"] for l in plain(s).split("\n")], 0
    while i < len(parts):
        for size in (4, 3, 2, 1):
            k = len(parts) - i >= size and template(" ".join(parts[i:i + size]))
            if k: break
        if k: lines[k] = table[k]
        else: lost.add(parts[i]); size = 1
        i += size
write = lambda f, d: (out / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True))
write("passives.json", passives)
write("smallpassives.json", small)
write("treelines.json", lines)
print(len(passives), "имён,", len(lines), "строк, без перевода:", len(lost), *sorted(lost)[:20], sep="\n")
