-- Запускает Path of Building (PoE2) без окна и считает замену вещи.
-- Работает с установленной у игрока копией PoB и ничего в её папке не меняет.
-- Основа: HeadlessWrapper.lua из Path of Building Community, лицензия MIT, см. THIRD_PARTY.md.
local root = ...
arg = arg or {}

-- PoB в этом процессе только читает: ни настроек, ни обновлений, ни временных файлов.
local realOpen = io.open
function io.open(name, mode)
	if (mode and mode:find("[wa+]")) or name == "first.run" then return nil, "только чтение" end
	return realOpen(name, mode)
end
os.remove = function() return nil, "только чтение" end
os.rename = os.remove
os.execute = function() return nil end
os.exit = function() error("PoB попросил выйти") end
print = function() end

package.path = root .. "/lua/?.lua;" .. root .. "/../runtime/lua/?.lua;" .. root .. "/?.lua;" .. root .. "/?/init.lua;"
	.. root .. "/lua/?/init.lua;" .. root .. "/../runtime/lua/?/init.lua"
package.cpath = root .. "/?.dll;" .. root .. "/../runtime/?.dll"
package.preload["lcurl.safe"] = function() return {} end
if not pcall(require, "lua-utf8") then
	package.loaded["lua-utf8"] = nil
	package.preload["lua-utf8"] = function() return setmetatable({}, { __index = string }) end
end

-- Функции окна и рисования, которые PoB ждёт от своей оболочки. Здесь рисовать нечего.
local callbacks, mainObject = {}, nil
local function none() end
for name in ([[SetClearColor SetDrawLayer GetDrawLayer SetViewport SetBlendMode SetDrawColor GetDrawColor SetDPIScaleOverridePercent
	DrawImage DrawImageQuad DrawString RenderInit NewFileSearch GetCloudProvider SetWindowTitle SetCursorPos ShowCursor IsKeyDown Copy Paste
	MakeDir RemoveDir SetWorkDir LaunchSubScript AbortSubScript IsSubScriptRunning ConPrintf ConPrintTable ConExecute ConClear SpawnProcess OpenURL
	SetProfiling TakeScreenshot Restart Exit SetForeground NewArtHandle]]):gmatch("%S+") do _G[name] = none end
