// The guest page's extra parts: a countdown, the schedule, a photo gallery and the wishes wall,
// and the page layouts (flip, slide, stack, stories, scroll), where the invitation becomes pages.
import { sb, $ } from "./sb.js";
import { esc, cleanDetails, cleanStyle, photoUrl, startsAt, translated, mix, fixColor, countdownOn, hexRgb, pageOrnamentHTML, pageBandCSS, finishLine, scheduleOf, textureCSS, FONTS, partColor } from "./card.js";
import { stickerImage } from "./stickers.js";

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let ctx = null;
const w = (k, ...a) => ctx.w(k, ...a);

/** ctx: { w(key, ...args) wording in the page's language, lang(), inv(), guest(), link() → { kind, token } or null, preview } */
export function setupPages(c) { ctx = c; }

/* ---------- countdown to the day ---------- */
let tick = null;
export function renderCountdown(host) {
  const d = cleanDetails(ctx.inv().details), at = startsAt(d);
  clearInterval(tick);
  host.querySelector(".countdown")?.remove();
  if (!countdownOn(d) || !at) return;
  const end = new Date(at.getTime() + 24 * 3600e3);   // keep "It's today!" up for the day
  if (Date.now() > end) return;
  const box = document.createElement("div");
  box.className = "countdown";
  box.setAttribute("role", "group"); box.setAttribute("aria-label", w("countTitle"));
  const notes = host.querySelector(":scope > .notes");   // the countdown goes after the date and place, before the notes
  notes ? host.insertBefore(box, notes) : host.append(box);
  const draw = () => {
    const ms = at - Date.now();
    if (ms <= 0) { box.innerHTML = `<p class="cd-today">${esc(w("today"))}</p>`; clearInterval(tick); return; }
    const s = Math.floor(ms / 1000), n = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
    const lab = [w("days"), w("hours"), w("mins"), w("secs")];
    if (!box.firstChild) {
      box.innerHTML = `<p class="vh">${esc(w("toGo", Math.ceil(ms / 86400e3)))}</p><div class="cd-row" aria-hidden="true">`
        + n.map((_, i) => `<span class="cd-cell"><b data-i="${i}"></b><small>${esc(lab[i])}</small></span>`).join('<span class="cd-sep">:</span>') + `</div>`;
    }
    box.querySelectorAll("b[data-i]").forEach((b) => { const v = String(n[+b.dataset.i]); if (b.textContent !== v) b.textContent = v; });
  };
  draw();
  tick = setInterval(draw, 1000);
}

/* ---------- schedule (the card's extra lines, as a timeline) ---------- */
export function renderSchedule(el) {
  const d = cleanDetails(ctx.inv().details), second = ctx.lang() === d.lang2 && d.lang2;
  const rows = scheduleOf(d);
  el.hidden = !rows.length;
  if (!rows.length) return false;
  const text = (x) => (second ? translated(x.text, x.tr, d).text : x.text);
  const timed = rows.some((x) => x.time.trim());
  el.innerHTML = `<ol class="timeline${timed ? "" : " no-times"}">${rows.map((x) => `<li class="rv"><span class="tl-time">${esc(x.time)}</span><span class="tl-dot" aria-hidden="true"></span><span class="tl-text">${esc(text(x))}</span></li>`).join("")}</ol>`;
  return true;
}

