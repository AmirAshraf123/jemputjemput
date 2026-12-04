// Editor, Decorate step: "On the pages". For layouts with pages, each page can have its own background picture
// (seen through a veil of the card's colour, so the words stay readable) and decorations the host places anywhere:
// drag them on the little page, or use the keyboard, and set each one's size, turn and flip.
import { $, sb, toast } from "./sb.js";
import { esc, cleanDetails, cleanStyle, photoUrl, hexRgb, PAGE_KEYS, PAGE_NAMES, MAX_PAGE_DECOS } from "./card.js";
import { STICKERS, STICKER_CATS, stickerImage } from "./stickers.js";
import { goPage } from "./edit-preview.js";

let ctx = null, shape = "", page = "card", sel = -1;
const inv = () => ctx.inv;
const look = (k = page) => cleanDetails(inv().details).pages[k] || {};
const decos = () => look().decos || [];
const pic = (key) => stickerImage(key).replace(/^url\('|'\)$/g, "");
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** ctx: { inv, user, queueSave(), shrink(file), fromHeic(file) } */
export function setupPageLooks(c) {
  ctx = c;
  const box = $("pgLooks");
  box.addEventListener("click", onClick);
  box.addEventListener("change", onChange);
  box.addEventListener("input", onInput);
  box.addEventListener("keydown", onKey);
  box.addEventListener("pointerdown", onDown);
  box.addEventListener("focusin", () => goPage(page));
  return { fill };
}

/* ---------- saving ---------- */
function set(patch, { redraw = true, k = page } = {}) {
  const pages = { ...inv().details.pages }, next = { ...(pages[k] || {}), ...patch };
  for (const x of Object.keys(next)) if (next[x] === undefined) delete next[x];
  if (next.bg && !next.show) next.show = 30;
  pages[k] = next;
  inv().details = cleanDetails({ ...inv().details, pages });
  ctx.queueSave();
  if (redraw) fill(true);
  goPage(k);
}
const setDecos = (list, opts) => set({ decos: list.length ? list : undefined }, opts);
// a picture is only deleted when no page uses it any more
function forget(path) {
  if (!path) return;
  if (!Object.values(cleanDetails(inv().details).pages).some((x) => x.bg === path)) sb.storage.from("photos").remove([path]);
}

/* ---------- drawing ---------- */
/** The pages this invitation has (the same rule the guest page uses). */
function keys() {
  const d = cleanDetails(inv().details);
  return PAGE_KEYS.filter((k) => k === "card" || k === "details" || k === "reply"
    || (k === "schedule" && d.extras.some((x) => x.text.trim() || x.time.trim()))
    || (k === "photos" && d.gallery.length) || (k === "wishes" && d.wishes === "1"));
}
function pageBg(k = page) {
  const l = look(k), bg = cleanStyle(inv().style).bg;
  if (!l.bg) return bg;
  const veil = `rgba(${hexRgb(bg)},${(1 - l.show / 100).toFixed(2)})`;
  return `linear-gradient(${veil},${veil}),url("${photoUrl({ path: l.bg })}") center/cover`;
}
const decoStyle = (o) => `left:${o.x}%;top:${o.y}%;width:${o.w}%;transform:translate(-50%,-50%) rotate(${o.r}deg)${o.flip ? " scaleX(-1)" : ""}`;
const where = (o) => `${Math.round(o.x)}% across, ${Math.round(o.y)}% down`;
const label = (o) => `${STICKERS[o.key].label}, ${where(o)}`;
const decoOptions = () => `<option value="">Add a decoration…</option>` + Object.entries(STICKER_CATS).map(([cat, name]) =>
  `<optgroup label="${esc(name)}">${Object.entries(STICKERS).filter(([, s]) => s.cat === cat).map(([k, s]) => `<option value="${k}">${esc(s.label)}</option>`).join("")}</optgroup>`).join("");