function SetCallback(name, func) callbacks[name] = func end
function GetCallback(name) return callbacks[name] end
function SetMainObject(object) mainObject = object end
local image = {}
image.__index = image
function image:Load() self.valid = true end
function image:Unload() self.valid = false end
function image:IsValid() return self.valid end
function image:IsLoading() return false end
function image:ImageSize() return 1, 1 end
image.SetLoadingPriority, image.LoadArtRectangle, image.LoadArtArcBand = none, none, none
function NewImageHandle() return setmetatable({}, image) end
Texture = { new = none }
function GetScreenSize() return 1920, 1080 end
function GetVirtualScreenSize() return 1920, 1080 end
function GetScreenScale() return 1 end
function GetDPIScaleOverridePercent() return 1 end
function DrawStringWidth() return 1 end
function DrawStringCursorIndex() return 0 end
function StripEscapes(text) return (text:gsub("%^%d", ""):gsub("%^x%x%x%x%x%x%x", "")) end
function GetAsyncCount() return 0 end
function GetCursorPos() return 0, 0 end
function GetTime() return 0 end
function GetScriptPath() return "" end
function GetRuntimePath() return "" end
function GetUserPath() return "" end
function GetWorkDir() return "" end
function Deflate() return "" end
function Inflate() return "" end
-- Таблицы вневременных самоцветов сжаты, распаковываем их zlib от самого PoB.
do
	local ok, ffi = pcall(require, "ffi")
	if ok then
		pcall(ffi.cdef, "int uncompress(uint8_t *dest, unsigned long *destLen, const uint8_t *source, unsigned long sourceLen);")
		for _, name in ipairs({ root .. "/zlib1.dll", root .. "/../runtime/zlib1.dll", "libz.so.1" }) do
			local loaded, zlib = pcall(ffi.load, name)
			if loaded then
				function Inflate(data)
					local size, capacity = ffi.new("unsigned long[1]"), #data * 4
					while true do
						local out = ffi.new("uint8_t[?]", capacity)
						size[0] = capacity
						local code = zlib.uncompress(out, size, data, #data)
						if code == 0 then return ffi.string(out, size[0]) end
						if code ~= -5 then return nil, "zlib " .. code end
						capacity = capacity * 2
					end
				end
				break
			end
		end
	end
end
local function load(name)
	if not name:match("%.lua") then name = name .. ".lua" end
	return assert(loadfile(name))
end
-- Path of Building 0.28.1 считает пробивание и лишний снаряд, но не узнаёт строки «+100% Surpassing chance to Pierce a target»
-- и «Bow Attacks have +50% Surpassing chance to fire an additional Projectile». Ту же строку без «Bow Attacks have» он понимает.
-- Если он их уже понял, не вмешиваемся. Файлы PoB не меняем, только память.
local function teachLines()
	local parseMod = modLib.parseMod
	function modLib.parseMod(line, ...)
		local mods, extra = parseMod(line, ...)
		local chance = type(line) == "string" and line:lower():match("^%+?(%d+)%% surpassing chance to pierce a target$")
		if chance and extra and extra:match("%S") then return { modLib.createMod("PierceChance", "BASE", tonumber(chance)) } end
		local shot = type(line) == "string" and line:lower():match("^bow attacks have %+?(%d+)%% surpassing chance to fire an additional projectile$")
		if shot and extra and extra:match("%S") then return { modLib.createMod("SurpassingProjectileChance", "BASE", tonumber(shot), "", ModFlag.Bow) } end
		return mods, extra
	end
end
function LoadModule(name, ...)
	if name ~= "Modules/ModTools" then return load(name)(...) end
	load(name)(...)
	teachLines() -- сразу, иначе таланты дерева прочитаются без неё
end
function PCall(func, ...)
	local ret = { pcall(func, ...) }
	if ret[1] then return nil, unpack(ret, 2, table.maxn(ret)) end
	return ret[2]
end
function PLoadModule(name, ...) return PCall(load(name), ...) end

local function callback(name, ...)
	if callbacks[name] then return callbacks[name](...) end
	if mainObject and mainObject[name] then return mainObject[name](mainObject, ...) end
end
local function check()
	if mainObject.promptMsg then
		local message = tostring(mainObject.promptMsg)
		mainObject.promptMsg = nil
		error(message, 0)
	end
end

dofile("Launch.lua")
callback("OnInit")
check()
callback("OnFrame")
check()
local json = require("dkjson")
local main = mainObject.main
local build

-- Из нескольких вариантов строки берём тот, который PoB понял целиком.
local understood
function understood(line)
	-- У «в радиусе также дают» PoB сам не говорит, что внутри не понял: спрашиваем про само свойство.
	local inner = line:match("^%w+ Passive Skills in Radius also grant (.+)$")
	if inner and not understood(inner) then return false end
	local mods, extra = modLib.parseMod(line)
	return mods and not (extra and extra:match("%S"))
end
-- Свойство для того, чего у персонажа нет: без приспешников их сопротивление ничего не даёт.
-- absent: слова, которых нет ни в умениях персонажа, ни в его дереве, ни на надетом. Проверяем только непонятые строки.
local WORDS = { "minion", "sand disk", "fissure", "impale", "banner", "shade", "parry", "fragment", "hazard", "offering", "ambush", "glory" }
local absent = {}
local function foreign(line)
	local low = line:lower()
	-- Шипы ранят врага, когда бьют тебя: на урон умения и живучесть не влияют.
	if low:find("thorns damage", 1, true) and not low:find("deal your", 1, true) and not low:find("hit with", 1, true) then return true end
	-- Вещь сама накладывает или создаёт эффект, умение для него не нужно. Запрет наносить урон тоже не пустяк.
	if low:find("create", 1, true) or low:find("no damage", 1, true) or (low:find("impale", 1, true) and low:find("hits", 1, true)) then return false end
	for _, word in ipairs(absent) do if low:find(word, 1, true) then return true end end
	return false
end
-- Вещь, которая сама даёт умение или переносит бонусы приспешников на тебя, проверять так нельзя.
local function plainItem(source)
	for _, options in ipairs(source.mods) do
		local low = options[1]:lower()
		if low:find("grants skill", 1, true) or (low:find("trigger", 1, true) and not low:find("triggered spells deal", 1, true)) or low:find("also affect you", 1, true) then return false end
	end
	return true
end
local function makeItem(source)
	local lines, unknown, idle, plain = { unpack(source.head) }, {}, {}, plainItem(source)
	for _, options in ipairs(source.mods) do
		local found
		for _, line in ipairs(options) do
			if understood(line) then found = line break end
		end
		if found then lines[#lines + 1] = found elseif plain and foreign(options[1]) then idle[#idle + 1] = options[1] else unknown[#unknown + 1] = options[1] end
	end
	local item = new("Item"):Item(table.concat(lines, "\n"))
	if not item.base then error("PoB не знает основу этой вещи", 0) end
	if source.implicit and item.base.implicit then
		-- Свойства основы со средними значениями, как у обычной находки.
		for line in item.base.implicit:gmatch("[^\n]+") do
			lines[#lines + 1] = line:gsub("%((%-?[%d%.]+)%-(%-?[%d%.]+)%)", function(a, b) return tostring(math.floor((a + b) / 2)) end)
		end
		item = new("Item"):Item(table.concat(lines, "\n"))
	end
	-- PoB поднимает качество до предела, а сравнивать надо вещь такой, какая она сейчас.
	if item.base.quality and source.quality then item.quality = source.quality end
	item:BuildModList()
	return item, unknown, idle
end
-- Что получилось у самой вещи: сверяем с числами, которые написала игра.
local function own(item)
	local w, a = item.weaponData and item.weaponData[1], item.armourData
	local out = {}
	if w then
		out.aps = w.AttackRate
		out.phys = ((w.PhysicalMin or 0) + (w.PhysicalMax or 0)) / 2
		out.chaos = ((w.ChaosMin or 0) + (w.ChaosMax or 0)) / 2
		out.ele = 0
		for _, kind in ipairs({ "Fire", "Cold", "Lightning" }) do out.ele = out.ele + ((w[kind .. "Min"] or 0) + (w[kind .. "Max"] or 0)) / 2 end
	end
	if a then out.evasion, out.armour, out.es = a.Evasion, a.Armour, a.EnergyShield end
	return out
end
local FIELDS = { "CombinedDPS", "TotalDPS", "FullDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "Spirit", "SpiritUnreserved", "Evasion", "EvadeChance",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist", "EffectiveMovementSpeedMod",
	"FireResistMax", "ColdResistMax", "LightningResistMax", "FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal",
	"Armour", "PhysicalDamageReduction", "DeflectChance", "LifeRegenRecovery", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"ManaUnreserved", "ManaPerSecondCost", "NetManaRegen", "ManaRegenRecovery", "ManaLeechGainRate", "Speed", "ProjectileCount", "CharmLimit", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	"EffectiveLootRarityMod", "ProjectileSpeedMod", "PierceCount", "ChainMax", "PreEffectiveCritChance", "CritMultiplier", "AccuracyHitChance" }
local function pick(output)
	local out = {}
	for _, key in ipairs(FIELDS) do
		local v = output[key]
		if type(v) == "number" and v == v and v < 1e300 and v > -1e300 then out[key] = v end
	end
	return out
end

-- Два врага: обычный и главный босс. У каждого свои настройки и готовый расчёт, при замене их не пересобираем.
local enemies
local function enter(e)
	local config = build.configTab
	local set = config.configSets and config.configSets[config.activeConfigSetId]
	if set then set.input, set.placeholder = e.input, e.placeholder end
	config.input, config.placeholder = e.input, e.placeholder
	config.modList, config.enemyModList, config.enemyLevel = e.modList, e.enemyModList, e.level
end
-- Метки, заряженные выстрелы и прочие умения, которые ещё надо успеть применить. Ауры и вестники работают всегда, их не трогаем.
local timed = {}
local function findTimed()
	timed = {}
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		local own, always = nil, false
		for _, gem in ipairs(group.gemList) do
			local e = gem.enabled and gem.gemData and gem.gemData.grantedEffect
			if e and not e.support then
				own = own or gem.nameSpec
				always = always or e.skillTypes[SkillType.Persistent] or e.skillTypes[SkillType.HasReservation]
			end
		end
		if group.enabled and own and not always and i ~= build.mainSocketGroup then timed[#timed + 1] = { group = group, name = own } end
	end
end
-- Обычный выстрел: главное умение без них.
local function plainly(f)
	for _, x in ipairs(timed) do x.group.enabled = false end
	local ok, r = pcall(f)
	for _, x in ipairs(timed) do x.group.enabled = true end
	if not ok then error(r, 0) end
	return r
end
-- Оружие примеряем в тот набор, который включён в билде. Наружу места всегда зовём «Weapon 1» и «Weapon 2».
local SETS = { [2] = " Swap", [3] = " Set 3" }
local function spot(slot)
	return slot:match("^Weapon %d$") and slot .. (SETS[build.itemsTab.activeItemSet.weaponSet] or "") or slot
end
-- PoB не следит, помещаются ли вещи в руки: с двуручным мечом он посчитал бы и щит. Лишнее из второй руки убираем сами.
-- native: пара из самого билда. Её разрешили таланты, её не трогаем.
local native
local SHIELDS = { ["Targe"] = true, ["Buckler"] = true, ["Crest Shield"] = true, ["Tower Shield"] = true }
local function kindAt(slot, over)
	local item = over and over.repSlotName == slot and over.repItem or build.itemsTab.items[build.itemsTab.slots[slot].selItemId]
	local kind = item and item.base and item.base.type
	return SHIELDS[kind or ""] and "Shield" or kind
end
-- «Кровь гиганта» разрешает любое двуручное железо, поэтому меч, топор и булава здесь одно и то же.
local BIG = { ["Two Hand Sword"] = "Big", ["Two Hand Axe"] = "Big", ["Two Hand Mace"] = "Big" }
local function pairOf(main, off) return (BIG[main] or main or "") .. "|" .. (BIG[main] and off ~= "Quiver" and "any" or off or "") end
-- Скипетра в списке оружия PoB нет, и при примерке он считался бы двуручным: пропадала вторая рука. Урона у скипетра нет, больше эта запись ни на что не влияет.
if not data.weaponTypeInfo["Sceptre"] then data.weaponTypeInfo["Sceptre"] = { oneHand = true, melee = false, flag = "Unarmed" } end
local function fitsHands(main, off)
	if not main or not off or pairOf(main, off) == native then return true end
	if off == "Quiver" or main == "Bow" then return off == "Quiver" and main == "Bow" end
	local info = data.weaponTypeInfo[main]
	if info and not info.oneHand then return false end
	return off ~= "Spear" and off ~= "Wand" and (off == "Shield" or off == "Focus" or off == "Sceptre" or not (main == "Wand" or main == "Sceptre"))
end
local function handling(over, f)
	local m, o = spot("Weapon 1"), spot("Weapon 2")
	if fitsHands(kindAt(m, over), kindAt(o, over)) then return f() end
	local slot = build.itemsTab.slots[o]
	local was = slot.selItemId
	slot.selItemId = 0
	local ok, r = pcall(f)
	slot.selItemId = was
	if not ok then error(r, 0) end
	return r
end
-- Урон приспешников PoB держит отдельно и на одного. Прибавляем его к урону персонажа, иначе у призывателя любая вещь «урона не меняет».
local function withMinions(o)
	local m = o.Minion
	if not m or o.MinionsIn then return o end
	local n = math.max(1, o.ActiveMinionLimit or 1)
	o.MinionsIn = n
	for _, key in ipairs({ "CombinedDPS", "TotalDPS" }) do o[key] = (o[key] or 0) + (m[key] or 0) * n end
	return o
end
local function against(kind, penalty)
	local config = build.configTab
	local set = config.configSets and config.configSets[config.activeConfigSetId] or config
	local e = { input = copyTable(set.input), placeholder = copyTable(set.placeholder) }
	e.input.enemyIsBoss = kind
	if penalty then e.input.resistancePenalty = penalty end
	set.input, set.placeholder, config.input, config.placeholder = e.input, e.placeholder, e.input, e.placeholder
	-- Уровень врага ставит первая сборка, остальное по нему считает вторая.
	config:BuildModList()
	config:BuildModList()
	e.modList, e.enemyModList, e.level = config.modList, config.enemyModList, config.enemyLevel
	build.buildFlag = true
	callback("OnFrame")
	callback("OnFrame")
	check()
	local calc
	calc, e.base = build.calcsTab:GetMiscCalculator()
	e.calc = function(over, ...)
		local rest = { ... }
		return handling(over, function() return withMinions(calc(over, unpack(rest, 1, 3))) end)
	end
	return e
end
-- Мана за секунду боя. Похищение маны зависит от врага, поэтому у босса число своё.
local function manaNet(o) return (o.ManaRegenRecovery or 0) + (o.ManaLeechGainRate or 0) - (o.ManaPerSecondCost or 0) end
-- Четыре расчёта каждой замены: обычный враг и босс, со всеми эффектами и обычным выстрелом.
local function measure(list)
	local out = {}
	local function each(e, full, put)
		enter(e)
		for i, over in ipairs(list) do put(i, e.calc(over, nil, nil, not full)) end
	end
	local boss, hit, hitBoss, drain = {}, {}, {}, {}
	each(enemies.boss, false, function(i, o) boss[i], drain[i] = o.CombinedDPS, manaNet(o) end)
	plainly(function()
		each(enemies.boss, false, function(i, o) hitBoss[i] = o.CombinedDPS end)
		each(enemies.usual, false, function(i, o) hit[i] = o.CombinedDPS end)
	end)
	each(enemies.usual, true, function(i, o)
		out[i] = pick(o)
		out[i].BossDPS, out[i].HitDPS, out[i].HitBossDPS, out[i].BossManaNet = boss[i], hit[i], hitBoss[i], drain[i]
	end)
	return out
end
local now -- то же для надетого
-- Из чего складывается урон: число из окна умения в игре, что добавляет каждый эффект и отдельные части умения.
local function makeup()
	local out = { effects = {}, parts = {} }
	enter(enemies.usual)
	local calc = function() return enemies.usual.calc({}, nil, nil, true) end
	plainly(function()
		local plain = calc().CombinedDPS or 0
		for _, x in ipairs(timed) do
			x.group.enabled = true
			local more = plain > 0 and (calc().CombinedDPS / plain - 1) * 100 or 0
			x.group.enabled = false
			if more >= 1 then out.effects[#out.effects + 1] = { name = x.name, more = more } end
		end
		-- Окно умения в игре не знает ни врага, ни расстояния до него.
		local tab = build.calcsTab
		local mode, number = tab.input.misc_buffMode, tab.input.skill_number
		tab.input.misc_buffMode, tab.input.skill_number = "BUFFED", build.mainSocketGroup
		local function sheet() return tab.calcs.buildOutput(build, "CALCS").player.output end
		local ok, err = pcall(function()
			out.sheet = sheet().TotalDPS
			for _, gem in ipairs(build.skillsTab.socketGroupList[build.mainSocketGroup].gemList) do
				local e = gem.enabled and gem.gemData and gem.gemData.grantedEffect
				if e and not e.support and #e.statSets > 1 then
					local was = gem.statSetCalcs
					for i, set in ipairs(e.statSets) do
						gem.statSetCalcs = { index = i, [e.id] = i }
						local o = sheet()
						out.parts[i] = { name = set.label, hit = o.AverageDamage, chain = o.ChainMax }
					end
					gem.statSetCalcs = was
					break
				end
			end
		end)
		tab.input.misc_buffMode, tab.input.skill_number = mode, number
		if not ok then error(err, 0) end
	end)
	return out
end
-- Активные умения билда. links: сколько поддержек с ним связано, по ним видно главное.
local function activeSkills()
	local list, seen = {}, {}
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		local links, names, far, basic = 0, {}, {}, {}
		for _, gem in ipairs(group.enabled and group.gemList or {}) do
			if gem.enabled and gem.gemData then
				if gem.gemData.grantedEffect and gem.gemData.grantedEffect.support then links = links + 1 else
					names[#names + 1] = gem.nameSpec
					local kinds = gem.gemData.grantedEffect and gem.gemData.grantedEffect.skillTypes or {}
					far[gem.nameSpec] = kinds[SkillType.Projectile] or kinds[SkillType.Spell] or nil
					basic[gem.nameSpec] = (group.source ~= nil or (gem.gemData.id or gem.gemId or ""):find("PlayerDefault", 1, true) ~= nil) or nil
				end
			end
		end
		for _, name in ipairs(names) do
			if not seen[name] then seen[name] = true list[#list + 1] = { name = name, group = i, links = links, far = far[name], basic = basic[name] } end
		end
	end
	return list
end

-- Сколько очков стоит дерево. Талант, взятый для обоих наборов оружия по отдельности, оплачен один раз, так же считает сам PoB.
local function pointsUsed()
	local used, _, _, _, a, b, c = build.spec:CountAllocNodes()
	return used - (a + b + c - math.max(a, b, c))
end
-- Дерево из файла: та же ли версия, что у PoB, и сколько узлов он в ней не нашёл. Такие узлы он пропускает молча.
local function treeState(xml)
	local nth, lost, n = build.treeTab and build.treeTab.activeSpec or 1, 0, 0
	for head in xml:gmatch("<Spec[^>]*>") do
		n = n + 1
		if n == nth then for id in (head:match('nodes="([^"]*)"') or ""):gmatch("%d+") do if not build.spec.nodes[tonumber(id)] then lost = lost + 1 end end end
	end
	return { version = build.spec.treeVersion, latest = latestTreeVersion, lost = lost }
end
-- Награды кампании, о которых игрок сказал «уже взял», а импорт о них ещё не знает. В дереве 1.0 это отдельные узлы.
local function giveRewards(list)
	local given = {}
	for _, r in ipairs(list) do
		local node = build.spec.nodes[r.id]
		if node and node.isQuestReward and not node.alloc then
			if node.isMultipleChoiceVariant then build.spec:SwitchVariantNode(r.id, r.pick) end
			build.spec:AllocNode(build.spec.nodes[r.id])
			given[#given + 1] = r.id
		end
	end
	return given
end

-- Таланты, которые игрок взял после импорта и отметил сам. Берём только соединённые с деревом: лишних узлов по дороге не додумываем.
local function giveTalents(list)
	local given, left, moved = {}, list, true
	while moved and #left > 0 do
		local rest = {}
		moved = false
		for _, t in ipairs(left) do
			local node = build.spec.nodes[t.id]
			if node and not node.alloc and node.pathDist == 1 and #(node.path or {}) == 1 and not node.isQuestReward and not node.ascendancyName then
				build.spec.attributeIndex = t.pick or 2
				build.spec:AllocNode(node)
				build.spec.attributeIndex = nil
				given[#given + 1] = t.id
				moved = true
			elseif node and not node.alloc then
				rest[#rest + 1] = t
			end
		end
		left = rest
	end
	return given
end

-- Всё, что написано об умениях персонажа, его дереве и надетом. Чего здесь нет совсем, того у него нет.
local function findAbsent()
	local text = {}
	local function add(x) if type(x) == "string" then text[#text + 1] = x:lower():gsub("_", " ") end end
	local kinds = {}
	for name, id in pairs(SkillType) do kinds[id] = name end
	for _, group in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(group.gemList or {}) do
			local e = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
			add(gem.nameSpec)
			if e then
				add(e.name) add(e.description)
				for id in pairs(e.skillTypes or {}) do add(kinds[id]) end
				for _, set in ipairs(e.statSets or {}) do
					add(set.label)
					for _, s in ipairs(set.constantStats or {}) do add(s[1]) end
					for _, s in ipairs(set.stats or {}) do add(s) end
				end
			end
		end
	end
	for _, node in pairs(build.spec.nodes) do if node.alloc then for _, line in ipairs(node.sd or {}) do add(line) end end end
	for _, slot in pairs(build.itemsTab.slots) do
		local item = build.itemsTab.items[slot.selItemId]
		for _, list in ipairs(item and { "implicitModLines", "explicitModLines", "runeModLines", "enchantModLines" } or {}) do
			-- Само непонятое свойство надетой вещи нужным его не делает, а вот умение от неё делает.
			for _, m in ipairs(item[list] or {}) do if m.line:lower():find("grants skill", 1, true) or m.line:lower():find("also affect you", 1, true) or m.line:lower():find("trigger", 1, true) then add(m.line) end end
		end
	end
	local all, out = table.concat(text, "\n"), {}
	for _, word in ipairs(WORDS) do if not all:find(word, 1, true) then out[#out + 1] = word end end
	return out
end

local commands = {}
-- Какие строки понимает сам PoB. Нужно для сверки словаря, персонаж для этого не загружается.
function commands.parse(q)
	local out = {}
	for i, options in ipairs(q.list) do
		out[i] = false
		for _, line in ipairs(options) do if understood(line) then out[i] = true break end end
	end
	return { list = out }
end
-- Разобранные вещи для комплектов: одна и та же встречается в сотнях, держим её до следующей загрузки персонажа.
local kept = {}
-- Вещи со вставленными рунами.
local inserted = {}
-- Главное умение, когда его никто не назвал: больше всего поддержек, а при равенстве больше урона. Без урона не берём.
local function strongest(skills)
	local was, best, most = build.mainSocketGroup, nil, 0
	local list = {}
	for i, s in ipairs(skills) do list[i] = s end
	-- Удар, который даёт само оружие, главным бывает, только если других умений нет.
	table.sort(list, function(a, b) if a.basic ~= b.basic then return b.basic == true end if a.links ~= b.links then return a.links > b.links end return a.group < b.group end)
	for _, s in ipairs(list) do
		if best and (s.links < best.links or s.basic and not best.basic) then break end
		build.mainSocketGroup = s.group
		findTimed()
		enter(enemies.usual)
		local ok, o = pcall(enemies.usual.calc, {}, nil, nil, true)
		local damage = ok and o.CombinedDPS or 0
		if damage > most then best, most = s, damage end
	end
	build.mainSocketGroup = was
	return best
end
function commands.load(q)
	if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
	main:SetMode("BUILD", false, "overlay", q.xml)
	callback("OnFrame")
	check()
	build = main.modes["BUILD"]
	local config = build.configTab
	local input = config.configSets and config.configSets[config.activeConfigSetId].input or config.input
	input.resistancePenalty = q.penalty
	local near = input.enemyDistance -- игрок поставил расстояние в самом PoB
	config:BuildModList()
	-- Основное умение ищем по имени: после импорта PoB часто выбирает первое попавшееся.
	-- Сначала выбранное игроком, потом из гайда, потом то, где больше всего поддержек.
	local skills, pick_ = activeSkills()
	for _, name in ipairs(q.skills or {}) do
		for _, s in ipairs(skills) do if not pick_ and s.name == name then pick_ = s end end
	end
	local guessed = not pick_
	for _, s in ipairs(pick_ and {} or skills) do if not pick_ or (pick_.basic and not s.basic) or (s.links > pick_.links and not s.basic) then pick_ = s end end
	local names = {}
	for i, s in ipairs(skills) do names[i] = s.name end
	local skill = pick_ and pick_.name
	-- Обычно PoB ставит врага в двух метрах: для удара вблизи верно, а стреляют и колдуют издалека.
	local function aim(s)
		if not s then return end
		build.mainSocketGroup = s.group
		input.enemyDistance = near or (s.far and 40 or nil)
	end
	aim(pick_)
	local unknown = {}
	absent = {}
	local first, second = kindAt(spot("Weapon 1")), kindAt(spot("Weapon 2"))
	native = first and second and pairOf(first, second) or ""
	for slot, source in pairs(q.worn or {}) do
		local item, missed = makeItem(source)
		build.itemsTab:AddItem(item, true)
		build.itemsTab.slots[spot(slot)]:SetSelItemId(item.id)
		unknown[spot(slot)] = missed
	end
	-- Вещи из самого импорта: чего PoB не понял на каждом месте. Без этого снятая вещь кажется слабее, чем есть.
	for name, slot in pairs(build.itemsTab.slots) do
		local item = build.itemsTab.items[slot.selItemId]
		if item and not unknown[name] then
			local missed = {}
			for _, list in ipairs({ "implicitModLines", "explicitModLines", "runeModLines", "enchantModLines" }) do
				for _, m in ipairs(item[list] or {}) do
					if item:CheckModLineVariant(m) and m.extra then missed[#missed + 1] = (itemLib.applyRange(m.line, m.range or 0.5, m.valueScalar or 1):gsub("{[^}]*}", "")) end
				end
			end
			unknown[name] = missed
		end
	end
	absent = findAbsent()
	for name, list in pairs(unknown) do
		local left = {}
		for _, line in ipairs(list) do if not foreign(line) then left[#left + 1] = line end end
		unknown[name] = left
	end
	for _, name in ipairs({ "Weapon 1", "Weapon 2" }) do unknown[name] = unknown[spot(name)] end
	kept, inserted = {}, {}
	local given = giveRewards(q.rewards or {})
	local marked = giveTalents(q.talents or {})
	local boss = against("Pinnacle")
	enemies = { usual = against("None"), boss = boss }
	-- Метка без урона главной быть не может, даже если камней у неё столько же или больше.
	if guessed then
		local real = strongest(skills)
		if real and real ~= pick_ then
			pick_, skill = real, real.name
			aim(real)
			boss = against("Pinnacle")
			enemies = { usual = against("None"), boss = boss }
		end
	end
	findTimed()
	now = measure({ {} })[1]
	local ok, detail = pcall(makeup)
	-- Повторять можно не любое умение: «Стрелу молнии» да, обычный выстрел нет.
	local env = build.calcsTab.mainEnv
	local main = env and env.player and env.player.mainSkill
	local repeats = nil
	if main and main.skillTypes then repeats = main.skillTypes[SkillType.Barrageable] and true or false end
	-- Скорость снарядов прибавляет урон только через колчан, поддержку или талант. Тогда она уже внутри него.
	local mods = main and main.skillModList
	if mods and (mods:Flag(main.skillCfg, "ProjectileSpeedAppliesToBowDamage") or mods:Flag(main.skillCfg, "ProjectileSpeedAppliesToProjectileDamage")) then now.FlightDamage = 1 end
	return { base = now, detail = ok and detail or nil, repeats = repeats, skill = skill, skills = names, unknown = unknown, used = pointsUsed(), given = given, marked = marked, absent = absent, plant = treeState(q.xml) }
end
-- Гнёзда самоцветов: открытые и те, до которых недалеко. У гнезда нет имени, поэтому называем ближайшие крупные таланты.
local REACH = 7
local function pathOf(slot)
	local node = build.spec.nodes[tonumber(slot:match("^Jewel (%d+)$"))]
	if not node or node.alloc then return end
	local set = { [node] = true }
	for _, n in pairs(node.path or {}) do set[n] = true end
	return set
end
local function nearest(node)
	local best, far = nil, nil
	for _, n in pairs(build.spec.nodes) do
		if n.type == "Notable" and not n.ascendancyName and n.x and node.x then
			local d = (n.x - node.x) ^ 2 + (n.y - node.y) ^ 2
			if not far or d < far or (d == far and n.id < best.id) then best, far = n, d end
		end
	end
	return best and { id = best.id, name = best.dn }
end
local function socketsFor(item)
	local out, slots = {}, {}
	for id, slot in pairs(build.itemsTab.sockets) do
		local node = build.spec.nodes[id]
		if node and (node.alloc or (node.path and node.pathDist and node.pathDist <= REACH and not node.ascendancyName and not node.sinister))
			and build.itemsTab:IsItemValidForSlot(item, slot.slotName) then
			local old = build.itemsTab.items[slot.selItemId]
			slots[#slots + 1] = slot.slotName
			out[slot.slotName] = { points = node.alloc and 0 or node.pathDist, near = nearest(node), has = node.alloc and old and old.name or nil }
		end
	end
	return slots, out
end
function commands.swap(q)
	local item, unknown, idle = makeItem(q.item)
	local out, sockets = {}, nil
	if not q.slots then q.slots, sockets = socketsFor(item) end
	local list = {}
	for i, slot in ipairs(q.slots) do list[i] = { repSlotName = spot(slot), repItem = item, addNodes = pathOf(slot) } end
	for i, o in ipairs(measure(list)) do out[q.slots[i]] = o end
	return { base = now, slots = out, sockets = sockets, own = own(item), unknown = unknown, idle = idle }
end

-- Дерево. Крупные таланты рядом с взятыми и сами взятые. Считаем их потом порциями, чтобы не задерживать вещи.
local function about(node)
	return { id = node.id, name = node.dn, text = node.sd, odd = (node.unknown or node.extra) and true or nil }
end
function commands.tree()
	local take, taken = {}, {}
	for _, node in pairs(build.spec.nodes) do
		if node.type == "Notable" and not node.ascendancyName then
			if node.alloc then
				local t, points, others = about(node), 0, {}
				for _, d in ipairs(node.depends or {}) do
					if d.alloc then
						points = points + 1
						if d ~= node and d.type ~= "Normal" then others[#others + 1] = { id = d.id, name = d.dn } end
						if d.unknown or d.extra then t.odd = true end
					end
				end
				t.points, t.others = points, others
				taken[#taken + 1] = t
			elseif node.path and node.pathDist and node.pathDist <= REACH then
				local t = about(node)
				t.points, t.via = node.pathDist, {}
				-- Крупные таланты по дороге: их польза уже сидит в пользе этого.
				for _, n in pairs(node.path) do if n ~= node and n.type == "Notable" then t.via[#t.via + 1] = n.id end end
				take[#take + 1] = t
			end
		end
	end
	return { take = take, taken = taken, used = pointsUsed(), base = now }
end
function commands.talents(q)
	local sets = {}
	for i, id in ipairs(q.ids) do
		local node, set = build.spec.nodes[id], {}
		for _, n in pairs(node.alloc and node.depends or node.path) do set[n] = true end
		set[node] = true
		sets[i] = node.alloc and { removeNodes = set } or { addNodes = set }
	end
	return { list = measure(sets) }
end

-- Кусок дерева вокруг взятого: по нему ищем путь и его же рисуем. Ключевые таланты меняют правила, поэтому через них не ходим.
local AROUND = 8
function commands.region()
	local inside, out = {}, {}
	local function common(node) return not node.ascendancyName and not node.isQuestReward and node.x and node.type ~= "Mastery" and node.type ~= "ClassStart" end
	for id, node in pairs(build.spec.nodes) do
		if common(node) and (node.alloc or (node.path and node.pathDist and node.pathDist <= AROUND and not node.unlockConstraint and not node.isOnlyWeaponSet)) then inside[id] = node end
	end
	for id, node in pairs(inside) do
		local n = about(node)
		n.x, n.y, n.type, n.links = math.floor(node.x + 0.5), math.floor(node.y + 0.5), node.type, {}
		if node.group and node.o then n.ring, n.cx, n.cy = node.o, node.group.x, node.group.y end
		n.any = node.isAttribute and true or nil
		n.taken = node.alloc and true or nil
		-- От узла, взятого только для одного набора оружия, обычное очко дальше не ведёт.
		n.half = node.alloc and (node.allocMode or 0) ~= 0 or nil
		for _, o in ipairs(node.linked) do if inside[o.id] then n.links[#n.links + 1] = o.id end end
		if node.alloc then n.text = nil end
		out[#out + 1] = n
	end
	return { nodes = out, used = pointsUsed() }
end
-- Польза любого набора узлов поверх взятых.
function commands.plan(q)
	local sets = {}
	for i, ids in ipairs(q.sets) do
		local set = {}
		for _, id in ipairs(ids) do set[build.spec.nodes[id]] = true end
		sets[i] = { addNodes = set }
	end
	return { list = measure(sets) }
end

-- Примерка без полного расчёта. bossy: цель персонажа смотрит на урон по боссу, тогда считаем и его.
local function quick(over, bossy)
	enter(enemies.usual)
	local o = pick(enemies.usual.calc(over))
	if bossy then
		enter(enemies.boss)
		local b = enemies.boss.calc(over, nil, nil, true)
		o.BossDPS, o.BossManaNet = b.CombinedDPS, manaNet(b)
		enter(enemies.usual)
	end
	return o
end
-- Целые комплекты: вещи надеваем по-настоящему, последнюю примеряем, как при одной замене.
-- final: комплект покажем игроку, поэтому ему нужны ещё босс и обычный выстрел.
local function wearing(set, f)
	local slots, old, last = build.itemsTab.slots, {}, set[#set]
	for n = 1, #set - 1 do
		local slot = slots[spot(set[n].slot)]
		old[slot] = slot.selItemId
		slot.selItemId = kept[set[n].key].id
	end
	local ok, r = pcall(f, { repSlotName = spot(last.slot), repItem = kept[last.key] })
	for slot, id in pairs(old) do slot.selItemId = id end
	if not ok then enter(enemies.usual) error(r, 0) end
	return r
end
function commands.sets(q)
	for key, source in pairs(q.items) do
		if not kept[key] then
			kept[key] = makeItem(source)
			build.itemsTab:AddItem(kept[key], true)
		end
	end
	local out = {}
	enter(enemies.usual)
	for i, set in ipairs(q.sets) do
		out[i] = wearing(set, function(over)
			if not q.final then return quick(over, q.boss) end
			local o = measure({ over })[1]
			return { BossDPS = o.BossDPS, HitDPS = o.HitDPS, HitBossDPS = o.HitBossDPS, BossManaNet = o.BossManaNet }
		end)
	end
	return { list = out }
end

-- Копия вещи с рунами в пустых гнёздах. Саму вещь и её прежние руны не трогаем.
local function withRunes(key, item, names, strip)
	local id = key .. (strip and "|without|" or "|") .. table.concat(names, "|")
	if inserted[id] ~= nil then return inserted[id] end
	local broad, narrow = item:GetSocketedAugmentTypes()
	-- strip: прежние руны пропадают, на их месте новые. Саму надетую вещь возвращаем как была.
	local runes, mods = item.runes, item.runeModLines
	if strip then item.runes, item.runeModLines = {}, {} end
	local lines = { item:BuildRaw() }
	item.runes, item.runeModLines = runes, mods
	inserted[id] = false
	for _, name in ipairs(names) do
		local rune, found = data.itemMods.Runes[name], false
		local kinds = broad == narrow and { broad } or { broad, narrow }
		-- Ядра душ могут действовать и как в чужой вещи: «как если бы он также был и перчатками».
		for kind in pairs(item.socketedSoulCoreTypes or {}) do
			if rune and rune[kind] and rune[kind].type == "SoulCore" and kind ~= broad and kind ~= narrow then kinds[#kinds + 1] = kind end
		end
		for _, kind in ipairs(rune and kinds or {}) do
			local mod = rune[kind]
			if mod then
				if (mod.levelReq or 0) > build.characterLevel then return false end
				for _, line in ipairs(mod) do lines[#lines + 1] = line found = true end
			end
		end
		if not found then return false end
	end
	local copy = new("Item"):Item(table.concat(lines, "\n"))
	copy.quality = item.quality
	copy:BuildModList()
	build.itemsTab:AddItem(copy, true)
	inserted[id] = copy
	return copy
end
-- Наборы из замен и рун. later: штраф следующего этапа, тогда считаем и его.
function commands.runes(q)
	for key, source in pairs(q.items) do
		if not kept[key] then
			kept[key] = makeItem(source)
			build.itemsTab:AddItem(kept[key], true)
		end
	end
	if q.later and not enemies.later then
		enemies.later = against("None", q.later)
		enter(enemies.usual)
	end
	local slots, out = build.itemsTab.slots, {}
	for i, set in ipairs(q.sets) do
		local put, bad, times, strip = {}, false, {}, {}
		for _, place in ipairs(set.strip or {}) do strip[spot(place)] = true end
		for _, x in ipairs(set.items) do put[spot(x.slot)] = { key = "item" .. x.key, item = kept[x.key] } end
		for place, names in pairs(set.runes) do
			local slot = spot(place)
			local p = put[slot] or { key = "worn:" .. slot, item = build.itemsTab.items[slots[slot].selItemId] }
			local copy = p.item and withRunes(p.key, p.item, names, strip[slot])
			if copy then put[slot] = { key = p.key, item = copy } else bad = true end
			for _, name in ipairs(names) do times[name] = (times[name] or 0) + 1 end
		end
		-- Часть рун можно носить только в ограниченном числе. Уже вставленные тоже считаются.
		for name, n in pairs(times) do
			local limit
			for _, mod in pairs(data.itemMods.Runes[name] or {}) do if type(mod) == "table" and mod.limit then limit = mod.limit end end
			if limit then
				for slotName, slot in pairs(slots) do
					local item = put[slotName] and put[slotName].item or build.itemsTab.items[slot.selItemId]
					for _, had in ipairs(item and not strip[slotName] and item.runes or {}) do if had == name then n = n + 1 end end
				end
				for _, had in ipairs(q.had or {}) do if had == name then n = n + 1 end end
				if n > limit then bad = true end
			end
		end
		if bad then out[i] = { bad = true } else
			local old, last, order = {}, {}, {}
			for slot in pairs(put) do order[#order + 1] = slot end
			-- Самоцвет примеряем последним: иначе движок не узнал бы о нём из дерева.
			table.sort(order, function(a, b) local x, y = a:match("^Jewel") ~= nil, b:match("^Jewel") ~= nil if x ~= y then return x end return a < b end)
			if set.nodes then last.addNodes = {} for _, id in ipairs(set.nodes) do local node = build.spec.nodes[id] if node then last.addNodes[node] = true end end end
			for _, slot in ipairs(order) do
				local p = put[slot]
				if last.repSlotName then old[slots[slot]] = slots[slot].selItemId slots[slot].selItemId = p.item.id else last.repSlotName, last.repItem = slot, p.item end
			end
			local gem = set.gem and build.skillsTab.socketGroupList[set.gem.group].gemList[set.gem.at]
			local was, shown, level
			if gem then was, shown, level = gem.gemData, gem.displayEffect, gem.level gem.gemData, gem.displayEffect, gem.level = build.data.gems[set.gem.id], nil, 1 end
			local ok, r = pcall(function()
				local o
				if q.final then o = measure({ last })[1] else o = quick(last, q.boss) end
				if q.later then enter(enemies.later) o.later = pick(enemies.later.calc(last)) end
				return o
			end)
			for slot, id in pairs(old) do slot.selItemId = id end
			if gem then gem.gemData, gem.displayEffect, gem.level = was, shown, level end
			enter(enemies.usual)
			if not ok then error(r, 0) end
			out[i] = r
		end
	end
	return { list = out }
end

-- Одна вещь в разных видах на одном месте: как есть, с качеством, с новым свойством.
function commands.variants(q)
	local out, over = {}, {}
	enter(enemies.usual)
	for i, source in ipairs(q.items) do
		local item, unknown = makeItem(source)
		over[i] = #unknown == 0 and { repSlotName = spot(q.slot), repItem = item, addNodes = pathOf(q.slot) }
		out[i] = over[i] and pick(enemies.usual.calc(over[i])) or { bad = true }
	end
	enter(enemies.boss)
	for i, x in ipairs(over) do if x then local b = enemies.boss.calc(x, nil, nil, true) out[i].BossDPS, out[i].BossManaNet = b.CombinedDPS, manaNet(b) end end
	enter(enemies.usual)
	return { list = out }
end

-- Умения и поддержки. Число гнёзд в файле не хранится, поэтому пробуем только замену одной поддержки на другую.
local GEM_KEYS = { "Speed", "ManaCost", "ManaPerSecondCost", "ProjectileCount", "ChainMax", "ForkCountMax", "PierceCount", "AreaOfEffectRadiusMetres", "ProjectileSpeedMod", "Duration",
	"CritChance", "MovementSpeedWhileUsingSkill", "ShockChance", "IgniteChance", "FreezeBuildupAvg", "ChillEffectMod", "PoisonChance", "BleedChance", "TotalEHP", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "SpiritUnreserved" }
local function supportOf(gem)
	local e = gem.enabled and gem.gemData and gem.gemData.grantedEffect
	return e and e.support and e or nil
end
-- От чего зависит польза поддержки: условия, которые движок знает, и свойства, которых он не знает.
-- numb: с этой поддержкой умение не может электризовать. Само накопление движок для него часто не видит, поэтому смотрим на запрет.
local function terms(e)
	local when, odd, numb = {}, false, nil
	for _, set in ipairs(e.statSets or {}) do
		local names = {}
		for _, s in ipairs(set.constantStats or {}) do names[#names + 1] = s[1] end
		for _, s in ipairs(set.stats or {}) do names[#names + 1] = s end
		for _, name in ipairs(names) do
			local map = set.statMap and set.statMap[name] or build.data.skillStatMap[name]
			if not map then odd = true end
			for _, m in ipairs(map or {}) do
				if m.name == "CannotElectrocute" then numb = true end
				for _, tag in ipairs(m) do
					if type(tag) == "table" and tag.type == "Condition" and tag.var and not tag.neg then when[tag.var] = true end
					if type(tag) == "table" and (tag.type == "Multiplier" or tag.type == "StatThreshold" or tag.type == "ActorCondition") then odd = true end
				end
			end
		end
	end
	return when, odd, numb
end
-- Каждая поддержка просит по пять единиц характеристики своего цвета. При примерке движок этого не пересчитывает.
local function colourOf(e) return not e.hidden and ({ "Str", "Dex", "Int" })[e.color] or nil end
local function colours()
	local out = { Str = 0, Dex = 0, Int = 0 }
	for _, group in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(group.enabled and group.gemList or {}) do
			local e = supportOf(gem)
			local c = e and colourOf(e)
			if c then out[c] = out[c] + 1 end
		end
	end
	return out
end
-- Делает умение группы главным на время расчёта.
local function asMain(index, f)
	local was = build.mainSocketGroup
	build.mainSocketGroup = index
	findTimed()
	enter(enemies.usual)
	local ok, r = pcall(f)
	build.mainSocketGroup = was
	findTimed()
	enter(enemies.usual)
	if not ok then error(r, 0) end
	return r
end
local function shot(full) return enemies.usual.calc({}, nil, nil, not full) end
local function both()
	local o, out = shot(true), {}
	for _, key in ipairs(GEM_KEYS) do
		local v = o[key]
		if type(v) == "number" and v == v and v < 1e300 and v > -1e300 then out[key] = v end
	end
	out.all = o.CombinedDPS or 0
	out.hit = plainly(function() return shot().CombinedDPS end) or 0
	return out
end
local function without(gem, f)
	gem.enabled = false
	local ok, r = pcall(f)
	gem.enabled = true
	if not ok then error(r, 0) end
	return r
end
-- Тот же расчёт, но условие поддержки выполнено: сколько она даёт в лучшем случае.
local function supposing(when, f)
	local config = build.configTab
	local was = config.modList
	local list = new("ModList")
	list:AddList(was)
	for var in pairs(when) do list:NewMod("Condition:" .. var, "FLAG", true, "overlay") end
	config.modList = list
	local ok, r = pcall(f)
	config.modList = was
	if not ok then error(r, 0) end
	return r
end
function commands.gems()
	local out = {}
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		local active, supports = nil, {}
		for n, gem in ipairs(group.gemList) do
			local e = gem.enabled and gem.gemData and gem.gemData.grantedEffect
			if e and e.support then supports[#supports + 1] = n elseif e and not active then active = gem end
		end
		if group.enabled and active and #supports > 0 then
			out[#out + 1] = asMain(i, function()
				local base = both()
				local g = { group = i, name = active.nameSpec, level = active.level, shown = active.displayEffect and active.displayEffect.level or active.level, base = base, supports = {}, tries = {}, text = active.gemData.grantedEffect.description, herald = active.gemData.grantedEffect.skillTypes[SkillType.Herald] and true or nil, attack = active.gemData.Tier == 0 and active.gemData.reqStr + active.gemData.reqDex + active.gemData.reqInt == 0 or nil }
				for k, n in ipairs(supports) do
					local gem = group.gemList[n]
					local when, odd, numb = terms(gem.gemData.grantedEffect)
					local s = { at = n, colour = colourOf(gem.gemData.grantedEffect), name = gem.nameSpec, tier = gem.gemData.Tier, lineage = gem.gemData.grantedEffect.isLineage and true or nil, text = gem.gemData.grantedEffect.description, odd = odd or nil, numb = numb }
					s.without = without(gem, both)
					if next(when) and base.all > 0 then
						s.best = supposing(when, function()
							local with, no = shot().CombinedDPS, without(gem, function() return shot().CombinedDPS end)
							return no > 0 and (with / no - 1) * 100 or nil
						end)
					end
					g.supports[k] = s
				end
				if base.all > 0 then
					for id, d in pairs(build.data.gems) do
						local e = d.grantedEffect
						-- Поддержки рода и те, что нельзя сделать из неогранённого камня, не предлагаем: их не выбрать, их надо найти.
						if e.support and not e.isLineage and not e.legacy and (d.Tier or 0) > 0 then
							for _, skill in ipairs(group.displaySkillList or {}) do
								if calcLib.canGrantedEffectSupportActiveSkill(e, skill) then g.tries[#g.tries + 1] = id break end
							end
						end
					end
					table.sort(g.tries)
				end
				return g
			end)
		end
	end
	for _, g in ipairs(out) do g.main = g.group == build.mainSocketGroup end
	-- Умения без поддержек тоже могут ждать шока или поджога от главного.
	local skills = {}
	for _, s in ipairs(activeSkills()) do
		local group = build.skillsTab.socketGroupList[s.group]
		for _, gem in ipairs(group.enabled and group.gemList or {}) do
			local e = gem.gemData and gem.gemData.grantedEffect
			if gem.nameSpec == s.name and e and not e.support then skills[#skills + 1] = { name = s.name, text = e.description } break end
		end
	end
	return { groups = out, colours = colours(), skills = skills }
end
-- Две одинаковые поддержки или две одного семейства вместе не работают.
local function clash(a, b)
	if a.id == b.id then return true end
	for _, x in ipairs(type(a.gemFamily) == "table" and a.gemFamily or {}) do
		for _, y in ipairs(type(b.gemFamily) == "table" and b.gemFamily or {}) do if x == y then return true end end
	end
	return false
end
-- list: { at, id }. quick: только урон, чтобы быстро отсеять сотни поддержек.
function commands.supports(q)
	local group = build.skillsTab.socketGroupList[q.group]
	return asMain(q.group, function()
		local out = {}
		for i, t in ipairs(q.list) do
			local gem, d = group.gemList[t.at], build.data.gems[t.id]
			local e, busy = d.grantedEffect, nil
			for n, other in ipairs(group.gemList) do
				local o = n ~= t.at and supportOf(other)
				if o and clash(o, e) then busy = n end
			end
			-- busy: место поддержки, с которой она не уживётся. Такую можно поставить только вместо той.
			if busy or gem.gemData == d then out[i] = { busy = busy, same = gem.gemData == d } else
				local was, shown, level = gem.gemData, gem.displayEffect, gem.level
				gem.gemData, gem.displayEffect, gem.level = d, nil, 1
				local ok, r = pcall(q.quick and function() return { all = shot().CombinedDPS or 0 } end or both)
				gem.gemData, gem.displayEffect, gem.level = was, shown, level
				if not ok then error(r, 0) end
				if not q.quick then
					local when, odd, numb = terms(e)
					r.colour, r.name, r.tier, r.text, r.family, r.numb, r.odd = colourOf(e), d.name, d.Tier, e.description, type(e.gemFamily) == "table" and e.gemFamily[1] or nil, numb, odd or next(when) ~= nil or nil
				end
				out[i] = r
			end
		end
		return { list = out }
	end)
end

function HANDLE(text)
	local q = json.decode(text)
	local ok, r = pcall(commands[q.cmd], q)
	-- Примерки оставляют много мусора, а сам Lua убирает его поздно и держит память.
	if collectgarbage("count") > (TIDY or 0) * 1.25 then
		collectgarbage("collect")
		TIDY = collectgarbage("count")
	end
	return json.encode(ok and r or { error = tostring(r) })
end