/* ---------- photos: a grid, and a viewer to see them bigger ---------- */
/* ---------- photos: a slideshow that moves on by itself (with a pause button), and a viewer to see them bigger ---------- */
let showTimer = 0;
export function renderGallery(el) {
  const d = cleanDetails(ctx.inv().details), list = d.gallery;
  clearInterval(showTimer);
  el.hidden = !list.length;
  if (!list.length) return false;
  const n = list.length;
  el.innerHTML = `<h2 class="g-h">${esc(w("pgPhotos"))}</h2>
    <div class="slideshow gal" role="group" aria-roledescription="slideshow" aria-label="${esc(w("pgPhotos"))}">
      <div class="slides">${list.map((p, i) => `<button type="button" class="slide gal-btn" data-ph="${i}" aria-label="${esc(w("photoOf", i + 1, n))}">
        <img src="${esc(photoUrl(p))}" alt="" ${i ? 'loading="lazy"' : ""} decoding="async"></button>`).join("")}</div>
      ${n > 1 ? `<div class="ss-ctl">
        <button type="button" class="ss-btn ss-prev"><span aria-hidden="true">‹</span><span class="vh">${esc(w("prev"))}</span></button>
        <div class="ss-dots">${list.map((_, i) => `<button type="button" class="ss-dot" data-dot="${i}"${i === 0 ? ' aria-current="true"' : ""}><span class="vh">${esc(w("photoOf", i + 1, n))}</span></button>`).join("")}</div>
        <button type="button" class="ss-btn ss-next"><span aria-hidden="true">›</span><span class="vh">${esc(w("next"))}</span></button>
        ${reduceMotion ? "" : `<button type="button" class="ss-btn ss-pause" aria-pressed="false"><span aria-hidden="true">❚❚</span><span class="vh">${esc(w("pause"))}</span></button>`}
      </div>` : ""}
    </div>
    <p class="sub g-sub">${esc(w("morePhotos"))}</p>`;
  el.querySelectorAll("[data-ph]").forEach((b) => b.addEventListener("click", () => openViewer(+b.dataset.ph, b)));
  if (n < 2) return true;
  const track = el.querySelector(".slides"), at = () => Math.round(track.scrollLeft / track.clientWidth);
  const show = (i) => track.scrollTo({ left: ((i + n) % n) * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
  track.addEventListener("scroll", () => {
    const i = at();
    el.querySelectorAll("[data-dot]").forEach((b) => (+b.dataset.dot === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  }, { passive: true });
  el.querySelector(".ss-prev").onclick = () => show(at() - 1);
  el.querySelector(".ss-next").onclick = () => show(at() + 1);
  el.querySelectorAll("[data-dot]").forEach((b) => (b.onclick = () => show(+b.dataset.dot)));
  // moves on every few seconds, only while it can be seen; touching it, or the pause button, stops it
  let paused = reduceMotion;
  const pause = el.querySelector(".ss-pause");
  const setPaused = (p) => { paused = p; if (pause) { pause.setAttribute("aria-pressed", String(p)); pause.querySelector("[aria-hidden]").textContent = p ? "▶" : "❚❚"; pause.querySelector(".vh").textContent = p ? w("play") : w("pause"); } };
  pause?.addEventListener("click", () => setPaused(!paused));
  track.addEventListener("pointerdown", () => setPaused(true));
  track.addEventListener("focusin", () => setPaused(true));   // someone looking closely at a photo
  showTimer = setInterval(() => {
    if (paused || document.hidden || !el.offsetParent || el.closest(".page[inert]")) return;
    show(at() + 1);
  }, 4500);
  return true;
}
function openViewer(i, from) {
  const list = cleanDetails(ctx.inv().details).gallery;
  let dlg = $("galView");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "galView"; dlg.className = "gal-view";
    dlg.innerHTML = `<figure><img alt=""><figcaption aria-live="polite"></figcaption></figure>
      <button type="button" class="gv-btn gv-prev"><span aria-hidden="true">‹</span><span class="vh"></span></button>
      <button type="button" class="gv-btn gv-next"><span aria-hidden="true">›</span><span class="vh"></span></button>
      <button type="button" class="gv-btn gv-close"><span aria-hidden="true">✕</span><span class="vh"></span></button>`;
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    swipe(dlg.querySelector("figure"), (dir) => show(dlg._i + dir));
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); show(dlg._i + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); show(dlg._i - 1); }
    });
    dlg.querySelector(".gv-prev").onclick = () => show(dlg._i - 1);
    dlg.querySelector(".gv-next").onclick = () => show(dlg._i + 1);
    dlg.querySelector(".gv-close").onclick = () => dlg.close();
    dlg.addEventListener("close", () => dlg._from?.focus());
  }
  function show(n) {
    const L = cleanDetails(ctx.inv().details).gallery;
    dlg._i = (n + L.length) % L.length;
    dlg.querySelector("img").src = photoUrl(L[dlg._i]);
    dlg.querySelector("figcaption").textContent = w("photoOf", dlg._i + 1, L.length);
    dlg.querySelector(".gv-prev .vh").textContent = w("prev");
    dlg.querySelector(".gv-next .vh").textContent = w("next");
    dlg.querySelector(".gv-close .vh").textContent = w("close");
    dlg.querySelectorAll(".gv-prev,.gv-next").forEach((b) => (b.hidden = L.length < 2));
  }
  dlg._from = from;
  show(i);
  dlg.showModal();
  dlg.querySelector(".gv-close").focus();
}

