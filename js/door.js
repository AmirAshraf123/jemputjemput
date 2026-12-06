// The door: guests scan the hosts' QR code at the entrance and check themselves in.
// door.html#<code>. A phone that has opened its invitation before is recognised; otherwise the guest types
// the WhatsApp number the invitation was sent to; and, if the hosts allow it, people not on the list sign in.
import { sb, $ } from "./sb.js";
import { cardHTML, langSwitchHTML, cleanDetails, cleanStyle, esc, mix, fixColor, eventTitle } from "./card.js";
import { words } from "./words.js";

const code = (location.hash.slice(1).match(/^[a-f0-9]{8,64}$/i) || [])[0] || "";
let inv = null, walkins = false, lang = "en";
const w = (k, ...a) => words(lang, k, ...a);
/** The invitation links this phone has opened (kept by the guest page), newest first. */
const myLinks = () => { try { return JSON.parse(localStorage.getItem("jemput.mine") || "[]").filter((t) => /^[a-f0-9]{6,64}$/.test(t)).slice(0, 20); } catch { return []; } };
const keepLink = (t) => { if (!t) return; try { localStorage.setItem("jemput.mine", JSON.stringify([t, ...myLinks().filter((x) => x !== t)].slice(0, 20))); } catch { } };
const clock = (t) => new Date(t).toLocaleTimeString(lang === "en" ? "en-SG" : lang, { hour: "numeric", minute: "2-digit" });
const box = () => $("doorBox");
function show(html, focus) {
  box().innerHTML = html; box().setAttribute("aria-busy", "false");
  const f = focus && box().querySelector(focus); if (f) f.focus();
}

/** The page takes the invitation's colours. */
function theme() {
  const s = cleanStyle(inv.style), bg = s.bg, ink = fixColor(s.ink, bg, 7), sunk = mix(bg, ink, 0.06);
  const accent = fixColor(s.accent, [bg, sunk], 4.5);
  const p = {
    "--bg": mix(bg, "#000000", 0.18), "--surface": bg, "--sunk": sunk, "--line": mix(bg, ink, 0.18), "--ctl-line": fixColor(mix(bg, ink, 0.45), bg, 3),
    "--fg": ink, "--muted": fixColor(mix(ink, bg, 0.3), [bg, sunk], 4.5), "--accent": accent, "--accent-ink": fixColor(bg, accent, 4.5),
    "--accent-soft": mix(bg, accent, 0.12), "--no": fixColor("#9b3030", [bg, sunk], 4.5), "--yes": fixColor("#1d6b45", [bg, sunk], 4.5),
  };
  for (const [k, v] of Object.entries(p)) document.body.style.setProperty(k, v);
}
function pickLang() {
  const d = cleanDetails(inv.details);
  let l = d.lang1;
  try { const saved = localStorage.getItem("jemput.lang"); if (saved === d.lang1 || saved === d.lang2) l = saved; } catch { }
  lang = l; document.documentElement.lang = l;
}
function drawTop() {
  const d = cleanDetails(inv.details);
  $("doorCard").innerHTML = cardHTML(inv, null, lang);
  $("langSw").innerHTML = langSwitchHTML(d, lang);
  document.title = `${w("doorCheckIn")} · ${eventTitle(d)}`;
  $("pageTitle").textContent = `${w("doorCheckIn")}: ${eventTitle(d)}`;
}
$("langSw").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]"); if (!b) return;
  lang = b.dataset.lang; document.documentElement.lang = lang;
  try { localStorage.setItem("jemput.lang", lang); } catch { }
  drawTop(); redraw?.(); $("langSw").querySelector(`[data-lang="${lang}"]`)?.focus();
});
let redraw = null;   // draws the current screen again in the new language

