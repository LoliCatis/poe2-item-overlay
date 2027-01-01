"use strict";
// Собирает src/icons.js из набора Game Icons: npm i --no-save @iconify-json/game-icons && node scripts/build-icons.js [путь к icons.json]
const fs = require("fs");
const path = require("path");
const { icons } = JSON.parse(fs.readFileSync(process.argv[2] || require.resolve("@iconify-json/game-icons/icons.json"), "utf8"));
const NAMES = {
  bow: "pocket-bow", quiver: "quiver", helmet: "visored-helm", body_armour: "leather-armor", gloves: "gauntlet", boots: "leather-boot",
  ring: "power-ring", amulet: "gem-pendant", belt: "belt", jewel: "cut-diamond",
  life: "hearts", mana: "water-drop", spirit: "spark-spirit", fire: "flame", cold: "snowflake-2", lightning: "focused-lightning", chaos: "death-skull",
  all: "triquetra", evasion: "dodging", armour: "shield", es: "energy-shield", speed: "quick-slash", physical: "crossed-swords", arrow: "heavy-arrow",
  accuracy: "bullseye", move: "run", rarity: "gems", str: "biceps", dex: "feather", int: "brain", stun: "shield-impact", flask: "potion-ball",
  other: "rune-stone", lock: "padlock",
};
const out = Object.fromEntries(Object.entries(NAMES).map(([key, name]) => {
  if (!icons[name]) throw new Error(`Нет значка ${name}`);
  return [key, [...icons[name].body.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join("")];
}));
fs.writeFileSync(path.join(__dirname, "../src/icons.js"), `"use strict";\n// Значки Game Icons, CC BY 3.0, см. THIRD_PARTY.md. Файл собран scripts/build-icons.js\nwindow.ICONS = ${JSON.stringify(out, null, 1)};\n`);
