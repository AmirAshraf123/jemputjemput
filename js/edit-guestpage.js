// Editor, Reveal step: how guests see the invitation (one card or pages to flip), the countdown,
// the wishes wall, and the photos for the Photos page.
import { $, sb, toast } from "./sb.js";
import { esc, cleanDetails, photoUrl, MAX_GALLERY, countdownOn, VIEWS, VIEW_HELP, PAGE_FITS, PAGE_FIT_HELP } from "./card.js";
import { load as loadWishList } from "./edit-wishes.js";
import { setMode as previewMode } from "./edit-preview.js";

let ctx = null;
const inv = () => ctx.inv;
/** ctx: { inv, user, queueSave(), shrink(file) → { blob, type, ar }, fromHeic(file) → file } */
export function setupGuestPage(c) {
  ctx = c;
  // one tile per layout, each with a small moving picture of how it behaves
  $("viewGrid").innerHTML = Object.entries(VIEWS).map(([k, name]) => `<label class="vp-tile">
      <input type="radio" name="view" value="${k}" class="vh-input">
      <span class="vp-pic vp-${k}" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="vp-name">${esc(name)}</span></label>`).join("");
  // (every layout except the plain card has the countdown on until it's switched off)
  $("viewGrid").addEventListener("change", (e) => { if (e.target.name !== "view") return; save({ view: e.target.value }); previewMode("guest"); });
  // where the words sit on the pages: a tiny page for each choice
  $("fitGrid").innerHTML = Object.entries(PAGE_FITS).map(([k, name]) => `<label class="vp-tile">
      <input type="radio" name="pageFit" value="${k}" class="vh-input">
      <span class="fit-pic fit-${k}" aria-hidden="true"><b></b><i></i><i></i><i></i></span>
      <span class="vp-name">${esc(name)}</span></label>`).join("");
  $("fitGrid").addEventListener("change", (e) => { if (e.target.name !== "pageFit") return; save({ pageFit: e.target.value }); previewMode("guest"); });
  $("countdownOn").addEventListener("change", (e) => save({ countdown: e.target.checked ? "1" : "0" }));
  $("wishesOn").addEventListener("change", (e) => { save({ wishes: e.target.checked ? "1" : "" }); loadWishList(); });
  $("galFile").addEventListener("change", async (e) => { const files = [...e.target.files]; e.target.value = ""; await addPhotos(files); });
  $("galList").addEventListener("click", (e) => {
    const del = e.target.closest("[data-gdel]"), up = e.target.closest("[data-gup]");
    const list = [...inv().details.gallery];
    if (del) {
      const i = +del.dataset.gdel, [gone] = list.splice(i, 1);
      save({ gallery: list }); fill();
      sb.storage.from("photos").remove([gone.path]);
      ($("galList").querySelector(`[data-gdel="${Math.min(i, list.length - 1)}"]`) || $("galBtn")).focus();
    } else if (up) {
      const i = +up.dataset.gup;[list[i - 1], list[i]] = [list[i], list[i - 1]];
      save({ gallery: list }); fill();
      ($("galList").querySelector(`[data-gup="${i - 1}"]`) || $("galList").querySelector(`[data-gdel="${i - 1}"]`))?.focus();
    }
  });
  return { fill };
}
function save(patch) { inv().details = cleanDetails({ ...inv().details, ...patch }); ctx.queueSave(); fill(); }

export function fill() {
  if (!ctx) return;
  const d = cleanDetails(inv().details);
  document.querySelectorAll('input[name="view"]').forEach((r) => (r.checked = r.value === d.view));
  $("viewHelp").textContent = VIEW_HELP[d.view];
  document.querySelectorAll('input[name="pageFit"]').forEach((r) => (r.checked = r.value === d.pageFit));
  $("fitHelp").textContent = PAGE_FIT_HELP[d.pageFit];
  $("fitPick").hidden = d.view === "card" || d.view === "scroll";   // only pages of a fixed size have room to fill
  $("countdownOn").checked = countdownOn(d);
  $("wishesOn").checked = d.wishes === "1";
  $("galList").innerHTML = d.gallery.map((p, i) => `<li>
      <img src="${esc(photoUrl(p))}" alt="Photo ${i + 1}" loading="lazy">
      <div class="gal-tools">
        ${i > 0 ? `<button type="button" class="btn sm ghost" data-gup="${i}" aria-label="Move photo ${i + 1} earlier">↑</button>` : ""}
        <button type="button" class="btn sm ghost" data-gdel="${i}" aria-label="Remove photo ${i + 1}">Remove</button>
      </div></li>`).join("");
  const full = d.gallery.length >= MAX_GALLERY;
  $("galBtn").classList.toggle("disabled", full);
  $("galFile").disabled = full;
  $("galNote").textContent = full ? `That's the most (${MAX_GALLERY}). Remove one to add another.` : `Up to ${MAX_GALLERY}. Guests tap one to see it bigger.`;
}

async function addPhotos(files) {
  const room = MAX_GALLERY - inv().details.gallery.length;
  if (files.length > room) toast(`Only ${room} more photo${room === 1 ? "" : "s"} fit, so the rest were skipped.`);
  files = files.slice(0, Math.max(0, room));
  let added = 0;
  for (const [n, f0] of files.entries()) {
    $("galNote").textContent = `Uploading ${n + 1} of ${files.length}…`;
    try {
      const file = await ctx.fromHeic(f0);
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Please choose JPG, PNG, WebP or iPhone (HEIC) photos.");
      const { blob, type, ar } = await ctx.shrink(file);
      const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[type];
      const path = `${ctx.user.id}/${inv().id}/gal-${Date.now()}-${n}.${ext}`;
      const { error } = await sb.storage.from("photos").upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
      if (error) throw new Error("Upload failed: " + error.message);
      // ar here is width ÷ height; the gallery keeps height ÷ width
      inv().details = cleanDetails({ ...inv().details, gallery: [...inv().details.gallery, { path, ar: 1 / (ar || 1) }] });
      added++;
    } catch (err) { toast(err?.message === "decode" ? "Couldn't read one of those images. Try a JPG or PNG." : err.message); }
  }
  if (added) { ctx.queueSave(); toast(added === 1 ? "Photo added" : `${added} photos added`); }
  fill();
}