/* ---------- wishes wall ---------- */
let wishes = null, wishesOk = true;
/** For previews: shows these wishes instead of asking the server. */
export function useWishes(list) { wishes = Array.isArray(list) ? list : []; wishesOk = true; }
export async function loadWishes() {
  const d = cleanDetails(ctx.inv().details), link = ctx.link();
  wishes = null;
  if (d.wishes !== "1" || !link) return;
  const { data, error } = await sb.rpc("get_wishes", { p_kind: link.kind, p_token: link.token });
  wishesOk = !error;          // before update 8 the function doesn't exist: the wall stays hidden
  wishes = error ? null : data || [];
}
export function renderWishes(el) {
  const d = cleanDetails(ctx.inv().details);
  el.hidden = d.wishes !== "1" || !wishesOk || wishes === null;
  if (el.hidden) return false;
  const g = ctx.guest(), draft = el._draft || { name: g?.name || "", msg: "" };
  el.innerHTML = `<h2 class="g-h">${esc(w("wishTitle"))}</h2>
    <ul class="wishes" aria-label="${esc(w("wishTitle"))}">${wishes.length ? wishes.map((x) => `<li class="rv"><b>${esc(x.name)}</b><p>${esc(x.message)}</p></li>`).join("")
      : `<li class="wish-none">${esc(w("wishNone"))}</li>`}</ul>
    <form class="wish-form" novalidate>
      <p class="sub">${esc(w("wishIntro"))}</p>
      <label class="f">${esc(w("name"))}<input id="wName" maxlength="60" autocomplete="name" value="${esc(draft.name)}"></label>
      <label class="f">${esc(w("wishMsg"))}<textarea id="wMsg" maxlength="300" rows="3">${esc(draft.msg)}</textarea></label>
      <p class="form-error" id="wErr" role="alert" hidden></p>
      <p class="wish-ok" id="wOk" role="status"></p>
      <button class="btn" id="wSend"${ctx.preview ? " disabled" : ""}>${esc(w("wishSend"))}</button>
    </form>`;
  const keep = () => { el._draft = { name: $("wName").value, msg: $("wMsg").value }; };
  el.querySelector("form").addEventListener("input", keep);
  el.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault(); keep();
    const name = $("wName").value.trim(), msg = $("wMsg").value.trim(), err = $("wErr"), link = ctx.link();
    err.hidden = true; $("wOk").textContent = "";
    for (const id of ["wName", "wMsg"]) $(id).removeAttribute("aria-invalid");
    const bad = (id, text) => { err.textContent = text; err.hidden = false; $(id).setAttribute("aria-invalid", "true"); $(id).setAttribute("aria-errormessage", "wErr"); $(id).focus(); };
    if (!name) return bad("wName", w("errName"));
    if (!msg) return bad("wMsg", w("wishMsg"));
    if (ctx.preview || !link) return;
    $("wSend").disabled = true; $("wSend").setAttribute("aria-busy", "true");
    const { data, error } = await sb.rpc("submit_wish", { p_kind: link.kind, p_token: link.token, p_name: name, p_message: msg });
    $("wSend").disabled = false; $("wSend").removeAttribute("aria-busy");
    if (error) {
      err.textContent = /Too many|Lots of|full/.test(error.message) ? error.message : w("wishErr");
      err.hidden = false; return;
    }
    wishes = [data, ...wishes];
    el._draft = { name, msg: "" };
    renderWishes(el);
    $("wOk").textContent = w("wishThanks");
    $("wSend").focus();
  });
  return true;
}

/* ---------- swipes (left = next) ---------- */
function swipe(el, onSwipe) {
  let x0 = null, y0 = 0, id = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || e.target.closest("input,textarea,select,[contenteditable],.slides")) return;
    x0 = e.clientX; y0 = e.clientY; id = e.pointerId;
  });
  el.addEventListener("pointerup", (e) => {
    if (x0 === null || e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6) onSwipe(dx < 0 ? 1 : -1);
  });
  el.addEventListener("pointercancel", () => { x0 = null; });
}