/* ---------- the screens ---------- */
function welcome(r) {
  keepLink(r.token);
  redraw = () => welcome(r);
  const people = r.people ? ` · ${esc(w("doorPeople", r.people))}` : "";
  show(`<div class="door-ok">
      <div class="door-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <h2 tabindex="-1" id="doorH">${esc(w("doorHere", r.name))}</h2>
      <p class="door-when">${esc(r.already ? w("doorAlready", clock(r.at)) : w("doorDone", clock(r.at)))}${r.already ? "" : people}</p>
      <p>${esc(w("doorEnjoy"))}</p>
      ${r.token ? `<p><a class="btn ghost" href="invite.html#${esc(r.token)}">${esc(w("doorOpen"))}</a></p>` : ""}
      <p><button type="button" class="linkish" id="doorOther">${esc(w("doorOther"))}</button></p>
    </div>`, "#doorH");
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(120);
}
function findForm(msg = "", number = "") {
  redraw = () => findForm(msg, $("doorPhone")?.value || number);
  show(`<h2 tabindex="-1" id="doorH">${esc(w("doorTitle"))}</h2>
    <p>${esc(w("doorIntro"))}</p>
    <form id="findForm" class="door-form" novalidate>
      <h3>${esc(w("doorFind"))}</h3>
      <label class="f" for="doorPhone">${esc(w("doorPhone"))}</label>
      <p class="hint" id="doorPhoneHint">${esc(w("doorFindHint"))}</p>
      <input id="doorPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="40" value="${esc(number)}"
        aria-describedby="doorPhoneHint${msg ? " doorMsg" : ""}"${msg ? ' aria-invalid="true"' : ""}>
      ${msg ? `<p class="door-msg" id="doorMsg" role="alert">${msg}</p>` : ""}
      <button class="btn" type="submit" id="findBtn">${esc(w("doorCheckIn"))}</button>
    </form>
    ${walkins ? `<p class="door-walk"><button type="button" class="linkish" id="toWalkin">${esc(w("doorWalkin"))}</button></p>` : ""}`, msg ? "#doorPhone" : null);
}
function walkinForm(msg = "", keep = {}) {
  redraw = () => walkinForm(msg, { name: $("wName")?.value, phone: $("wPhone")?.value, people: $("wPeople")?.value });
  show(`<h2 tabindex="-1" id="doorH">${esc(w("doorWalkinTitle"))}</h2>
    <form id="walkForm" class="door-form" novalidate>
      <label class="f">${esc(w("name"))}<input id="wName" autocomplete="name" maxlength="120" value="${esc(keep.name || "")}"${msg ? ' aria-describedby="doorMsg"' : ""}></label>
      <label class="f">${esc(w("doorPeopleQ"))}<select id="wPeople">${Array.from({ length: 10 }, (_, i) => `<option${String(i + 1) === String(keep.people || 1) ? " selected" : ""}>${i + 1}</option>`).join("")}</select></label>
      <label class="f">${esc(w("doorPhoneOpt"))}<input id="wPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="40" value="${esc(keep.phone || "")}"></label>
      ${msg ? `<p class="door-msg" id="doorMsg" role="alert">${msg}</p>` : ""}
      <button class="btn" type="submit" id="walkBtn">${esc(w("doorSignIn"))}</button>
    </form>
    <p class="door-walk"><button type="button" class="linkish" id="toFind">${esc(w("doorFind"))}</button></p>`, msg ? "#wName" : "#doorH");
}
function busy(btn) { if (!btn) return; btn.disabled = true; btn.setAttribute("aria-busy", "true"); btn.textContent = w("doorChecking"); box().setAttribute("aria-busy", "true"); }
const problem = (error) => esc(/switched on/.test(error?.message || "") ? w("doorOff") : /hosts|Too many|Lots of/.test(error?.message || "") ? w("doorAskHosts") : w("doorErr"));

box().addEventListener("click", (e) => {
  if (e.target.closest("#toWalkin")) walkinForm();
  else if (e.target.closest("#toFind")) findForm();
  else if (e.target.closest("#doorOther")) { findForm(); $("doorPhone").focus(); }
});
box().addEventListener("submit", async (e) => {
  e.preventDefault();
  if (e.target.id === "findForm") {
    const phone = $("doorPhone").value.trim();
    if (phone.replace(/\D/g, "").length < 8) return findForm(esc(w("errPhone")), phone);
    busy($("findBtn"));
    const { data, error } = await sb.rpc("door_checkin", { p_door: code, p_tokens: [], p_phone: phone });
    if (error) return findForm(problem(error), phone);
    if (data?.found) return welcome(data);
    findForm(esc(w("doorNotFound")) + " " + esc(walkins ? "" : w("doorAskHosts")), phone);
  } else if (e.target.id === "walkForm") {
    const name = $("wName").value.trim(), phone = $("wPhone").value.trim(), people = +$("wPeople").value;
    if (!name) return walkinForm(esc(w("errName")), { name, phone, people });
    busy($("walkBtn"));
    const { data, error } = await sb.rpc("door_register", { p_door: code, p_name: name, p_phone: phone, p_people: people });
    if (error) return walkinForm(problem(error), { name, phone, people });
    welcome(data);
  }
});

async function start() {
  if (!code) return show(`<h2>${esc(w("doorCheckIn"))}</h2><p>${esc(w("doorOff"))}</p>`);
  const { data, error } = await sb.rpc("get_door", { p_door: code });
  if (error || !data) return show(`<h2 tabindex="-1" id="doorH">${esc(w("doorCheckIn"))}</h2><p>${problem(error || { message: "switched on" })}</p>`, "#doorH");
  inv = data.invitation; walkins = !!data.walkins;
  pickLang(); theme(); drawTop();
  // a phone that has opened its invitation is checked in straight away
  const links = myLinks();
  if (links.length) {
    show(`<p class="door-loading">${esc(w("doorChecking"))}</p>`);
    const r = await sb.rpc("door_checkin", { p_door: code, p_tokens: links, p_phone: "" });
    if (!r.error && r.data?.found) return welcome(r.data);
  }
  findForm();
}
start();
