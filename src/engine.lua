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
	"ManaUnreserved", "ManaPerSecondCost", "NetManaRegen", "ManaRegenRecovery", "ManaLeechGainRate", "Speed", "ProjectileCount", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt" }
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

local commands = {}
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
	local boss = against("Pinnacle")
	enemies = { usual = against("None"), boss = boss }
	return { base = pick(enemies.usual.base), boss = enemies.boss.base.CombinedDPS, skill = skill, skills = names, unknown = unknown }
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
	enter(enemies.boss)
	local bosses = {}
	for _, slot in ipairs(q.slots) do bosses[slot] = enemies.boss.calc({ repSlotName = spot(slot), repItem = item, addNodes = pathOf(slot) }, nil, nil, true).CombinedDPS end
	enter(enemies.usual)
	for _, slot in ipairs(q.slots) do
		out[slot] = pick(enemies.usual.calc({ repSlotName = spot(slot), repItem = item, addNodes = pathOf(slot) }))
		out[slot].BossDPS = bosses[slot]
	end
	local base = pick(enemies.usual.base)
	base.BossDPS = enemies.boss.base.CombinedDPS
	return { base = base, slots = out, sockets = sockets, own = own(item), unknown = unknown }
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
	return { take = take, taken = taken, used = (build.spec:CountAllocNodes()), boss = enemies.boss.base.CombinedDPS }
end
function commands.talents(q)
	local out, sets = {}, {}
	for i, id in ipairs(q.ids) do
		local node, set = build.spec.nodes[id], {}
		for _, n in pairs(node.alloc and node.depends or node.path) do set[n] = true end
		set[node] = true
		sets[i] = node.alloc and { removeNodes = set } or { addNodes = set }
	end
	-- Пробивание сопротивлений видно только на боссе, у обычного врага их нет.
	enter(enemies.boss)
	local bosses = {}
	for i, set in ipairs(sets) do bosses[i] = enemies.boss.calc(set, nil, nil, true).CombinedDPS end
	enter(enemies.usual)
	for i, set in ipairs(sets) do
		out[i] = pick(enemies.usual.calc(set))
		out[i].BossDPS = bosses[i]
	end
	return { list = out }
end

-- Две замены сразу: первую вещь надеваем, вторую примеряем, потом возвращаем как было.
function commands.pairs(q)
	local first, place = makeItem(q.item), build.itemsTab.slots[spot(q.slot)]
	local old, out = place.selItemId, {}
	build.itemsTab:AddItem(first, true)
	place.selItemId = first.id
	local ok, err = pcall(function()
		for _, kind in ipairs({ "boss", "usual" }) do
			enter(enemies[kind])
			for i, other in ipairs(q.list) do
				local o = enemies[kind].calc({ repSlotName = spot(other.slot), repItem = (makeItem(other.item)) }, nil, nil, kind == "boss")
				if kind == "boss" then out[i] = o.CombinedDPS else local boss = out[i] out[i] = pick(o) out[i].BossDPS = boss end
			end
		end
	end)
	place.selItemId = old
	build.itemsTab:DeleteItem(first)
	if not ok then error(err, 0) end
	local base = pick(enemies.usual.base)
	base.BossDPS = enemies.boss.base.CombinedDPS
	return { list = out, base = base }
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