/** Draws the section again when the pages change (or when asked). */
export function fill(force = false) {
  if (!ctx) return;
  const d = cleanDetails(inv().details), ks = keys();
  if (!ks.includes(page)) { page = "card"; sel = -1; }
  const sig = JSON.stringify([d.view, ks, d.pages, cleanStyle(inv().style).bg, page, sel]);
  if (!force && sig === shape) return;
  if (!force && $("pgLooks").contains(document.activeElement)) return;   // not while someone is using it
  shape = sig;
  const off = d.view === "card";
  $("pgLooks").hidden = off;
  $("pgNote").innerHTML = off
    ? 'These are for layouts with pages. Choose one under <b>Reveal → Layout</b> (Flip, Stack, Stories, Slide or Scroll) to use them.'
    : "Pick a page, then give it a background picture and decorations. Drag decorations to place them.";
  if (off) return;
  const l = look(), list = decos(), o = list[sel];
  if (sel >= list.length) sel = -1;
  $("pgLooks").innerHTML = `
    <div class="pl-pages" role="group" aria-label="Page to change">${ks.map((k) => `<button type="button" class="pl-page" data-plpage="${k}" aria-pressed="${k === page}">${esc(PAGE_NAMES[k])}</button>`).join("")}</div>
    <div class="pl-panel">
      <div class="pl-stage">
        <div class="pl-canvas" id="plCanvas" style='background:${pageBg()};color:${cleanStyle(inv().style).ink}' role="group" aria-label="${esc(PAGE_NAMES[page])} page, with its decorations">
          <div class="pl-ghost" aria-hidden="true"><i class="t"></i><i></i><i></i><i class="s"></i><i></i><i class="s"></i></div>
          ${list.map((x, i) => `<button type="button" class="pl-d${i === sel ? " on" : ""}" data-d="${i}" style="${decoStyle(x)}"
            aria-label="${esc(label(x))}" aria-describedby="plKeys" aria-pressed="${i === sel}"><img src="${pic(x.key)}" alt=""></button>`).join("")}
        </div>
        <p class="hint" id="plKeys">Drag to move. With the keyboard: arrow keys move, + and − resize, [ and ] turn, Delete removes.</p>
        <p class="vh" id="plLive" aria-live="polite"></p>
      </div>
      <div class="pl-tools">
        <h3 class="sub-h">Background</h3>
        <div class="pl-acts">
          <button type="button" class="btn sm ghost" data-plpick>${l.bg ? "Change picture" : "Add a picture"}</button>
          <input type="file" id="plFile" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden>
          ${l.bg ? `<button type="button" class="btn sm ghost" data-plrm>Remove picture</button>` : ""}
        </div>
        ${l.bg ? `<label class="f">How much the picture shows<input type="range" min="10" max="60" step="5" value="${l.show}" data-plshow></label>` : ""}
        <h3 class="sub-h">Decorations</h3>
        <label class="f"><span class="vh">Add a decoration</span><select data-pladd${list.length >= MAX_PAGE_DECOS ? " disabled" : ""}>${decoOptions()}</select></label>
        ${list.length >= MAX_PAGE_DECOS ? `<p class="hint">That's the most for one page (${MAX_PAGE_DECOS}).</p>` : ""}
        ${o ? `<div class="pl-sel" role="group" aria-label="${esc(STICKERS[o.key].label)} decoration">
            <p class="pl-sel-name"><img src="${pic(o.key)}" alt=""> ${esc(STICKERS[o.key].label)}</p>
            <label class="f">Size<input type="range" min="6" max="90" value="${o.w}" data-plsize></label>
            <label class="f">Turn<input type="range" min="-180" max="180" step="5" value="${o.r}" data-plturn></label>
            <div class="pl-acts">
              <button type="button" class="btn sm ghost" data-plflip aria-pressed="${!!o.flip}">Mirror</button>
              <button type="button" class="btn sm ghost" data-plcopy${list.length >= MAX_PAGE_DECOS ? " disabled" : ""}>Duplicate</button>
              <button type="button" class="btn sm ghost" data-pldel>Remove</button>
            </div></div>`
      : list.length ? `<p class="hint">Tap a decoration on the page to change it.</p>` : ""}
        ${ks.length > 1 ? `<button type="button" class="linkbtn pl-all" data-plall>Use this page's look on every page</button>` : ""}
      </div>
    </div>`;
}
/** Updates one decoration on the little page without drawing everything again (while dragging or sliding). */
function place(i) {
  const o = decos()[i], el = $("pgLooks").querySelector(`[data-d="${i}"]`);
  if (!o || !el) return;
  el.style.cssText = decoStyle(o);
  el.setAttribute("aria-label", label(o));
}
function focusDeco(i) { $("pgLooks").querySelector(`[data-d="${i}"]`)?.focus(); }

/* ---------- events ---------- */
function onClick(e) {
  const t = e.target.closest("button"); if (!t) return;
  const list = decos().map((x) => ({ ...x }));
  if (t.dataset.plpage) { page = t.dataset.plpage; sel = -1; fill(true); goPage(page); $("pgLooks").querySelector(`[data-plpage="${page}"]`)?.focus(); }
  else if (t.dataset.d !== undefined) { sel = +t.dataset.d; fill(true); focusDeco(sel); }
  else if ("plpick" in t.dataset) $("plFile").click();
  else if ("plrm" in t.dataset) { const old = look().bg; set({ bg: undefined, show: undefined }); forget(old); $("pgLooks").querySelector("[data-plpick]")?.focus(); }
  else if ("plflip" in t.dataset) { list[sel].flip = !list[sel].flip; setDecos(list); $("pgLooks").querySelector("[data-plflip]")?.focus(); }
  else if ("plcopy" in t.dataset) {
    list.push({ ...list[sel], x: clamp(list[sel].x + 8, 0, 100), y: clamp(list[sel].y + 8, 0, 100) });
    sel = list.length - 1; setDecos(list); focusDeco(sel); say("Copy added");
  } else if ("pldel" in t.dataset) removeDeco(list);
  else if ("plall" in t.dataset) {
    const src = look(), pages = { ...inv().details.pages };
    for (const k of keys()) pages[k] = JSON.parse(JSON.stringify(src));
    inv().details = cleanDetails({ ...inv().details, pages }); ctx.queueSave(); fill(true);
    toast("Every page now has this look");
    $("pgLooks").querySelector("[data-plall]")?.focus();
  }
}
function removeDeco(list) {
  const name = STICKERS[list[sel].key].label;
  list.splice(sel, 1);
  sel = list.length ? Math.min(sel, list.length - 1) : -1;
  setDecos(list);
  if (sel >= 0) focusDeco(sel); else $("pgLooks").querySelector("[data-pladd]")?.focus();
  say(`${name} removed`);
}
async function onChange(e) {
  const t = e.target;
  if (t.id === "plFile") { const f = t.files[0]; t.value = ""; if (f) await upload(f); }
  else if ("pladd" in t.dataset && t.value) {
    const list = [...decos(), { key: t.value, x: 50, y: 30, w: 30, r: 0 }];
    sel = list.length - 1; setDecos(list); focusDeco(sel);
    say(`${STICKERS[list[sel].key].label} added in the middle. Drag it, or use the arrow keys, to place it.`);
  }
}
function onInput(e) {
  const t = e.target;
  if (t.dataset.plshow !== undefined) { set({ show: +t.value }, { redraw: false }); $("plCanvas").style.background = pageBg(); return; }
  if (sel < 0) return;
  const list = decos().map((x) => ({ ...x }));
  if (t.dataset.plsize !== undefined) list[sel].w = +t.value;
  else if (t.dataset.plturn !== undefined) list[sel].r = +t.value;
  else return;
  setDecos(list, { redraw: false }); place(sel);
}
// keyboard: the decorations are buttons; arrows move them, + − resize, [ ] turn, Delete removes
function onKey(e) {
  const b = e.target.closest?.("[data-d]"); if (!b) return;
  const i = +b.dataset.d, list = decos().map((x) => ({ ...x })), o = list[i], step = e.shiftKey ? 5 : 1;
  const moves = { ArrowLeft: ["x", -step], ArrowRight: ["x", step], ArrowUp: ["y", -step], ArrowDown: ["y", step] };
  if (moves[e.key]) { const [k, d] = moves[e.key]; o[k] = clamp(o[k] + d, -10, 110); }
  else if (e.key === "+" || e.key === "=") o.w = clamp(o.w + 2, 6, 90);
  else if (e.key === "-" || e.key === "_") o.w = clamp(o.w - 2, 6, 90);
  else if (e.key === "]") o.r = o.r >= 180 ? -175 : o.r + 5;
  else if (e.key === "[") o.r = o.r <= -180 ? 175 : o.r - 5;
  else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); sel = i; removeDeco(list); return; }
  else return;
  e.preventDefault();
  sel = i;
  setDecos(list, { redraw: false }); place(i);
  say(moves[e.key] ? where(o) : e.key === "[" || e.key === "]" ? `Turned ${o.r}°` : `Size ${o.w}%`);
}
// dragging a decoration around the little page
function onDown(e) {
  const b = e.target.closest("[data-d]"); if (!b || e.button > 0) return;
  e.preventDefault();
  const i = +b.dataset.d, canvas = $("plCanvas"), r = canvas.getBoundingClientRect();
  const list = decos().map((x) => ({ ...x })), o = list[i];
  const start = { px: e.clientX, py: e.clientY, x: o.x, y: o.y };
  let moved = false;
  b.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const dx = (ev.clientX - start.px) / r.width * 100, dy = (ev.clientY - start.py) / r.height * 100;
    if (!moved && Math.hypot(dx, dy) < 1) return;
    moved = true;
    o.x = Math.round(clamp(start.x + dx, -10, 110) * 10) / 10; o.y = Math.round(clamp(start.y + dy, -10, 110) * 10) / 10;
    b.style.left = o.x + "%"; b.style.top = o.y + "%";
  };
  const up = () => {
    b.removeEventListener("pointermove", move); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up);
    sel = i;
    if (moved) { setDecos(list); say(where(o)); } else fill(true);
    focusDeco(i);
  };
  b.addEventListener("pointermove", move); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
}
function say(text) { const l = $("plLive"); if (l) { l.textContent = ""; setTimeout(() => (l.textContent = text), 30); } }

async function upload(f0) {
  const btn = $("pgLooks").querySelector("[data-plpick]");
  if (btn) { btn.textContent = "Uploading…"; btn.setAttribute("aria-busy", "true"); }
  try {
    const file = await ctx.fromHeic(f0);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Please choose a JPG, PNG, WebP or iPhone (HEIC) photo.");
    const { blob, type } = await ctx.shrink(file);
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[type];
    const path = `${ctx.user.id}/${inv().id}/pg-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("photos").upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
    if (error) throw new Error("Upload failed: " + error.message);
    const old = look().bg;
    set({ bg: path, show: look().show || 30 });
    forget(old);
    toast("Background added");
    $("pgLooks").querySelector("[data-plshow]")?.focus();
  } catch (err) {
    toast(err?.message === "decode" ? "Couldn't read that image. Try a JPG or PNG." : err.message);
    fill(true);
  }
}