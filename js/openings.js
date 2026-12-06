// The opening a guest sees before the invitation: something to tap that opens out into the card.
//  envelope  — the wax seal cracks, the flap lifts, the card rises out folded in half, the envelope drops away
//              and the card unfolds into place
//  gatefold  — two doors meet in the middle over a medallion; they swing open onto the invitation
//  booklet   — a greeting card's front cover, which opens like a book
//  scroll    — a rolled scroll with a ribbon; the rolls part and the invitation unrolls between them
//  curtains  — stage curtains with a pelmet; they draw back to the sides
//  ribbon    — a cover wrapped with a satin sash tied in a bow; the bow unties, the sash slips off, the cover lifts away
// Each one finishes exactly where the real card sits on the page, then fades away, so the hand-over is seamless.
// Guests who prefer less motion get the same choice to tap, then the invitation straight away.
import { esc, mix, textureCSS, cleanStyle, FONTS, contrast, OPEN_BACKS, pageBandCSS, pageOrnamentHTML, hexRgb } from "./card.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A copy of the card to animate (the real one waits underneath). It's laid out at exactly the real card's size
 *  and only ever scaled, so when it lands it is pixel-for-pixel the card it hands over to. */
function cardCopy(cardEl) {
  const src = cardEl.querySelector(".card") || cardEl;
  const c = src.cloneNode(true);
  c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
  c.style.width = src.offsetWidth + "px"; c.style.maxWidth = "none"; c.style.margin = "0";
  c.classList.add("op-copy");
  return c;
}
/** The real card's own size on the page, before any scaling. */
const layoutSize = (cardEl) => { const src = cardEl.querySelector(".card") || cardEl; return { w: src.offsetWidth, h: src.offsetHeight }; };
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

/* ---------- what lies behind it ---------- */
const svgUrl = (svg) => `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')`;
/** The backdrop behind the envelope, scroll, greeting card or ribbon, as CSS. Its tones come from the card,
 *  pitched to set the card off: deeper behind a light card, lighter behind a dark one. Also used by the editor. */
export function backdropCSS(st, back = "soft", url = "") {
  const s = cleanStyle(st), light = contrast(s.bg, "#000000") > contrast(s.bg, "#ffffff");
  const vignette = "radial-gradient(ellipse 120% 95% at 50% 42%,transparent 45%,rgba(0,0,0,.42) 100%)";
  const grain = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`) + " 0 0/160px 160px";
  switch (back in OPEN_BACKS ? back : "soft") {
    case "picture":
      if (url) return `${vignette},linear-gradient(rgba(0,0,0,.12),rgba(0,0,0,.12)),url("${url}") center/cover no-repeat,${mix(s.bg, "#000000", 0.4)}`;
    // falls through without a picture
    case "soft": {
      const glow = light ? mix(s.accent, s.bg, 0.4) : mix(mix(s.bg, "#ffffff", 0.62), s.accent, 0.18);
      const mid = light ? mix(s.accent, "#000000", 0.25) : mix(s.bg, "#ffffff", 0.3);
      const edge = light ? mix(s.accent, "#000000", 0.62) : mix(s.bg, "#ffffff", 0.08);
      // a pool of light, a few soft out-of-focus lights, and fine grain
      const bokeh = [[18, 22, 9], [82, 16, 7], [12, 78, 11], [88, 72, 8], [64, 90, 6]]
        .map(([x, y, r]) => `radial-gradient(circle at ${x}% ${y}%,${mix(glow, "#ffffff", 0.35)}55 0,transparent ${r}%)`).join(",");
      return `${grain},${bokeh},radial-gradient(ellipse 70% 55% at 50% 40%,${glow} 0,transparent 75%),radial-gradient(ellipse 140% 110% at 50% 45%,${mid},${edge})`;
    }
    case "linen": {
      const base = mix("#efe7da", s.accent, 0.06), line = mix(base, "#5b4a33", 0.12);
      return `${vignette},repeating-linear-gradient(0deg,${line}55 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,${line}44 0 1px,transparent 1px 3px),${grain},radial-gradient(ellipse at 50% 35%,${mix(base, "#ffffff", 0.4)},${base})`;
    }
    case "velvet": {
      const deep = mix(light ? s.accent : s.bg, "#000000", light ? 0.62 : 0.35), sheen = mix(deep, "#ffffff", 0.16);
      return `${vignette},${grain},radial-gradient(ellipse 60% 45% at 50% 32%,${sheen},transparent 70%),linear-gradient(160deg,${mix(deep, "#ffffff", 0.06)},${deep} 55%,${mix(deep, "#000000", 0.3)})`;
    }
    case "marble": {
      // fine veins: only where the noise passes through the middle of its range, so they come out as thin lines
      const vein = (seed, freq, col, a) => svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><filter id="m" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="5" seed="${seed}"/><feColorMatrix values="0 0 0 0 ${col[0]}  0 0 0 0 ${col[1]}  0 0 0 0 ${col[2]}  1 0 0 0 0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 ${a} 0 0 0 0 0"/></feComponentTransfer></filter><rect width="100%" height="100%" filter="url(#m)"/></svg>`);
      return `radial-gradient(ellipse 120% 95% at 50% 42%,transparent 55%,rgba(0,0,0,.22) 100%),${vein(11, ".004 .009", [.42, .4, .38], .55)} center/800px 800px,${vein(4, ".009 .02", [.62, .55, .42], .35)} center/800px 800px,${grain},radial-gradient(ellipse at 40% 30%,#fdfcfa,#e9e5df)`;
    }
  }
  return "none";
}

