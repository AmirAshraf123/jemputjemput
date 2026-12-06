// Details step: beside the words for each part of the card, an "Aa" button opens that part's font, colour,
// size and position, so the host can style it while typing. This is the only place these are set.
import { $ } from "./sb.js";
import { esc, cleanStyle, cleanDetails, SECTIONS, PART_ALIGNS, PART_SIZE, eventsOf } from "./card.js";

let ctx = null;
/** Where each part's button goes: the field (or row of fields) where its words are typed. */
const SPOTS = [
  { k: "names", at: () => $("name1").closest(".row") },
  { k: "headline", at: () => $("headline").closest("label") },
  { k: "message", at: () => $("message").closest("label") },
  { k: "divider", at: () => $("message").closest(".ps-field") || $("message").closest("label"), name: "Divider", after: true },
  { k: "when", at: () => $("start").closest(".row") },
  { k: "when", at: () => $("evList"), multi: true, name: "Events" },
  { k: "where", at: () => $("address").closest("label") },
  { k: "dress", at: () => $("dress").closest("label") },
  { k: "extras", at: () => $("schedLbl") },
];
const NAME = (k) => ({ divider: "the divider line", names: "the names", headline: "the heading", message: "the message", when: "the date and time", where: "the venue", dress: "the dress code", extras: "the schedule and notes" }[k]);
const ord = (n) => n + (["th", "st", "nd", "rd"][(n % 100 - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");

/** ctx: { inv, partUI, fontOptions(same), setOrder(order), afterStyle() } */
export function setupPartStyle(c) {
  ctx = c;
  SPOTS.forEach((spot, n) => {
    let el = spot.at(); if (!el) return;
    const { k } = spot, ui = ctx.partUI[k], id = `ps-${k}-${n}`;
    // the button sits beside the field; the panel opens underneath, across the whole width
    const wrap = document.createElement("div"); wrap.className = "ps-field" + (spot.multi ? " ps-multi" : "");
    if (spot.after) {   // a part with nothing to type (the divider): a labelled row of its own
      const row = document.createElement("p"); row.className = "ps-plain"; row.textContent = spot.name + " between the message and the date";
      (el.nextElementSibling?.classList.contains("ps-panel") ? el.nextElementSibling : el).after(wrap); wrap.append(row); el = row;
    } else { el.replaceWith(wrap); wrap.append(el); }
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "ps-btn"; btn.dataset.psFor = id;
    btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-controls", id);
    btn.setAttribute("aria-label", `${k === "divider" ? "Style" : "Font and position"} of ${spot.multi ? "the events" : NAME(k)}`);
    btn.innerHTML = `<span class="ps-aa" aria-hidden="true">Aa</span><span class="ps-lbl" aria-hidden="true">Style</span><i class="ps-dot" aria-hidden="true"></i>`;
    wrap.append(btn);
    // the names have their own size (in their extras below); a divider has no words to resize
    const sizeCtl = k === "names" || k === "divider" ? ""
      : `<label class="f ps-size"><span class="lab">Size <output data-ps-out="${k}"></output></span><input type="range" data-psz="${k}" min="${PART_SIZE.min}" max="${PART_SIZE.max}" step="5"></label>`;
    const panel = document.createElement("div");
    panel.className = "ps-panel"; panel.id = id; panel.hidden = true; panel.dataset.k = k;
    panel.setAttribute("role", "group"); panel.setAttribute("aria-label", `How ${spot.multi ? "the events look" : NAME(k) + " looks"} on the card`);
    panel.innerHTML = `
      <div class="ps-grid">
        ${ui.font ? `<label class="f">Font<select data-s="${ui.font}">${ctx.fontOptions(!ui.noSame)}</select></label>` : ""}
        <label class="f ps-color">Colour<input type="color" class="part-color" data-s="${ui.color}"${ui.follow ? ` data-follow="${ui.follow}"` : ""}></label>
        ${sizeCtl}
      </div>
      ${ui.more ? `<div class="ps-more">${ui.more()}</div>` : ""}
      ${ui.hint ? `<p class="hint">${esc(ui.hint)}</p>` : ""}
      <div class="ps-line">
        <fieldset class="ps-al"><legend>Line up</legend><div class="ps-al-opts">
          ${Object.entries(PART_ALIGNS).map(([a, label]) => `<label><input type="radio" name="${id}-al" value="${a}" data-pal="${k}" class="vh-input"><span class="ps-al-pic al-${a}" aria-hidden="true"><i></i><i></i><i></i></span><span>${label}</span></label>`).join("")}
        </div></fieldset>
        <div class="ps-move">
          <span class="ps-where" data-ps-pos="${k}"></span>
          <button type="button" class="btn sm ghost" data-pmove="-1" data-k="${k}">Move up</button>
          <button type="button" class="btn sm ghost" data-pmove="1" data-k="${k}">Move down</button>
        </div>
      </div>
      <div class="ps-foot">
        <label class="chk"><input type="checkbox" data-pshow="${k}"> Show on the card</label>
        <button type="button" class="btn sm ghost" data-preset="${k}">Back to the card's style</button>
      </div>`;
    (el.closest(".row") && el.tagName === "LABEL" ? wrap.closest(".row") : wrap).after(panel);
    // the dress code shares its row with "Reply by": its panel opens under the row
  });
  const form = $("designForm");
  form.addEventListener("click", (e) => {
    const b = e.target.closest(".ps-btn");
    if (b) { const open = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", String(open)); $(b.dataset.psFor).hidden = !open; if (open) { ctx.loadFonts(); highlight(b); } return; }
    const m = e.target.closest("[data-pmove]");
    if (m) {
      const order = [...ctx.inv.details.order], i = order.indexOf(m.dataset.k), j = i + +m.dataset.pmove;
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]]; ctx.setOrder(order); fill();
      ctx.announce(`${SECTIONS[m.dataset.k]} is now ${ord(j + 1)} of ${order.length} on the card`);
      return;
    }
    const r = e.target.closest("[data-preset]");
    if (r) {
      const k = r.dataset.preset, ui = ctx.partUI[k], parts = { ...ctx.inv.style.parts }; delete parts[k];
      const patch = { parts }; if (ui.font && !ui.noSame) patch[ui.font] = ""; if (ui.color !== "accent" && ui.color !== "headColor") patch[ui.color] = "";
      ctx.inv.style = cleanStyle({ ...ctx.inv.style, ...patch }, ctx.inv.style); ctx.afterStyle(); fill();
      ctx.announce(`${SECTIONS[k]} follows the card's style again`);
    }
  });
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.psz) setPart(t.dataset.psz, { sz: +t.value });
  });
  form.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.pal) setPart(t.dataset.pal, { al: t.value });
    if (t.dataset.pshow) {
      const k = t.dataset.pshow, hidden = t.checked ? ctx.inv.details.hidden.filter((x) => x !== k) : [...ctx.inv.details.hidden, k];
      ctx.inv.details = cleanDetails({ ...ctx.inv.details, hidden }); ctx.afterDetails(); fill();
    }
  });
}
function setPart(k, patch) {
  const parts = { ...ctx.inv.style.parts, [k]: { ...ctx.inv.style.parts[k], ...patch } };
  ctx.inv.style = cleanStyle({ ...ctx.inv.style, parts }, ctx.inv.style); ctx.afterStyle(); fill();
}
/** A short flash on the card's part, so it's clear which words the panel changes. */
function highlight(btn) {
  const k = $(btn.dataset.psFor).dataset.k, el = document.querySelector(`#designCard .c-part[data-part="${k}"]`) || document.querySelector(`#designCard ${{ names: ".c-names", headline: ".c-head", message: ".c-msg", when: ".c-date, .c-events", where: ".c-venue", dress: ".c-dress", extras: ".c-extras" }[k]}`);
  el?.animate?.([{ outline: "2px dashed currentColor", outlineOffset: "4px" }, { outline: "2px dashed transparent", outlineOffset: "4px" }], { duration: 1400 });
}
/** Brings every panel up to date with the invitation (after any change, here or in Look). */
export function fill() {
  if (!ctx) return;
  const { style: s, details: d } = ctx.inv, multi = eventsOf(d).length > 0;
  document.querySelectorAll(".ps-field.ps-multi").forEach((w) => (w.hidden = !multi));
  document.querySelectorAll(".ps-panel").forEach((p) => {
    const k = p.dataset.k, x = s.parts[k] || {};
    p.querySelectorAll("[data-psz]").forEach((r) => { if (r !== document.activeElement) r.value = x.sz || 100; });
    p.querySelectorAll(`[data-ps-out="${k}"]`).forEach((o) => (o.textContent = (x.sz || 100) + "%"));
    p.querySelectorAll('[data-ps-out="name"]').forEach((o) => (o.textContent = s.nameSize + "px"));
    p.querySelectorAll("[data-pal]").forEach((r) => (r.checked = r.value === (x.al || s.align)));
    const i = d.order.indexOf(k);
    p.querySelector("[data-ps-pos]").textContent = d.hidden.includes(k) ? "Hidden on the card" : `${ord(i + 1)} of ${d.order.length} on the card`;
    p.querySelector('[data-pmove="-1"]').disabled = i <= 0;
    p.querySelector('[data-pmove="1"]').disabled = i >= d.order.length - 1;
    p.querySelector("[data-pshow]").checked = !d.hidden.includes(k);
    const ui = ctx.partUI[k];
    const own = !!(s.parts[k] || (ui.font && !ui.noSame && s[ui.font]) || (ui.color !== "accent" && ui.color !== "headColor" && s[ui.color]));
    const btn = document.querySelector(`[data-ps-for="${p.id}"]`);
    btn?.classList.toggle("own", own); btn?.classList.toggle("off", d.hidden.includes(k));
  });
}