/* ---------- the flip view ---------- */
const ICONS = {
  card: '<path d="M4 6h16v12H4z M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  details: '<path d="M5 6h14v13H5zM5 10h14M9 4v4M15 4v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
  schedule: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v4l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  photos: '<rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M5 18l5-5 4 4 2-2 3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  reply: '<path d="M4 12l7 4 9-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  wishes: '<path d="M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 7.5a3.8 3.8 0 0 1 7 2.3C19 14.7 12 19 12 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
};
const LABEL = { card: "pgCard", details: "pgDetails", schedule: "pgSchedule", photos: "pgPhotos", reply: "pgReply", wishes: "pgWishes" };
let book = null, pages = [], cur = 0, busy = false;

/** The invitation's own colours, made readable, for the pages and the bar. */
function palette() {
  const s = cleanStyle(ctx.inv().style), bg = s.bg, ink = fixColor(s.ink, bg, 7);
  const sunk = mix(bg, ink, 0.06);
  const accent = fixColor(s.accent, [bg, sunk], 4.5), soft = mix(bg, accent, 0.12);
  const onAccent = fixColor(bg, accent, 4.5);
  const fix = (c) => fixColor(c, [bg, mix(bg, c, 0.14)], 4.5);
  return {
    "--bg": bg, "--surface": bg, "--sunk": sunk, "--line": mix(bg, ink, 0.18), "--ctl-line": fixColor(mix(bg, ink, 0.45), bg, 3),
    "--fg": ink, "--muted": fixColor(mix(ink, bg, 0.3), [bg, sunk], 4.5), "--accent": accent, "--accent-ink": onAccent, "--accent-soft": soft,
    "--yes": fix("#1d6b45"), "--yes-soft": mix(bg, "#1d6b45", 0.14), "--no": fix("#9b3030"), "--no-soft": mix(bg, "#9b3030", 0.14),
    "--wait": fix("#76540f"), "--wait-soft": mix(bg, "#76540f", 0.14),
    "--pg-title": accent, "--pg-back": mix(mix(s.bg, s.accent, 0.3), "#000000", 0.5),
    ...partVars(s, bg, sunk),
  };
}
/** The fonts, colours and sizes the host set for each part (beside its words in Details), for the pages after the cover. */
const PAGE_PARTS = {
  when: ["--pg-wf", "--pg-wc", "--pg-ws", "whenFont", "whenColor"], where: ["--pg-vf", "--pg-vc", "--pg-vs", "whereFont", "whereColor"],
  dress: ["--pg-df", "--pg-dc", "--pg-ds", "dressFont", "dressColor"], extras: ["--pg-xf", "--pg-xc", "--pg-xs", "extrasFont", "extrasColor"]
};
function partVars(s, bg, sunk) {
  const out = {};
  for (const [k, [fv, cv, sv, font, color]] of Object.entries(PAGE_PARTS)) {
    out[fv] = s[font] ? FONTS[s[font]][1] : "";
    out[cv] = s[color] ? fixColor(partColor(s, color), [bg, sunk], 4.5) : "";
    out[sv] = String((s.parts[k]?.sz || 100) / 100);
  }
  out["--pg-xal"] = s.parts.extras?.al || "";
  return out;
}

/** The layouts guests can see. "card" is the plain page; the rest turn the parts into pages. */
export const LAYOUTS = ["flip", "slide", "stack", "stories", "scroll"];
let layout = "flip";
const paged = () => layout !== "scroll";

/** Turns the page into pages. `parts`: { card, details, schedule, photos, reply, wishes } → the element for each.
 *  `kind`: one of LAYOUTS. */
