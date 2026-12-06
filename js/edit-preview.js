// Editor: the live guest-page preview. The real guest page runs in a phone-sized frame ("invite.html#embed"),
// and is sent the invitation as it's edited, so the chosen layout (flip, stack, stories…) can be tried right here.
import { $ } from "./sb.js";
import { cleanDetails } from "./card.js";

let ctx = null, mode = "card", ready = false, timer = 0;
const PHONE = { w: 390, h: 800 };
const SAMPLE_WISHES = [
  { name: "Aisyah", message: "Congratulations to you both! So happy for you." },
  { name: "Farid", message: "Semoga berbahagia hingga ke Jannah." },
];

/** ctx: { inv, guestName() → a name for the preview, wishes() → the real wishes, if any } */
export function setupGuestPreview(c) {
  ctx = c;
  document.querySelectorAll("[data-pvmode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.pvmode, true)));
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== $("pvGuestFrame").contentWindow) return;
    if (e.data?.type === "jemput:ready") { ready = true; send(); turnTo(); if (editing) post({ type: "jemput:edit", page: editing }); }
    if (e.data?.type === "jemput:rect") { rect = e.data.page && e.data.page === editing ? e.data.rect : null; placeLayer(); }
  });
  new ResizeObserver(fit).observe($("pvGuest"));
  addEventListener("resize", fit);
  return { setMode, update };
}

/** "card": the card on its own, which can be edited by hand; "guest": the whole guest page, as guests see it. */
export function setMode(m, focus = false) {
  mode = m === "guest" ? "guest" : "card";
  document.querySelectorAll("[data-pvmode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pvmode === mode)));
  $("pvFrame").hidden = mode === "guest";
  placeLayer();
  $("pvGuest").hidden = mode !== "guest";
  document.querySelectorAll(".pv-card-only").forEach((el) => (el.hidden = mode === "guest"));
  if (mode === "guest") {
    const f = $("pvGuestFrame");
    if (!f.getAttribute("src")) { ready = false; f.src = "invite.html#embed"; }
    else send();
    fit();
  }
  if (focus) document.querySelector(`[data-pvmode="${mode}"]`)?.focus();
}

/** Shows one page of the guest page (when that page's look is being changed). */
let pendingPage = "";
export function goPage(page) {
  pendingPage = page;
  if (mode !== "guest") setMode("guest");   // changing a page's look: show the pages
  if (ready) turnTo();
}
function turnTo() {
  const f = $("pvGuestFrame"), page = pendingPage;
  if (!page || !f.contentWindow) return;
  setTimeout(() => f.contentWindow.postMessage({ type: "jemput:go", page }, location.origin), 300);
}
/* ---------- decorating a page right on the preview ----------
   The page's stickers are drawn on a layer (#pvDecos) lined up exactly over that page in the phone, so they can
   be dragged where they'll really be. The preview tells us where the page is whenever it moves. */
let editing = "", rect = null;
const post = (m) => { if (ready) $("pvGuestFrame").contentWindow?.postMessage(m, location.origin); };
/** Which page is being decorated ("" for none). The layer shows while that page is in view. */
export function editPage(page) {
  if (page === editing) return;
  editing = page || ""; rect = null; placeLayer();
  post({ type: "jemput:edit", page: editing });
}
function placeLayer() {
  const layer = $("pvDecos"); if (!layer) return;
  const f = $("pvGuestFrame"), ph = $("pvPhone");
  if (!editing || !rect || mode !== "guest") { layer.hidden = true; return; }
  const fr = f.getBoundingClientRect(), pr = ph.getBoundingClientRect(), s = fr.width / PHONE.w;
  layer.hidden = false;
  layer.style.left = (fr.left - pr.left + rect.x * s) + "px";
  layer.style.top = (fr.top - pr.top + rect.y * s) + "px";
  layer.style.width = rect.w * s + "px";
  layer.style.height = rect.h * s + "px";
}
/** Plays the opening again in the preview (once it's loaded). */
export function replayOpening() {
  const f = $("pvGuestFrame");
  if (!ready) { setTimeout(replayOpening, 300); return; }
  f.contentWindow?.postMessage({ type: "jemput:replay" }, location.origin);
}
/** Sends the latest changes (a moment after typing stops). */
export function update() {
  if (mode !== "guest" || !ready) return;
  clearTimeout(timer);
  timer = setTimeout(send, 250);
}
function send() {
  const f = $("pvGuestFrame"); if (!ready || !f.contentWindow) return;
  const inv = ctx.inv, d = cleanDetails(inv.details);
  const real = ctx.wishes().filter((x) => !x.hidden).map((x) => ({ name: x.name, message: x.message }));
  f.contentWindow.postMessage({
    type: "jemput:show",
    inv: { template: inv.template, details: inv.details, style: inv.style, photo: inv.photo },
    guest: ctx.guestName(), wishes: d.wishes === "1" ? (real.length ? real : SAMPLE_WISHES) : [],
  }, location.origin);
}

/** Scales the phone to fit the space beside (or above) the form. */
function fit() {
  const box = $("pvGuest"); if (box.hidden) return;
  // on phones the preview is pinned above the form, so it stays short
  const small = matchMedia("(max-width: 880px)").matches;
  const availW = box.clientWidth, availH = small ? Math.min(innerHeight * 0.34, 300) : Math.max(320, Math.min(innerHeight * 0.78, 860));
  const s = Math.min(1, availW / (PHONE.w + 16), availH / (PHONE.h + 16));
  const phone = $("pvPhone");
  phone.style.width = Math.round((PHONE.w + 16) * s) + "px";
  phone.style.height = Math.round((PHONE.h + 16) * s) + "px";
  $("pvGuestFrame").style.transform = `scale(${s.toFixed(4)})`;
  placeLayer();
}