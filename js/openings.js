// The opening a guest sees before the invitation: something to tap that opens out into the card.
//  envelope  — the wax seal cracks, the flap lifts, the card rises out folded in half, the envelope drops away
//              and the card unfolds into place
//  gatefold  — two doors meet in the middle over a medallion; they swing open onto the invitation
//  booklet   — a greeting card's front cover, which opens like a book
//  scroll    — a rolled scroll with a ribbon; the rolls part and the invitation unrolls between them
//  curtains  — stage curtains with a pelmet; they draw back to the sides
//  ribbon    — a wrapped cover tied with a ribbon and bow; the bow pops, the ribbon slips off, the cover lifts away
// Each one finishes exactly where the real card sits on the page, then fades away, so the hand-over is seamless.
// Guests who prefer less motion get the same choice to tap, then the invitation straight away.
import { esc, mix, textureCSS, cleanStyle, FONTS, contrast } from "./card.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A copy of the card to animate (the real one waits underneath). */
function cardCopy(cardEl, width) {
  const src = cardEl.querySelector(".card") || cardEl;
  const c = src.cloneNode(true);
  c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
  c.style.width = width + "px"; c.style.maxWidth = "none"; c.style.margin = "0";
  c.classList.add("op-copy");
  return c;
}
/** Where the real card is on the screen (the overlay's animations end there). */
function cardRect(cardEl) {
  const r = (cardEl.querySelector(".card") || cardEl).getBoundingClientRect();
  // a card taller than the screen: aim for the part that shows
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}
function vars(st) {
  const s = cleanStyle(st), nf = FONTS[s.nameFont];
  // the "table" the envelope lies on: darker than a light card, lighter than a dark one, so the envelope stands out
  const light = contrast(s.bg, "#000000") > contrast(s.bg, "#ffffff");
  const table = light ? mix(s.bg, "#3a2e22", 0.55) : mix(s.bg, "#f4efe6", 0.78);
  const tableInk = contrast(table, "#ffffff") > contrast(table, "#1d1a16") ? "#ffffff" : "#1d1a16";
  return `--op-table:${table};--op-table-edge:${mix(table, "#000000", light ? 0.35 : 0.12)};--op-table-ink:${tableInk};--op-inside:${mix(s.bg, "#000000", 0.18)};--op-bg:${s.bg};--op-ink:${s.ink};--op-acc:${s.accent};--op-a:${s.frameA};--op-b:${s.frameB};`
    + `--op-dark:${mix(s.bg, "#000000", 0.28)};--op-deep:${mix(s.accent, "#000000", 0.35)};--op-soft:${mix(s.bg, s.accent, 0.12)};`
    + `--op-tex:${textureCSS(s)};--op-nf:${nf[1]};--op-nfs:${nf[2] || "normal"}`;
}

/* ---------- what each opening looks like before it's tapped ---------- */
const SEAL = (ini) => `<span class="op-seal" aria-hidden="true"><i class="sl"></i><i class="sr"></i><b>${esc(ini)}</b></span>`;
const COVER = (o) => `<span class="op-cover-face"><span class="op-cover-k">${esc(o.kicker)}</span><span class="op-mono">${esc(o.initials)}</span>
  ${o.names ? `<span class="op-cover-n">${esc(o.names)}</span>` : ""}${o.forName ? `<span class="op-cover-for">${esc(o.forName)}</span>` : ""}</span>`;
const BUILD = {
  envelope: (o) => `<button type="button" class="op-tap op-env" aria-label="${esc(o.label)}">
      <span class="oe-back"><span class="oe-liner"></span></span>
      <span class="oe-card"></span>
      <span class="oe-pocket"><span class="oe-l"></span><span class="oe-r"></span><span class="oe-b"></span></span>
      <span class="oe-flap"><span class="oe-flap-out"></span></span>
      ${SEAL(o.initials)}
    </button>`,
  gatefold: (o) => `<button type="button" class="op-tap op-gate" aria-label="${esc(o.label)}">
      <span class="og-door og-l"><span class="og-panel"></span><span class="og-edge"></span></span>
      <span class="og-door og-r"><span class="og-panel"></span><span class="og-edge"></span></span>
      <span class="og-medal" aria-hidden="true"><b>${esc(o.initials)}</b></span>
    </button>`,
  booklet: (o) => `<button type="button" class="op-tap op-book" aria-label="${esc(o.label)}">
      <span class="ob-cover"><span class="ob-front">${COVER(o)}</span><span class="ob-inside"></span></span>
    </button>`,
  scroll: (o) => `<button type="button" class="op-tap op-scroll" aria-label="${esc(o.label)}">
      <span class="os-sheet"></span>
      <span class="os-roll os-top"><i></i></span><span class="os-roll os-bot"><i></i></span>
      <span class="os-tie" aria-hidden="true"><b>${esc(o.initials)}</b></span>
    </button>`,
  curtains: (o) => `<button type="button" class="op-tap op-curt" aria-label="${esc(o.label)}">
      <span class="oc-drape oc-l"></span><span class="oc-drape oc-r"></span>
      <span class="oc-pelmet"></span>
      <span class="oc-tag" aria-hidden="true"><span class="op-mono">${esc(o.initials)}</span></span>
    </button>`,
  ribbon: (o) => `<button type="button" class="op-tap op-rib" aria-label="${esc(o.label)}">
      <span class="or-cover">${COVER(o)}</span>
      <span class="or-band or-v"><i></i><i></i></span><span class="or-band or-h"><i></i><i></i></span>
      <span class="or-bow" aria-hidden="true"><i class="lp l"></i><i class="lp r"></i><i class="tl l"></i><i class="tl r"></i><b></b></span>
    </button>`,
};
/** Openings that cover the whole screen (the page shows through as they open) vs. ones that sit where the card is. */
const FULL = new Set(["gatefold", "curtains"]), ON_CARD = new Set(["booklet", "scroll", "ribbon"]);

