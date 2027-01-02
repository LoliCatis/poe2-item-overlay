"use strict";
// Собирает src/icons.js из набора Game Icons: npm i --no-save @iconify-json/game-icons && node scripts/build-icons.js [путь к icons.json]
const fs = require("fs");
const path = require("path");
const { icons } = JSON.parse(fs.readFileSync(process.argv[2] || require.resolve("@iconify-json/game-icons/icons.json"), "utf8"));
const NAMES = {
  sword1: "broadsword", sword2: "two-handed-sword", axe1: "sharp-axe", axe2: "battle-axe", mace1: "flanged-mace", mace2: "warhammer", spear: "stone-spear", flail: "flail", dagger: "plain-dagger", claw: "claws", quarterstaff: "bo",
  crossbow: "crossbow", talisman: "tribal-mask", wand: "crystal-wand", sceptre: "winged-scepter", staff: "wizard-staff", focus: "crystal-ball", shield: "checked-shield", weapon: "crossed-swords",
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
// Часы нарисованы для программы.
out.clock = "M256 16a240 240 0 1 0 0 480a240 240 0 1 0 0-480zm0 52a188 188 0 1 1 0 376a188 188 0 1 1 0-376zm-26 62v140l112 66l26-44l-86-51V130z";
fs.writeFileSync(path.join(__dirname, "../src/icons.js"), `"use strict";\n// Значки Game Icons, CC BY 3.0, см. THIRD_PARTY.md. Файл собран scripts/build-icons.js\nwindow.ICONS = ${JSON.stringify(out, null, 1)};\n`);
