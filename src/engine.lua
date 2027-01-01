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
function LoadModule(name, ...) return load(name)(...) end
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
	"FireResist", "ColdResist", "LightningResist", "ChaosResist", "EffectiveMovementSpeedMod", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt" }
local function pick(output)
	local out = {}
	for _, key in ipairs(FIELDS) do
		local v = output[key]
		if type(v) == "number" and v == v and v < 1e300 and v > -1e300 then out[key] = v end
	end
	return out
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
	input.enemyIsBoss = "None"
	config:BuildModList()
	-- Основное умение ищем по имени: после импорта PoB часто выбирает первое попавшееся.
	local skill
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(group.gemList) do
			if group.enabled and gem.enabled and gem.nameSpec == q.skill then build.mainSocketGroup, skill = i, q.skill end
		end
	end
	if not skill then
		local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
		for _, gem in ipairs(group and group.gemList or {}) do
			if gem.enabled and gem.gemData and not (gem.grantedEffect and gem.grantedEffect.support) then skill = gem.nameSpec break end
		end
	end
	local unknown = {}
	for slot, source in pairs(q.worn or {}) do
		local item, missed = makeItem(source)
		build.itemsTab:AddItem(item, true)
		build.itemsTab.slots[slot]:SetSelItemId(item.id)
		for _, line in ipairs(missed) do unknown[#unknown + 1] = line end
	end
	build.buildFlag = true
	callback("OnFrame")
	callback("OnFrame")
	check()
	local _, base = build.calcsTab:GetMiscCalculator()
	return { base = pick(base), skill = skill, unknown = unknown }
end
function commands.swap(q)
	local item, unknown = makeItem(q.item)
	local calc, base = build.calcsTab:GetMiscCalculator()
	local out = {}
	for _, slot in ipairs(q.slots) do out[slot] = pick(calc({ repSlotName = slot, repItem = item })) end
	return { base = pick(base), slots = out, own = own(item), unknown = unknown }
end

function HANDLE(text)
	local q = json.decode(text)
	local ok, r = pcall(commands[q.cmd], q)
	return json.encode(ok and r or { error = tostring(r) })
end