/* ---------- what happens when it's tapped ---------- */
const RUN = {
  async envelope(ov, o) {
    const env = ov.querySelector(".op-env"), slot = ov.querySelector(".oe-card");
    // the card, folded in half, tucked in the envelope
    const E = env.getBoundingClientRect(), aspect = o.target.height / o.target.width;
    const cw = Math.min(E.width * 0.86, (E.height * 0.92 * 2) / aspect), ch = cw * aspect;
    slot.style.cssText = `width:${cw}px;height:${ch}px;left:${(E.width - cw) / 2}px;bottom:${E.height * 0.05 - ch / 2}px`;
    slot.innerHTML = `<span class="oe-half oe-top"></span><span class="oe-half oe-bot"><span class="oe-face"></span><span class="oe-backface"></span></span><span class="oe-crease"></span>`;
    slot.querySelector(".oe-top").append(cardCopy(o.card, cw));
    slot.querySelector(".oe-face").append(cardCopy(o.card, cw));
    await frame();
    ov.classList.add("s1");          // the seal cracks
    await wait(320);
    ov.classList.add("s2");          // the flap lifts
    await wait(620);
    slot.style.setProperty("--rise", `${-(ch / 2) * 0.9}px`);
    ov.classList.add("s3");          // the card rises out of the pocket
    await wait(850);
    // the card leaves the envelope and flies to where the real card is, while the envelope drops away
    const from = slot.getBoundingClientRect();
    ov.append(slot);
    slot.style.cssText = `position:fixed;left:${from.left}px;top:${from.top}px;width:${cw}px;height:${ch}px;bottom:auto;transform-origin:0 0`;
    await frame();
    const k = o.target.width / cw;
    ov.classList.add("s4");
    slot.style.transform = `translate(${o.target.left - from.left}px,${o.target.top - from.top}px) scale(${k})`;
    await wait(700);
    ov.classList.add("s5");          // and unfolds
    await wait(750);
  },
  async gatefold(ov) { ov.classList.add("s1"); await wait(250); ov.classList.add("s2"); await wait(1300); },
  async booklet(ov) { ov.classList.add("s1"); await wait(1250); },
  async scroll(ov, o) {
    const sheet = ov.querySelector(".os-sheet");
    sheet.append(cardCopy(o.card, o.target.width));
    ov.classList.add("s1"); await wait(300);
    ov.classList.add("s2"); await wait(1400);
  },
  async curtains(ov) { ov.classList.add("s1"); await wait(1500); },
  async ribbon(ov) {
    ov.classList.add("s1"); await wait(450);    // the bow pops
    ov.classList.add("s2"); await wait(600);    // the ribbon slips off
    ov.classList.add("s3"); await wait(900);    // the cover lifts away
  },
};

/**
 * Shows an opening and waits for the guest to tap it. Resolves once the invitation is showing.
 * o: { card (the #card element), style, initials, names, kicker, forName, hint, label, onTap() }
 */
export async function playOpening(kind, o) {
  if (!BUILD[kind]) return;
  scrollTo(0, 0);
  await frame();
  const ov = document.createElement("div");
  ov.className = `op-overlay op-${kind}${FULL.has(kind) ? " op-full" : ""}${ON_CARD.has(kind) ? " op-oncard" : ""}`;
  ov.style.cssText = vars(o.style);
  ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", o.kicker);
  const target = cardRect(o.card);
  // openings that sit on the card take its exact place and size
  const place = ON_CARD.has(kind) ? `style="left:${target.left}px;top:${target.top}px;width:${target.width}px;height:${Math.min(target.height, innerHeight - target.top - 8)}px"` : "";
  ov.innerHTML = `<div class="op-stage" ${place}>${BUILD[kind]({ ...o, target })}</div>
    <div class="op-words"><p class="op-kicker">${esc(o.kicker)}</p>${o.forName ? `<p class="op-for">${esc(o.forName)}</p>` : ""}</div>
    <p class="op-hint">${esc(o.hint)}</p>`;
  document.body.append(ov); document.body.classList.add("env-lock");
  // while it's showing, the invitation behind can't be reached, so Tab goes straight to it
  const behind = [document.querySelector(".skip"), document.querySelector("main"), document.querySelector(".music-btn"), document.querySelector(".reply-fab")].filter(Boolean);
  behind.forEach((el) => (el.inert = true));
  const btn = ov.querySelector(".op-tap");
  // (not focused for them: a ring round it would spoil the look; the page behind is inert, so Tab reaches it first)
  await new Promise((r) => btn.addEventListener("click", r, { once: true }));
  o.onTap?.();
  btn.disabled = true; ov.classList.add("open");
  if (!reduce()) await RUN[kind](ov, { ...o, target });
  ov.classList.add("leaving");
  await wait(reduce() ? 0 : 450);
  ov.remove(); document.body.classList.remove("env-lock");
  behind.forEach((el) => (el.inert = false));
}
/** Takes an opening off the screen straight away (the editor's preview replays it). */
export function clearOpening() {
  document.querySelectorAll(".op-overlay").forEach((x) => x.remove());
  document.body.classList.remove("env-lock");
  document.querySelectorAll(".skip[inert], main[inert], .music-btn[inert], .reply-fab[inert]").forEach((el) => (el.inert = false));
}
