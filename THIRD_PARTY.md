# Чужие данные

- Значки в `src/icons.js`: [Game Icons](https://game-icons.net), авторы Lorc, Delapouite и [другие](https://github.com/game-icons/icons/blob/master/license.txt), лицензия [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Рисунки не изменены.
- Шрифты Philosopher и Fira Sans: SIL Open Font License 1.1, тексты лицензий лежат в `src/fonts`.
- `src/data/tiers.json`, `src/data/passives.json`, `src/data/flasks.json`, `src/data/gems.json`, `src/data/uniques.json`, `src/data/supports.json`, `src/data/loot.json`, `src/data/market.json` и `src/data/treelines.json` собраны из [repoe-fork/poe2](https://github.com/repoe-fork/poe2), версия игры 1.0.1.2.3. Исходные данные принадлежат Grinding Gear Games.
- `src/engine.lua` сделан по HeadlessWrapper.lua, а `src/data/bows.json` по основам луков из [Path of Building Community (PoE2)](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), лицензия MIT. Исходные данные принадлежат Grinding Gear Games.
- `src/data/lines.json`, `src/data/bases.json`, `src/data/names.json` и номера свойств в `src/data/trade.json` собраны из [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) по лицензии MIT:

```
MIT License

Copyright (c) 2020 Alexander Drozdov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Цены уникальных вещей в ветке `market-data` взяты с [poe.ninja](https://poe.ninja), цены обмена программа берёт из официальной выгрузки Grinding Gear Games.

- Вид ссылки на поиск торговли в `src/trade.js` повторяет [PoB Verdict](https://github.com/Swih/pob-verdict) (лицензия MIT, Copyright (c) 2026 Swih).
- Идея читать список наград с экрана и ставить рядом цены взята у [PoE Ancients Price Helper](https://github.com/pedro-quiterio/PoeAncientsPriceHelper). Лицензии у него нет, поэтому код, данные и картинки оттуда не копировались: `src/lists.js`, `src/lens.js` и `src/ocr-worker.js` написаны заново. Названия островов из данных игры, русские слухи и что на островах: [poe2mori.ru](https://poe2mori.ru/mechanics/expedition/).