export function buildBook(parts, extras, kind = "flip") {
  layout = LAYOUTS.includes(kind) ? kind : "flip";
  document.body.classList.add("paged", "lay-" + layout);
  const main = document.querySelector(".gv");
  book = document.createElement("div");
  book.className = "book";
  book.innerHTML = `${layout === "stories" ? '<nav class="story-bar"></nav>' : ""}<div class="pages"></div>
    <button type="button" class="pg-arrow pg-prev" aria-keyshortcuts="ArrowLeft"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="vh"></span></button>
    <button type="button" class="pg-arrow pg-next" aria-keyshortcuts="ArrowRight"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="vh"></span></button>
    <p class="vh" id="pgLive" aria-live="polite"></p>`;
  const bar = document.createElement("nav");
  bar.className = "pg-bar";
  main.prepend(book);
  main.append(bar);
  const holder = book.querySelector(".pages");
  for (const [key, el] of Object.entries(parts)) {
    const pg = document.createElement("section");
    pg.className = "page"; pg.dataset.pg = key; pg.id = "pg-" + key;
    pg.setAttribute("aria-labelledby", "pgh-" + key);
    const head = key === "card" ? `<h2 class="vh" id="pgh-card" tabindex="-1"></h2>`
      : `<header class="pg-head"><h2 id="pgh-${key}" tabindex="-1"></h2></header>`;
    pg.innerHTML = `<div class="pg-inner">${head}</div>`;
    const inner = pg.querySelector(".pg-inner");
    if (key === "card") extras.top.forEach((x) => inner.append(x));
    inner.append(el);
    if (key === "card") inner.insertAdjacentHTML("beforeend", `<div class="pg-foot"><button type="button" class="btn ghost sm pg-zoom" hidden></button>
      <p class="pg-hint" aria-hidden="true"><span class="pg-hand">${layout === "scroll" ? "👇" : "👆"}</span> <span class="pg-hint-t"></span></p></div>`);
    holder.append(pg);
  }
  pages = [...holder.children];
  pages.at(-1).querySelector(".pg-inner").append(extras.foot);
  applyPalette();
  relabel();
  applyFit();
  if (layout === "scroll") return setupScroll();

  book.querySelector(".pg-prev").onclick = () => go(cur - 1);
  book.querySelector(".pg-next").onclick = () => go(cur + 1);
  swipe(holder, (dir) => go(cur + dir));
  // stories: a tap on the left of the page goes back, anywhere else goes on (but not on buttons, links or fields)
  if (layout === "stories") holder.addEventListener("click", (e) => {
    if (e.target.closest("a,button,input,textarea,select,label,summary,[tabindex]:not([tabindex=\"-1\"]),.gal,.wishes,.timeline") || getSelection()?.toString()) return;
    const r = holder.getBoundingClientRect();
    go(cur + (e.clientX - r.left < r.width * 0.3 ? -1 : 1));
  });
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || document.body.classList.contains("env-lock")) return;
    if (e.target.closest?.("input,textarea,select,[contenteditable]") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
  });
  pages.forEach((p, i) => { p.hidden = i !== 0; p.inert = i !== 0; });
  if (layout === "stack") restack();
  pages[0].classList.add("on");
  // the cover shrinks a tall card to fit the screen; a button shows it full size
  book.querySelector(".pg-zoom").addEventListener("click", () => {
    fullSize = !fullSize; fitCover();
    if (!fullSize) pages[0].querySelector(".pg-inner").scrollTop = 0;
    book.querySelector(".pg-zoom").focus();
  });
  let t = 0;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { fitCover(); fitPage(pages[cur]); }, 120); });
  $("card").addEventListener("load", () => fitCover(), true);   // the photo arriving changes the height
  document.fonts?.ready.then(() => { fitCover(); fitPage(pages[cur]); });                // so do the card's fonts
  fitCover();
}