/** The same light touch of the template the guest page's other pages have: a fine line round the edge (double for
 *  double borders), a thin band of the border pattern top and bottom, and the ornament in the middle. Used for the
 *  inside of the greeting card's cover and the back of the folded card in the envelope. */
function PAGE_TRIM(st) {
  const s = cleanStyle(st), band = pageBandCSS(st);
  return `<span class="op-trim${s.frame === "double" ? " dbl" : ""}" style="--op-trim:rgba(${hexRgb(s.accent)},.32)" aria-hidden="true">
    ${band ? `<i class="op-band top" style="background:${band}"></i><i class="op-band bottom" style="background:${band}"></i>` : ""}
    <span class="op-orn">${pageOrnamentHTML(st)}</span></span>`;
}

/* ---------- what each opening looks like before it's tapped ---------- */
const SEAL = (ini) => `<span class="op-seal" aria-hidden="true"><i class="sl"></i><i class="sr"></i><b>${esc(ini)}</b></span>`;
const COVER = (o) => `<span class="op-cover-face"><span class="op-mono">${esc(o.initials)}</span>
  ${o.names ? `<span class="op-cover-n">${esc(o.names)}</span>` : ""}</span>`;
/** A satin bow: two loops with their inner folds in shadow, a knot, and two tails cut in a V. */
const BOW = `<svg viewBox="0 0 200 150" class="bow-svg">
  <defs>
    <linearGradient id="bwL" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="bw-hi"/><stop offset=".45" class="bw-mid"/><stop offset="1" class="bw-lo"/></linearGradient>
    <linearGradient id="bwR" x1="1" y1="0" x2="0" y2="1"><stop offset="0" class="bw-hi"/><stop offset=".45" class="bw-mid"/><stop offset="1" class="bw-lo"/></linearGradient>
    <linearGradient id="bwT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="bw-lo"/><stop offset=".35" class="bw-mid"/><stop offset="1" class="bw-hi"/></linearGradient>
    <radialGradient id="bwK" cx=".4" cy=".35" r=".7"><stop offset="0" class="bw-hi"/><stop offset=".6" class="bw-mid"/><stop offset="1" class="bw-lo"/></radialGradient>
  </defs>
  <g class="bw-tail bw-tl"><path d="M95 78 C86 98 74 118 58 142 L71 136 L76 148 C90 124 100 102 104 80 Z" fill="url(#bwT)"/></g>
  <g class="bw-tail bw-tr"><path d="M105 78 C114 98 126 118 142 142 L129 136 L124 148 C110 124 100 102 96 80 Z" fill="url(#bwT)"/></g>
  <g class="bw-loop bw-ll">
    <path d="M100 72 C78 34 30 14 16 38 C4 60 34 88 100 76 Z" fill="url(#bwL)"/>
    <path d="M100 74 C80 56 46 44 34 54 C44 66 74 74 100 74 Z" class="bw-fold"/>
    <path d="M28 34 C40 24 60 28 76 40" class="bw-sheen"/>
  </g>
  <g class="bw-loop bw-lr">
    <path d="M100 72 C122 34 170 14 184 38 C196 60 166 88 100 76 Z" fill="url(#bwR)"/>
    <path d="M100 74 C120 56 154 44 166 54 C156 66 126 74 100 74 Z" class="bw-fold"/>
    <path d="M172 34 C160 24 140 28 124 40" class="bw-sheen"/>
  </g>
  <rect x="88" y="60" width="24" height="28" rx="9" fill="url(#bwK)" class="bw-knot"/>
  <path d="M93 66 C98 63 103 63 107 66" class="bw-sheen"/>
</svg>`;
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
      <span class="ob-cover"><span class="ob-front">${COVER(o)}</span><span class="ob-inside">${PAGE_TRIM(o.style)}</span></span>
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
      <span class="or-band or-h"><i></i><i></i></span>
      <span class="or-bow" aria-hidden="true">${BOW}</span>
    </button>`,
};
/** Openings that cover the whole screen (the page shows through as they open) vs. ones that sit where the card is. */
const FULL = new Set(["gatefold", "curtains"]), ON_CARD = new Set(["booklet", "scroll", "ribbon"]);

/* ---------- what happens when it's tapped ---------- */
const RUN = {
  async envelope(ov, o) {
    const env = ov.querySelector(".op-env"), slot = ov.querySelector(".oe-card");
    // the card, folded in half, tucked in the envelope
    const E = env.getBoundingClientRect(), L = layoutSize(o.card), aspect = L.h / L.w;
    const cw = Math.min(E.width * 0.86, (E.height * 0.92 * 2) / aspect), ch = cw * aspect;
    slot.style.cssText = `width:${cw}px;height:${ch}px;left:${(E.width - cw) / 2}px;bottom:${E.height * 0.05 - ch / 2}px`;
    // the card at its real size, shrunk to fit the envelope
    slot.innerHTML = `<span class="oe-scale" style="width:${L.w}px;height:${L.h}px;transform:scale(${cw / L.w})">
      <span class="oe-half oe-top"></span><span class="oe-half oe-bot"><span class="oe-face"></span><span class="oe-backface">${PAGE_TRIM(o.style)}</span></span><span class="oe-crease"></span></span>`;
    slot.querySelector(".oe-top").append(cardCopy(o.card));
    slot.querySelector(".oe-face").append(cardCopy(o.card));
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
  // the card moves aside to make room, its cover opens to show the inside, then it settles back into place
  async booklet(ov) {
    ov.classList.add("s1"); await wait(450);
    ov.classList.add("s2"); await wait(1350);
    ov.classList.add("s3"); await wait(750);
  },
  async scroll(ov, o) {
    const sheet = ov.querySelector(".os-sheet"), copy = cardCopy(o.card);
    copy.style.transform = `scale(${o.target.width / layoutSize(o.card).w})`; copy.style.transformOrigin = "0 0";
    sheet.append(copy);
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
  const place = ON_CARD.has(kind) ? `style="left:${target.left}px;top:${target.top}px;width:${target.width}px;height:${Math.min(target.height, innerHeight - target.top)}px"` : "";
  ov.style.setProperty("--op-back", backdropCSS(o.style, o.back, o.backUrl));
  ov.innerHTML = `<div class="op-stage" ${place}>${BUILD[kind]({ ...o, target })}</div>
    <p class="op-hint">${esc(o.hint)}</p>`;
  if (kind === "booklet" || kind === "ribbon") {
    const under = document.createElement("div"), copy = cardCopy(o.card);
    under.className = "op-under";
    under.style.cssText = `left:${target.left}px;top:${target.top}px;width:${target.width}px;height:${target.height}px`;
    copy.style.transform = `scale(${target.width / layoutSize(o.card).w})`; copy.style.transformOrigin = "0 0";
    under.append(copy); ov.prepend(under);
  }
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
  // the backdrop and everything but the card fade away; the copy of the card, lying exactly on the real one, stays,
  // so taking the overlay away at the end changes nothing you can see
  ov.classList.add("leaving");
  await wait(reduce() ? 0 : 650);
  ov.remove(); document.body.classList.remove("env-lock");
  behind.forEach((el) => (el.inert = false));
}
/** Takes an opening off the screen straight away (the editor's preview replays it). */
export function clearOpening() {
  document.querySelectorAll(".op-overlay").forEach((x) => x.remove());
  document.body.classList.remove("env-lock");
  document.querySelectorAll(".skip[inert], main[inert], .music-btn[inert], .reply-fab[inert]").forEach((el) => (el.inert = false));
}