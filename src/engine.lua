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
-- Path of Building 0.28.1 считает пробивание, но не узнаёт строку «+100% Surpassing chance to Pierce a target».
-- Более новый читает её так же, как здесь. Если он её уже понял, не вмешиваемся. Файлы PoB не меняем, только память.
local function teachPierce()
	local parseMod = modLib.parseMod
	function modLib.parseMod(line, ...)
		local mods, extra = parseMod(line, ...)
		local chance = type(line) == "string" and line:lower():match("^%+?(%d+)%% surpassing chance to pierce a target$")
		if chance and extra and extra:match("%S") then return { modLib.createMod("PierceChance", "BASE", tonumber(chance)) } end
		return mods, extra
	end
end
function LoadModule(name, ...)
	if name ~= "Modules/ModTools" then return load(name)(...) end
	load(name)(...)
	teachPierce() -- сразу, иначе таланты дерева прочитаются без неё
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
local function understood(line)
	local mods, extra = modLib.parseMod(line)
	return mods and not (extra and extra:match("%S"))
end
local function makeItem(source)
	local lines, unknown = { unpack(source.head) }, {}
	for _, options in ipairs(source.mods) do
		local found
		for _, line in ipairs(options) do
			if understood(line) then found = line break end
		end
		if found then lines[#lines + 1] = found else unknown[#unknown + 1] = options[1] end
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
	return item, unknown
end
-- Что получилось у самой вещи: сверяем с числами, которые написала игра.
local function own(item)
	local w, a = item.weaponData and item.weaponData[1], item.armourData
	local out = {}
	if w then
		out.aps = w.AttackRate
		out.phys = ((w.PhysicalMin or 0) + (w.PhysicalMax or 0)) / 2
		out.ele = 0
		for _, kind in ipairs({ "Fire", "Cold", "Lightning" }) do out.ele = out.ele + ((w[kind .. "Min"] or 0) + (w[kind .. "Max"] or 0)) / 2 end
	end
	if a then out.evasion, out.armour, out.es = a.Evasion, a.Armour, a.EnergyShield end
	return out
end
local FIELDS = { "CombinedDPS", "TotalDPS", "FullDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "Spirit", "SpiritUnreserved", "Evasion", "EvadeChance",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist", "EffectiveMovementSpeedMod",
	"FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal",
	"ManaUnreserved", "ManaPerSecondCost", "NetManaRegen", "ManaRegenRecovery", "ManaLeechGainRate", "Speed", "ProjectileCount", "CharmLimit", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt" }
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
local function against(kind)
	local config = build.configTab
	local set = config.configSets and config.configSets[config.activeConfigSetId] or config
	local e = { input = copyTable(set.input), placeholder = copyTable(set.placeholder) }
	e.input.enemyIsBoss = kind
	set.input, set.placeholder, config.input, config.placeholder = e.input, e.placeholder, e.input, e.placeholder
	-- Уровень врага ставит первая сборка, остальное по нему считает вторая.
	config:BuildModList()
	config:BuildModList()
	e.modList, e.enemyModList, e.level = config.modList, config.enemyModList, config.enemyLevel
	build.buildFlag = true
	callback("OnFrame")
	callback("OnFrame")
	check()
	e.calc, e.base = build.calcsTab:GetMiscCalculator()
	return e
end
-- Четыре расчёта каждой замены: обычный враг и босс, со всеми эффектами и обычным выстрелом.
local function measure(list)
	local out = {}
	local function each(e, full, put)
		enter(e)
		for i, over in ipairs(list) do put(i, e.calc(over, nil, nil, not full)) end
	end
	local boss, hit, hitBoss = {}, {}, {}
	each(enemies.boss, false, function(i, o) boss[i] = o.CombinedDPS end)
	plainly(function()
		each(enemies.boss, false, function(i, o) hitBoss[i] = o.CombinedDPS end)
		each(enemies.usual, false, function(i, o) hit[i] = o.CombinedDPS end)
	end)
	each(enemies.usual, true, function(i, o)
		out[i] = pick(o)
		out[i].BossDPS, out[i].HitDPS, out[i].HitBossDPS = boss[i], hit[i], hitBoss[i]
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
		local links, names = 0, {}
		for _, gem in ipairs(group.enabled and group.gemList or {}) do
			if gem.enabled and gem.gemData then
				if gem.gemData.grantedEffect and gem.gemData.grantedEffect.support then links = links + 1 else names[#names + 1] = gem.nameSpec end
			end
		end
		for _, name in ipairs(names) do
			if not seen[name] then seen[name] = true list[#list + 1] = { name = name, group = i, links = links } end
		end
	end
	return list
end

-- Оружие примеряем в тот набор, который включён в билде. Наружу места всегда зовём «Weapon 1» и «Weapon 2».
local SETS = { [2] = " Swap", [3] = " Set 3" }
local function spot(slot)
	return slot:match("^Weapon %d$") and slot .. (SETS[build.itemsTab.activeItemSet.weaponSet] or "") or slot
end

-- Сколько очков стоит дерево. Талант, взятый для обоих наборов оружия по отдельности, оплачен один раз, так же считает сам PoB.
local function pointsUsed()
	local used, _, _, _, a, b, c = build.spec:CountAllocNodes()
	return used - (a + b + c - math.max(a, b, c))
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

local commands = {}
-- Разобранные вещи для комплектов: одна и та же встречается в сотнях, держим её до следующей загрузки персонажа.
local kept = {}
function commands.load(q)
	if GlobalCache and GlobalCache.cachedData then wipeGlobalCache() end
	main:SetMode("BUILD", false, "overlay", q.xml)
	callback("OnFrame")
	check()
	build = main.modes["BUILD"]
	local config = build.configTab
	local input = config.configSets and config.configSets[config.activeConfigSetId].input or config.input
	input.resistancePenalty = q.penalty
	-- Обычно PoB ставит врага в двух метрах, а из лука стреляют издалека.
	input.enemyDistance = input.enemyDistance or 40
	config:BuildModList()
	-- Основное умение ищем по имени: после импорта PoB часто выбирает первое попавшееся.
	-- Сначала выбранное игроком, потом из гайда, потом то, где больше всего поддержек.
	local skills, pick_ = activeSkills()
	for _, name in ipairs(q.skills or {}) do
		for _, s in ipairs(skills) do if not pick_ and s.name == name then pick_ = s end end
	end
	for _, s in ipairs(pick_ and {} or skills) do if not pick_ or s.links > pick_.links then pick_ = s end end
	local names = {}
	for i, s in ipairs(skills) do names[i] = s.name end
	local skill = pick_ and pick_.name
	if pick_ then build.mainSocketGroup = pick_.group end
	local unknown = {}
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
	for _, name in ipairs({ "Weapon 1", "Weapon 2" }) do unknown[name] = unknown[spot(name)] end
	kept = {}
	local given = giveRewards(q.rewards or {})
	local boss = against("Pinnacle")
	enemies = { usual = against("None"), boss = boss }
	findTimed()
	now = measure({ {} })[1]
	local ok, detail = pcall(makeup)
	return { base = now, detail = ok and detail or nil, skill = skill, skills = names, unknown = unknown, used = pointsUsed(), given = given }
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
	local item, unknown = makeItem(q.item)
	local out, sockets = {}, nil
	if not q.slots then q.slots, sockets = socketsFor(item) end
	local list = {}
	for i, slot in ipairs(q.slots) do list[i] = { repSlotName = spot(slot), repItem = item, addNodes = pathOf(slot) } end
	for i, o in ipairs(measure(list)) do out[q.slots[i]] = o end
	return { base = now, slots = out, sockets = sockets, own = own(item), unknown = unknown }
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
			if not q.final then return pick(enemies.usual.calc(over)) end
			local o = measure({ over })[1]
			return { BossDPS = o.BossDPS, HitDPS = o.HitDPS, HitBossDPS = o.HitBossDPS }
		end)
	end
	return { list = out }
end

-- Одна вещь в разных видах на одном месте: как есть, с качеством, с новым свойством.
function commands.variants(q)
	local out = {}
	enter(enemies.usual)
	for i, source in ipairs(q.items) do
		local item, unknown = makeItem(source)
		out[i] = #unknown == 0 and pick(enemies.usual.calc({ repSlotName = spot(q.slot), repItem = item, addNodes = pathOf(q.slot) })) or { bad = true }
	end
	return { list = out }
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