/* scroll: one long page; parts rise into view, and the bar follows where the guest is */
function setupScroll() {
  book.querySelectorAll(".pg-arrow").forEach((b) => b.remove());
  pages.forEach((p) => { p.hidden = false; p.inert = false; });
  if (reduceMotion || !("IntersectionObserver" in window)) pages.forEach((p) => p.classList.add("on"));
  else {
    const rise = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("on"); rise.unobserve(e.target); } }), { threshold: 0.12 });
    pages.forEach((p) => rise.observe(p));
  }
  // the part crossing the middle of the screen is the current one
  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) mark(pages.indexOf(e.target)); }), { rootMargin: "-45% 0px -50% 0px" });
    pages.forEach((p) => spy.observe(p));
  }
}
function mark(i) {
  cur = i;
  document.querySelectorAll(".pg-bar [data-go]").forEach((b, n) => (n === i ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  document.querySelectorAll(".story-bar [data-go]").forEach((b, n) => { b.classList.toggle("done", n < i); b.classList.toggle("now", n === i); n === i ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
}

/* stack: the next two pages peek out underneath the top one */
function restack() {
  pages.forEach((p, i) => {
    const depth = i - cur;
    p.dataset.depth = depth >= 0 && depth <= 2 ? String(depth) : "";
    if (depth > 0 && depth <= 2) { p.hidden = false; p.inert = true; p.setAttribute("aria-hidden", "true"); }
    else p.removeAttribute("aria-hidden");
    if (depth > 2) p.hidden = true;
  });
}

function applyPalette() {
  applyLooks();
  applyTrim();
  const p = palette();
  for (const el of [book, document.querySelector(".pg-bar"), $("langSw")]) for (const [k, v] of Object.entries(p)) el?.style.setProperty(k, v);
  document.body.style.setProperty("--pg-back", p["--pg-back"]);
}
/** The template, lightly, on every page: a fine line round the page (double for double-bordered templates),
 *  a thin band of its border pattern at the top and bottom, and its ornament under each title. */
function applyTrim() {
  const st = ctx.inv().style, s = cleanStyle(st), band = pageBandCSS(st);
  book.dataset.frame = s.frame;
  // the card's finish (cartoon, realistic, ultra-realistic) applies to the page decorations too
  book.classList.remove("fin-cartoon", "fin-realistic", "fin-ultra"); book.classList.add("fin-" + s.finish);
  book.style.setProperty("--fin-line", finishLine(st));
  book.style.setProperty("--pg-trim", `rgba(${hexRgb(s.accent)},.32)`);
  book.querySelectorAll(".pg-band").forEach((x) => x.remove());
  if (band) for (const p of pages)   // every page, the cover behind the card included
    p.insertAdjacentHTML("afterbegin", `<i class="pg-band top" aria-hidden="true" style="background:${band}"></i><i class="pg-band bottom" aria-hidden="true" style="background:${band}"></i>`);
  const orn = pageOrnamentHTML(st);
  book.querySelectorAll(".pg-head").forEach((h) => { h.querySelector(".pg-orn")?.remove(); if (orn) h.insertAdjacentHTML("beforeend", orn); });
}
/** Each page's own background picture and decoration, from the editor's "On the pages" section. */
function applyLooks() {
  const d = cleanDetails(ctx.inv().details), s = cleanStyle(ctx.inv().style), bg = s.bg;
  // the card's background style (paper, linen, gradient, old map…) runs through every page
  const tex = s.texture === "none" ? "" : textureCSS(s) + ",";
  for (const p of pages) {
    const look = d.pages[p.dataset.pg] || {};
    p.querySelector(":scope > .pg-decos")?.remove();
    if (look.bg) {
      // the picture shows through a veil of the page's own colour, so the words stay readable
      const veil = `rgba(${hexRgb(bg)},${(1 - look.show / 100).toFixed(2)})`;
      p.style.background = `${tex}linear-gradient(${veil},${veil}),url("${photoUrl({ path: look.bg })}") center/cover`;
    } else p.style.background = tex ? `${tex}${bg}` : "";
    // decorations stay put on the page while its words scroll underneath
    if (look.decos?.length) p.insertAdjacentHTML("afterbegin", decosHTML(look.decos));
  }
}
/** The decorations on a page, placed where the host put them. (Also used by the editor's page designer.) */
export function decosHTML(decos) {
  return `<div class="pg-decos" aria-hidden="true">${decos.map((o) => `<img class="pg-deco" alt="" src="${stickerImage(o.key).replace(/^url\('|'\)$/g, "")}"
    style="left:${o.x}%;top:${o.y}%;width:${o.w}%;transform:translate(-50%,-50%) rotate(${o.r}deg)${o.flip ? " scaleX(-1)" : ""}">`).join("")}</div>`;
}
let fullSize = false;
/** Shrinks the card on the cover so all of it shows without scrolling (unless the guest asked for full size).
 *  It's scaled as a picture, and the space it no longer needs is taken back, so the page fits exactly. */
export function fitCover() {
  if (!book || !paged()) return;
  const page = pages[0], card = $("card"), btn = book.querySelector(".pg-zoom");
  const wasHidden = page.hidden; page.hidden = false;      // measure even while another page is showing
  card.style.transform = ""; card.style.marginBottom = "";
  btn.hidden = false;                                       // measure with room for the button underneath
  btn.textContent = fullSize ? w("fitBack") : w("fitFull");
  const inner = page.querySelector(".pg-inner"), over = inner.scrollHeight - inner.clientHeight, h = card.offsetHeight;
  const fit = over > 2 && h ? Math.max(0.45, (h - over - 2) / h) : 1;
  if (!fullSize && fit < 1) {
    card.style.transform = `scale(${fit.toFixed(4)})`;
    card.style.marginBottom = `${(-h * (1 - fit)).toFixed(1)}px`;
  }
  page.hidden = wasHidden;
  btn.hidden = fit >= 1;
}
const HINT = { flip: "swipe", slide: "swipe", stack: "swipe", stories: "hintTap", scroll: "hintScroll" };
/** Page titles and bar labels, in the page's current language. */
export function relabel() {
  if (!book) return;
  const bar = document.querySelector(".pg-bar");
  bar.setAttribute("aria-label", w("pages"));
  bar.innerHTML = pages.map((p, i) => {
    const k = p.dataset.pg;
    return `<button type="button" data-go="${i}"${i === cur ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span>${esc(w(LABEL[k]))}</span></button>`;
  }).join("");
  const sb = book.querySelector(".story-bar");
  if (sb) {
    sb.setAttribute("aria-label", w("pages"));
    sb.innerHTML = pages.map((p, i) => `<button type="button" data-go="${i}"><span class="vh">${esc(w(LABEL[p.dataset.pg]))}</span></button>`).join("");
  }
  book.parentElement.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(+b.dataset.go)));
  mark(cur);
  pages.forEach((p) => { const k = p.dataset.pg; p.querySelector("h2").textContent = w(LABEL[k]); });
  const hint = book.querySelector(".pg-hint-t"); if (hint) hint.textContent = w(HINT[layout]);
  fitCover();
  if (paged()) {
    book.querySelector(".pg-prev .vh").textContent = w("prev");
    book.querySelector(".pg-next .vh").textContent = w("next");
    arrows();
  }
}
function arrows() {
  book.querySelector(".pg-prev").hidden = cur === 0;
  book.querySelector(".pg-next").hidden = cur === pages.length - 1;
}
// how each layout moves: [the page leaving, the page arriving] going forwards and backwards; "" = stays put
const MOVES = {
  flip: { fwd: ["turn-out", "under"], back: ["under", "turn-in"], watch: { fwd: "from", back: "to" } },
  slide: { fwd: ["sl-out-l", "sl-in-r"], back: ["sl-out-r", "sl-in-l"], watch: { fwd: "to", back: "to" } },
  stack: { fwd: ["st-away", ""], back: ["", "st-back"], watch: { fwd: "from", back: "to" } },
  stories: { fwd: ["", "story-in"], back: ["", "story-in"], watch: { fwd: "to", back: "to" } },
};
const ALL_MOVES = ["turn-out", "turn-in", "under", "sl-out-l", "sl-in-r", "sl-out-r", "sl-in-l", "st-away", "st-back", "story-in", "fade-out"];
/** Goes to a page by its number or its key ("reply", "wishes"…). */
export function go(i, { focus = true } = {}) {
  if (!book) return false;
  if (typeof i === "string") i = pages.findIndex((p) => p.dataset.pg === i);
  if (i < 0 || i >= pages.length || i === cur || busy) return false;
  const to = pages[i];
  if (!paged()) {
    to.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    mark(i);
    if (focus) to.querySelector("h2")?.focus({ preventScroll: true });
    return true;
  }
  const from = pages[cur], fwd = i > cur;
  cur = i;
  to.hidden = false; to.inert = false; to.removeAttribute("aria-hidden"); to.querySelector(".pg-inner").scrollTop = 0;
  from.inert = true;
  mark(i);
  $("pgLive").textContent = `${w(LABEL[to.dataset.pg])}. ${w("pageOf", i + 1, pages.length)}`;
  arrows();
  let done = false, timer = 0;
  const finish = () => {
    if (done) return; done = true; clearTimeout(timer);
    from.hidden = true; from.classList.remove("on");
    for (const p of [from, to]) p.classList.remove(...ALL_MOVES);
    if (layout === "stack") restack();
    busy = false;
  };
  to.classList.add("on");
  fitPage(to);
  if (focus) to.querySelector("h2")?.focus({ preventScroll: true });
  if (layout === "stack") { restackDuring(i, fwd, from); }
  if (reduceMotion) { from.classList.add("fade-out"); setTimeout(finish, 160); return true; }
  busy = true;
  const m = MOVES[layout], [a, b] = fwd ? m.fwd : m.back;
  if (a) from.classList.add(a);
  if (b) to.classList.add(b);
  const moving = m.watch[fwd ? "fwd" : "back"] === "from" ? from : to;
  // only the page's own movement counts, not the things inside it drifting into place
  const onEnd = (e) => { if (e.target === moving && !e.pseudoElement) { moving.removeEventListener("animationend", onEnd); finish(); } };
  moving.addEventListener("animationend", onEnd);
  timer = setTimeout(() => { moving.removeEventListener("animationend", onEnd); finish(); }, 1200);   // in case the animation never reports back
  return true;
}
// stack: while the top page flies away (or back), the pages underneath slide into their new places
function restackDuring(i, fwd, from) {
  pages.forEach((p, n) => {
    if (p === from && fwd) return;          // flying away on top
    const depth = n - i;
    if (depth >= 0 && depth <= 2) { p.hidden = false; p.dataset.depth = String(depth); }
    else if (p !== from) p.dataset.depth = "";
  });
  if (!fwd) from.dataset.depth = "1";
}
export const flipping = () => !!book;
/** After the invitation changes (in the editor's live preview): colours, labels and the cover's fit. */
export function refreshBook() { if (!book) return; applyPalette(); relabel(); applyFit(); }

/* ---------- where the words sit on each page: top, middle, or enlarged to fill it ---------- */
const FITS = ["top", "middle", "fit"];
function applyFit() {
  const f = cleanDetails(ctx.inv().details).pageFit;
  document.body.classList.remove(...FITS.map((x) => "pf-" + x));
  document.body.classList.add("pf-" + f);
  pages.forEach((p) => fitPage(p));
}
/** "Fill the page": the details and the schedule grow until they fill the page (or shrink a little so they fit without scrolling). */
const FILL = ["details", "schedule"];
function fitPage(p) {
  if (!p || p.dataset.pg === "card" || !paged()) return;
  const body = p.querySelector(".pg-inner > .details, .pg-inner > .g-sec"), inner = p.querySelector(".pg-inner");
  if (!body) return;
  body.style.zoom = "";
  if (!document.body.classList.contains("pf-fit") || !FILL.includes(p.dataset.pg) || p.hidden || !inner.clientHeight) return;
  // find the biggest size that still fits, between 80% and 135%
  const fits = (z) => { body.style.zoom = z; return inner.scrollHeight <= inner.clientHeight + 1; };
  let lo = 0.8, hi = 1.35;
  if (fits(hi)) return;
  if (!fits(lo)) { body.style.zoom = ""; return; }   // too much to fit at all: normal size, and the page scrolls
  for (let n = 0; n < 7; n++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
  body.style.zoom = lo.toFixed(3);
}

/* ---------- the editor decorating a page: its stickers are dragged on a layer over this preview ----------
   While a page is being decorated, its own decorations are hidden here (the editor draws them on top) and
   where that page is on the screen is sent to the editor whenever it moves or changes size. */
let editing = "", lastRect = "", rectTimer = 0;
export function editPage(key) {
  editing = key || "";
  for (const p of pages) p.classList.toggle("editing", !!editing && p.dataset.pg === editing);
  clearInterval(rectTimer); lastRect = "";
  if (editing) { reportRect(); rectTimer = setInterval(reportRect, 150); }
  else window.parent.postMessage({ type: "jemput:rect", page: "", rect: null }, location.origin);
}
function reportRect() {
  const p = pages.find((x) => x.dataset.pg === editing);
  const r = p && !p.hidden && (paged() ? p.classList.contains("on") : true) ? p.getBoundingClientRect() : null;
  const rect = r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  const sig = JSON.stringify(rect);
  if (sig === lastRect) return;
  lastRect = sig;
  window.parent.postMessage({ type: "jemput:rect", page: editing, rect }, location.origin);
}