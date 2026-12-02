// The guest page's extra parts: a countdown, the schedule, a photo gallery and the wishes wall,
// and the "flip" view, where the invitation becomes pages guests turn like a booklet.
import { sb, $ } from "./sb.js";
import { esc, cleanDetails, cleanStyle, photoUrl, startsAt, translated, mix, fixColor, countdownOn } from "./card.js";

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
  host.append(box);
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
  const rows = d.extras.filter((x) => x.text.trim() || x.time.trim());
  el.hidden = !rows.length;
  if (!rows.length) return false;
  const text = (x) => (second ? translated(x.text, x.tr, d).text : x.text);
  el.innerHTML = `<ol class="timeline">${rows.map((x) => `<li class="rv">${x.time.trim() ? `<span class="tl-time">${esc(x.time)}</span>` : ""}<span class="tl-text">${esc(text(x))}</span></li>`).join("")}</ol>`;
  return true;
}

/* ---------- photos: a grid, and a viewer to see them bigger ---------- */
export function renderGallery(el) {
  const d = cleanDetails(ctx.inv().details), list = d.gallery;
  el.hidden = !list.length;
  if (!list.length) return false;
  el.innerHTML = `<h2 class="g-h">${esc(w("pgPhotos"))}</h2><p class="sub g-sub">${esc(w("morePhotos"))}</p>
    <ul class="gal">${list.map((p, i) => `<li class="rv"><button type="button" class="gal-btn" data-ph="${i}" aria-label="${esc(w("photoOf", i + 1, list.length))}">
      <img src="${esc(photoUrl(p))}" alt="" loading="lazy" decoding="async" style="aspect-ratio:1/${p.ar.toFixed(3)}"></button></li>`).join("")}</ul>`;
  el.querySelectorAll("[data-ph]").forEach((b) => b.addEventListener("click", () => openViewer(+b.dataset.ph, b)));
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
    if (!name) { err.textContent = w("errName"); err.hidden = false; $("wName").focus(); return; }
    if (!msg) { err.textContent = w("wishMsg"); err.hidden = false; $("wMsg").focus(); return; }
    if (ctx.preview || !link) return;
    $("wSend").disabled = true;
    const { data, error } = await sb.rpc("submit_wish", { p_kind: link.kind, p_token: link.token, p_name: name, p_message: msg });
    $("wSend").disabled = false;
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
    if (e.pointerType === "mouse" || e.target.closest("input,textarea,select,[contenteditable]")) return;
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
  };
}

/** Turns the page into a booklet. `parts`: { card, details, schedule, photos, reply, wishes } → the element for each (or null). */
export function buildBook(parts, extras) {
  document.body.classList.add("flip");
  const main = document.querySelector(".gv");
  book = document.createElement("div");
  book.className = "book";
  book.innerHTML = `<div class="pages"></div>
    <button type="button" class="pg-arrow pg-prev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="vh"></span></button>
    <button type="button" class="pg-arrow pg-next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="vh"></span></button>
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
    if (key === "card") inner.insertAdjacentHTML("beforeend", `<p class="pg-hint" aria-hidden="true"><span class="pg-hand">👆</span> <span class="pg-hint-t"></span></p>`);
    holder.append(pg);
  }
  pages = [...holder.children];
  pages.at(-1).querySelector(".pg-inner").append(extras.foot);
  applyPalette();
  book.querySelector(".pg-prev").onclick = () => go(cur - 1);
  book.querySelector(".pg-next").onclick = () => go(cur + 1);
  swipe(holder, (dir) => go(cur + dir));
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || document.body.classList.contains("env-lock")) return;
    if (e.target.closest?.("input,textarea,select,[contenteditable]") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
  });
  pages.forEach((p, i) => { p.hidden = i !== 0; p.inert = i !== 0; });
  relabel();
  pages[0].classList.add("on");
}
function applyPalette() {
  const p = palette();
  for (const el of [book, document.querySelector(".pg-bar"), $("langSw")]) for (const [k, v] of Object.entries(p)) el?.style.setProperty(k, v);
  document.body.style.setProperty("--pg-back", p["--pg-back"]);
}
/** Page titles and bar labels, in the page's current language. */
export function relabel() {
  if (!book) return;
  const bar = document.querySelector(".pg-bar");
  bar.setAttribute("aria-label", w("pages"));
  bar.innerHTML = pages.map((p, i) => {
    const k = p.dataset.pg;
    return `<button type="button" data-go="${i}"${i === cur ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span>${esc(w(LABEL[k]))}</span></button>`;
  }).join("");
  bar.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(+b.dataset.go)));
  pages.forEach((p) => { const k = p.dataset.pg; p.querySelector("h2").textContent = w(LABEL[k]); });
  const hint = book.querySelector(".pg-hint-t"); if (hint) hint.textContent = w("swipe");
  book.querySelector(".pg-prev .vh").textContent = w("prev");
  book.querySelector(".pg-next .vh").textContent = w("next");
  arrows();
}
function arrows() {
  book.querySelector(".pg-prev").hidden = cur === 0;
  book.querySelector(".pg-next").hidden = cur === pages.length - 1;
}
/** Turns to a page by its number or its key ("reply", "wishes"…). */
export function go(i, { focus = true } = {}) {
  if (!book) return false;
  if (typeof i === "string") i = pages.findIndex((p) => p.dataset.pg === i);
  if (i < 0 || i >= pages.length || i === cur || busy) return false;
  const from = pages[cur], to = pages[i], fwd = i > cur;
  cur = i;
  to.hidden = false; to.inert = false; to.scrollTop = 0;
  from.inert = true;
  document.querySelectorAll(".pg-bar [data-go]").forEach((b, n) => (n === i ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("pgLive").textContent = `${w(LABEL[to.dataset.pg])}. ${w("pageOf", i + 1, pages.length)}`;
  arrows();
  let done = false, timer = 0;
  const finish = () => {
    if (done) return; done = true; clearTimeout(timer);
    from.hidden = true; from.classList.remove("on", "turn-out", "turn-in", "under"); to.classList.remove("turn-out", "turn-in", "under");
    busy = false;
  };
  to.classList.add("on");
  if (focus) to.querySelector("h2")?.focus({ preventScroll: true });
  if (reduceMotion) { from.classList.add("fade-out"); setTimeout(() => { from.classList.remove("fade-out"); finish(); }, 160); return true; }
  busy = true;
  // forwards: the current page turns away over the next one; backwards: the earlier page turns back over this one
  const moving = fwd ? from : to;
  (fwd ? to : from).classList.add("under");
  moving.classList.add(fwd ? "turn-out" : "turn-in");
  // only the page's own turn counts, not the things inside it drifting into place
  const onEnd = (e) => { if (e.target === moving && !e.pseudoElement) { moving.removeEventListener("animationend", onEnd); finish(); } };
  moving.addEventListener("animationend", onEnd);
  timer = setTimeout(() => { moving.removeEventListener("animationend", onEnd); finish(); }, 1200);   // in case the animation never reports back
  return true;
}
export const flipping = () => !!book;
