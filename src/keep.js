"use strict";
// Перерисовка не должна мешать игроку: прокрутка, раскрытые подробности, набранный текст и фокус остаются как были.
const steady = (() => {
  const details = new Map(), FIELD = "input,select,textarea,button,summary,a";
  let floor = 0, wanted = null; // wanted: куда вернуться, если страница на время стала короче
  const plain = (s) => (s || "").replace(/[\d.,+−%]+/g, "#").trim();
  // Одинаковые подписи на странице различаем по порядку.
  const keyed = (list, name) => { const n = new Map(); return [...list].map((x) => { const k = name(x), i = n.get(k) || 0; n.set(k, i + 1); return [`${k}|${i}`, x]; }); };
  const folds = (page, scope) => keyed(page.querySelectorAll("details"), (d) => `${page.id}|${scope}|${plain(d.querySelector("summary")?.textContent)}`);
  const fields = (page) => keyed(page.querySelectorAll(FIELD), (x) => `${x.tagName}|${x.id || JSON.stringify(x.dataset)}|${x.getAttribute("aria-label") || ""}|${x.tagName === "BUTTON" || x.tagName === "SUMMARY" ? plain(x.textContent) : ""}`);
  const boxes = (page) => keyed([...page.querySelectorAll("*")].filter((x) => x.scrollTop || x.scrollLeft), (x) => `${x.tagName}|${x.className}`);
  const shown = () => document.querySelector("main:not([hidden])");
  const top = () => { const y = scrollY; return wanted != null && wanted > y ? wanted : y; };
  function roomFor(y) { const need = y + innerHeight; if (document.documentElement.scrollHeight < need) { floor = need; document.body.style.minHeight = `${need}px`; } }
  // scope: что именно открыто на странице, у другой вещи свои подробности.
  function keep(draw, scope) {
    const page = shown(), y = top(), name = scope();
    if (page) for (const [k, d] of folds(page, name)) details.set(k, d.open);
    const at = document.activeElement, field = page && page.contains(at) ? fields(page).find(([, x]) => x === at)?.[0] : null;
    const typed = field && /^(INPUT|TEXTAREA)$/.test(at.tagName) && !/^(checkbox|radio|range|button)$/.test(at.type) ? { value: at.value, from: null, to: null } : null;
    if (typed) try { typed.from = at.selectionStart; typed.to = at.selectionEnd; } catch { /* у чисел выделения нет */ }
    const inner = page ? boxes(page).map(([k, x]) => [k, x.scrollTop, x.scrollLeft]) : [];
    if (floor) { document.body.style.minHeight = ""; floor = 0; }
    draw();
    const now = shown();
    if (!now) return;
    for (const [k, d] of folds(now, scope())) if (details.has(k) && d.open !== details.get(k)) d.open = details.get(k);
    if (now !== page) { wanted = null; return; }
    if (inner.length) { const by = new Map(keyed(now.querySelectorAll("*"), (x) => `${x.tagName}|${x.className}`)); for (const [k, t, l] of inner) { const x = by.get(k); if (x && scope() === name) { if (x.scrollTop !== t) x.scrollTop = t; if (x.scrollLeft !== l) x.scrollLeft = l; } } }
    if (field && document.activeElement !== at) {
      const x = at.isConnected ? at : fields(now).find(([k]) => k === field)?.[1];
      if (x && typed && x !== at) x.value = typed.value;
      x?.focus({ preventScroll: true });
      if (x && typed?.from != null) try { x.setSelectionRange(typed.from, typed.to); } catch { /* у чисел выделения нет */ }
    }
    roomFor(y);
    wanted = null;
    // Лишний вызов оборвал бы плавную прокрутку колесом.
    if (Math.abs(scrollY - y) >= 1) scrollTo({ left: scrollX, top: y, behavior: "instant" });
  }
  const reset = () => { wanted = null; if (floor) { floor = 0; document.body.style.minHeight = ""; } scrollTo(0, 0); };

  // Пока кнопка мыши нажата или список открыт, новые данные ждут: иначе нажатие ушло бы в пустоту, а список закрылся.
  let pressed = 0, next = null, timer = null;
  const HELD = 1500;
  addEventListener("pointerdown", () => { pressed = Date.now(); }, true);
  for (const e of ["pointerup", "pointercancel", "blur"]) addEventListener(e, () => { pressed = 0; }, true);
  const listOpen = () => { try { return !!document.querySelector("select:open"); } catch { return false; } };
  const occupied = () => (pressed && Date.now() - pressed < HELD) || listOpen();
  function arrive(run) {
    next = run;
    if (timer) return;
    const go = () => { timer = null; if (occupied()) { timer = setTimeout(go, 100); return; } const f = next; next = null; f(); };
    if (occupied()) timer = setTimeout(go, 100); else go();
  }
  return { keep, reset, arrive };
})();
