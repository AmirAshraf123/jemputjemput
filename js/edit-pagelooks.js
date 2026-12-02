// Editor, Decorate step: "On the pages". For layouts with pages, each page can have its own background picture
// (seen through a veil of the card's colour, so the words stay readable) and a decoration in two corners.
import { $, sb, toast } from "./sb.js";
import { esc, cleanDetails, cleanStyle, photoUrl, hexRgb, PAGE_KEYS, PAGE_NAMES } from "./card.js";
import { STICKERS, STICKER_CATS, stickerImage } from "./stickers.js";
import { goPage } from "./edit-preview.js";

let ctx = null, shape = "";
const inv = () => ctx.inv;
/** ctx: { inv, user, queueSave(), shrink(file), fromHeic(file) } */
export function setupPageLooks(c) {
  ctx = c;
  const list = $("pgLooks");
  list.addEventListener("focusin", (e) => { const r = e.target.closest("[data-pg]"); if (r) goPage(r.dataset.pg); });
  list.addEventListener("pointerdown", (e) => { const r = e.target.closest("[data-pg]"); if (r) goPage(r.dataset.pg); });
  list.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.plfile) { const f = t.files[0]; t.value = ""; if (f) await upload(t.dataset.plfile, f); }
    else if (t.dataset.pldeco !== undefined) set(t.dataset.pldeco, { deco: t.value || undefined });
  });
  list.addEventListener("input", (e) => {
    const t = e.target; if (!t.dataset.plshow) return;
    set(t.dataset.plshow, { show: +t.value }, false);
    t.closest("li").querySelector(".pl-thumb").style.background = thumbBg(t.dataset.plshow);
  });
  list.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-plrm]"), all = e.target.closest("[data-plall]"), pick = e.target.closest("[data-plpick]");
    if (pick) list.querySelector(`[data-plfile="${pick.dataset.plpick}"]`).click();
    else if (rm) {
      const k = rm.dataset.plrm, old = look(k).bg;
      set(k, { bg: undefined, show: undefined });
      forget(old);
      list.querySelector(`[data-plpick="${k}"]`)?.focus();
    } else if (all) {
      const k = all.dataset.plall, src = look(k), pages = { ...inv().details.pages };
      for (const p of keys()) pages[p] = { ...src };
      inv().details = cleanDetails({ ...inv().details, pages }); ctx.queueSave(); fill(true);
      toast("Every page now has this look");
      list.querySelector(`[data-plall="${k}"]`)?.focus();
    }
  });
  return { fill };
}
const look = (k) => cleanDetails(inv().details).pages[k] || {};
/** The pages this invitation has (the same rule the guest page uses). */
function keys() {
  const d = cleanDetails(inv().details);
  return PAGE_KEYS.filter((k) => k === "card" || k === "details" || k === "reply"
    || (k === "schedule" && d.extras.some((x) => x.text.trim() || x.time.trim()))
    || (k === "photos" && d.gallery.length) || (k === "wishes" && d.wishes === "1"));
}
function set(k, patch, redraw = true) {
  const pages = { ...inv().details.pages }, next = { ...(pages[k] || {}), ...patch };
  for (const x of Object.keys(next)) if (next[x] === undefined) delete next[x];
  if (next.bg && !next.show) next.show = 30;
  pages[k] = next;
  inv().details = cleanDetails({ ...inv().details, pages });
  ctx.queueSave();
  if (redraw) fill(true);
  goPage(k);
}
// a picture is only deleted when no page uses it any more
function forget(path) {
  if (!path) return;
  const used = Object.values(cleanDetails(inv().details).pages).some((x) => x.bg === path);
  if (!used) sb.storage.from("photos").remove([path]);
}
function thumbBg(k) {
  const l = look(k), bg = cleanStyle(inv().style).bg;
  if (!l.bg) return bg;
  const veil = `rgba(${hexRgb(bg)},${(1 - l.show / 100).toFixed(2)})`;
  return `linear-gradient(${veil},${veil}),url("${photoUrl({ path: l.bg })}") center/cover`;
}
const decoOptions = (sel) => `<option value="">None</option>` + Object.entries(STICKER_CATS).map(([cat, name]) =>
  `<optgroup label="${esc(name)}">${Object.entries(STICKERS).filter(([, s]) => s.cat === cat).map(([k, s]) => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(s.label)}</option>`).join("")}</optgroup>`).join("");

/** Draws the list again when the pages change (or when asked). */
export function fill(force = false) {
  if (!ctx) return;
  const d = cleanDetails(inv().details), ks = keys();
  const sig = JSON.stringify([d.view, ks, d.pages, cleanStyle(inv().style).bg]);
  if (!force && sig === shape) return;
  if (document.activeElement && $("pgLooks").contains(document.activeElement) && !force) return;   // not while someone is using it
  shape = sig;
  const off = d.view === "card";
  $("pgLooks").hidden = off;
  $("pgNote").innerHTML = off
    ? 'These are for layouts with pages. Choose one under <b>Reveal → Layout</b> (Flip, Stack, Stories, Slide or Scroll) to use them.'
    : "Give each page guests turn to its own background picture and a decoration in the corners.";
  if (off) return;
  $("pgLooks").innerHTML = ks.map((k) => {
    const l = d.pages[k] || {}, name = PAGE_NAMES[k];
    return `<li class="pl-row" data-pg="${k}">
      <div class="pl-thumb" aria-hidden="true" style='background:${thumbBg(k)}'>${l.deco ? `<img src="${stickerImage(l.deco).replace(/^url\('|'\)$/g, "")}" alt="">` : ""}</div>
      <div class="pl-body">
        <b class="pl-name" id="pl-${k}">${esc(name)}</b>
        <div class="pl-acts">
          <button type="button" class="btn sm ghost" data-plpick="${k}" aria-describedby="pl-${k}">${l.bg ? "Change picture" : "Background picture"}</button>
          <input type="file" data-plfile="${k}" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden>
          ${l.bg ? `<button type="button" class="btn sm ghost" data-plrm="${k}" aria-describedby="pl-${k}">Remove picture</button>` : ""}
        </div>
        ${l.bg ? `<label class="f pl-range">How much the picture shows<input type="range" min="10" max="60" step="5" value="${l.show}" data-plshow="${k}"></label>` : ""}
        <label class="f">Decoration<select data-pldeco="${k}">${decoOptions(l.deco || "")}</select></label>
        ${ks.length > 1 ? `<button type="button" class="linkbtn pl-all" data-plall="${k}">Use this look on every page<span class="vh"> (from ${esc(name)})</span></button>` : ""}
      </div></li>`;
  }).join("");
}

async function upload(k, f0) {
  const btn = $("pgLooks").querySelector(`[data-plpick="${k}"]`);
  if (btn) btn.textContent = "Uploading…";
  try {
    const file = await ctx.fromHeic(f0);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Please choose a JPG, PNG, WebP or iPhone (HEIC) photo.");
    const { blob, type } = await ctx.shrink(file);
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[type];
    const path = `${ctx.user.id}/${inv().id}/pg-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from("photos").upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
    if (error) throw new Error("Upload failed: " + error.message);
    const old = look(k).bg;
    set(k, { bg: path, show: look(k).show || 30 });
    forget(old);
    toast("Background added");
    $("pgLooks").querySelector(`[data-plshow="${k}"]`)?.focus();
  } catch (err) {
    toast(err?.message === "decode" ? "Couldn't read that image. Try a JPG or PNG." : err.message);
    fill(true);
  }
}
