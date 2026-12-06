// The page a guest opens.
//   Personal link: invite.html#<code>          (one guest or household)
//   Group link:    invite.html#g/<group code>   (anyone in a group chat)
// Add "/preview" to either to see it without being able to reply.
import { sb, $, toast } from "./sb.js";
import { playFall, bloom } from "./effects.js";
import { words } from "./words.js";
import { setupPages, renderCountdown, renderSchedule, renderGallery, loadWishes, useWishes, renderWishes, buildBook, relabel, refreshBook, fitCover, go, flipping } from "./invite-pages.js";
import { cardHTML, langSwitchHTML, translated, cleanDetails, cleanStyle, esc, fmtDate, timeRange, watchPhotos, eventTitle, hostWord, initialsFor, musicUrl, mix, eventsOf, eventName, scheduleOf, notesOf } from "./card.js";

const params = new URLSearchParams(location.search);
const parts = location.hash.slice(1).split("/");
const isGroup = parts[0] === "g";
const groupToken = isGroup ? (parts[1] || "").replace(/[^a-f0-9]/gi, "") : "";
// "#embed": the live preview inside the editor (and the demo on the home page). The page that holds it sends the invitation.
const embedded = parts[0] === "embed" && window.parent !== window;
const preview = embedded || (isGroup ? parts[2] : parts[1]) === "preview" || params.has("preview");
let token = isGroup ? "" : (parts[0] || params.get("g") || "").replace(/[^a-f0-9]/gi, "");

let inv = null, guest = null, draft = null, maxSeats = 1, openingDone = false, music = null;
let lang = "";   // which language the card is showing, for two-language cards
const w = (key, ...a) => words(lang, key, ...a);   // the page's wording in that language
let replyBtn = null, rsvpSeen = false;            // the floating Reply button
const QR_LIB = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm";   // draws the entry pass
let formShownAt = Date.now(), quickOk = false;    // for the "too quick to be a person" check
let mode = "personal";   // "personal": replying as a known guest; "group": filling in the group form
let myEv = [], perEvent = false;   // separate events: the ones this guest is invited to, and whether they answer each one

watchPhotos();
setupPages({
  w: (k, ...a) => w(k, ...a), lang: () => lang, inv: () => inv, guest: () => guest, preview,
  link: () => (mode === "group" && !token ? { kind: "group", token: groupToken } : token ? { kind: "guest", token } : null),
});
$("previewNote").hidden = !preview || embedded;
// Opening a different invitation link in the same tab only changes the part after "#", which doesn't reload the page.
window.addEventListener("hashchange", () => location.reload());

// Remembers, on this phone only, which reply belongs to which group link, so reopening the link
// shows the earlier reply instead of a blank form. Storage can be unavailable (private browsing): then it just forgets.
const memKey = () => "jemput.group." + groupToken;
const remember = (t) => { try { localStorage.setItem(memKey(), t); } catch { } };
const recall = () => { try { return localStorage.getItem(memKey()) || ""; } catch { return ""; } };
const forget = () => { try { localStorage.removeItem(memKey()); } catch { } };

// The invitation links opened on this phone, so the QR code at the door can check this guest in with one tap.
function keepMine(t) {
  try {
    const list = JSON.parse(localStorage.getItem("jemput.mine") || "[]").filter((x) => typeof x === "string" && x !== t);
    localStorage.setItem("jemput.mine", JSON.stringify([t, ...list].slice(0, 20)));
  } catch { }
}

// The last invitation opened on this phone, kept for when there's no signal (at the venue, on the train…).
const offlineKey = (k) => "jemput.inv." + k;
const keepCopy = (k, data) => { try { localStorage.setItem(offlineKey(k), JSON.stringify(data)); } catch { } };
const lastCopy = (k) => { try { return JSON.parse(localStorage.getItem(offlineKey(k)) || "null"); } catch { return null; } };
const noSignal = (error) => !navigator.onLine || /fetch|network|load failed/i.test(error?.message || "");
function showOffline() { const n = $("offlineNote"); if (n) { n.textContent = w("offline"); n.hidden = false; } }

if (embedded) startEmbedded(); else await start();

/* The live preview: the editor sends { inv, guest, wishes } whenever something changes. If the layout or the set of
   pages changes, the page starts afresh (the editor sends the invitation again when it says it's ready). */
function startEmbedded() {
  let shape = "";
  const shapeOf = (x) => { const d = cleanDetails(x.details); return JSON.stringify([d.view, d.opening, d.lang2 ? 1 : 0, d.gallery.length > 0, d.wishes, scheduleOf(d).length > 0]); };
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    if (e.data?.type === "jemput:go") { go(e.data.page, { focus: false }); return; }   // the editor is changing that page
    if (e.data?.type !== "jemput:show") return;
    const m = e.data;
    if (shape && shape !== shapeOf(m.inv)) { location.reload(); return; }
    inv = m.inv;
    useWishes(m.wishes || []);
    if (!shape) {
      shape = shapeOf(inv);
      guest = { name: m.guest || "", seats: 2, status: "pending", coming: 0, dietary: "", note: "", replies: {} };
      maxSeats = 2; mode = "personal"; token = "";
      setEvents(eventsOf(cleanDetails(inv.details)).map((x) => x.id));
      setTitle(); render();
      return;
    }
    setEvents(eventsOf(cleanDetails(inv.details)).map((x) => x.id));
    renderCard(); renderDetails(); renderRsvp(); renderParts(); refreshBook();
  });
  window.parent.postMessage({ type: "jemput:ready" }, location.origin);
}

async function start() {
  if (isGroup) {
    if (!groupToken) return notFound();
    const saved = preview ? "" : recall();
    if (saved && await loadPersonal(saved)) return;
    if (saved) forget();               // the couple removed that reply; start fresh
    let { data, error } = await sb.rpc("get_group_invite", { p_token: groupToken });
    if (!error && data) keepCopy("g." + groupToken, data);
    else if (noSignal(error) && lastCopy("g." + groupToken)) { data = lastCopy("g." + groupToken); error = null; showOffline(); }
    if (error || !data) return notFound(error, true);
    inv = data.invitation; maxSeats = Math.max(1, data.max_seats || 1); guest = null; mode = "group"; setEvents(data.events);
    await loadWishes();
    setTitle(); render();
  } else {
    if (!token || !(await loadPersonal(token))) notFound();
  }
}

async function loadPersonal(t) {
  let { data, error } = await sb.rpc("get_invite", { p_token: t });
  if (!error && data) keepCopy(t, data);
  else if (noSignal(error) && lastCopy(t)) { data = lastCopy(t); error = null; showOffline(); }
  if (error || !data) return false;
  token = t; inv = data.invitation; guest = data.guest; maxSeats = Math.max(1, guest.seats || 1); mode = "personal"; setEvents(guest.events);
  if (!preview && !embedded) keepMine(t);
  await loadWishes();
  setTitle(); render();
  return true;
}

// Before the events database update (007) the server doesn't say which events a guest is invited to:
// then every event is shown and the guest gives one answer for all of them.
function setEvents(ids) {
  const d = cleanDetails(inv.details), all = eventsOf(d);
  perEvent = all.length > 0 && Array.isArray(ids);
  myEv = eventsOf(d, Array.isArray(ids) ? ids : null);
}
/** A guest's answer for one event; an answer from before the events were set up counts for all of them. */
function answerFor(g, e) {
  const r = g?.replies?.[e.id];
  if (r && (r.s === "yes" || r.s === "no")) return { s: r.s, n: r.s === "yes" ? +r.n || 1 : 0 };
  if (g && g.status !== "pending" && !Object.keys(g.replies || {}).length) return { s: g.status, n: g.status === "yes" ? g.coming : 0 };
  return { s: "", n: 0 };
}
function evWhen(e) { return [fmtDate(e.date, lang), timeRange(e, lang)].filter(Boolean).join(" · "); }

function setTitle() {
  const d = cleanDetails(inv.details);
  document.title = `You're invited · ${eventTitle(d)}`;
  $("pageTitle").textContent = `Invitation: ${eventTitle(d)}`;
}

function notFound(err, group) {
  $("details").hidden = true; $("rsvp").hidden = true;
  const why = err ? "Something went wrong loading it. Please try again in a moment."
    : group ? "This group link has been turned off or replaced. Please ask whoever sent it for the current link."
      : "The link may be incomplete. Please check you copied the whole link, or ask whoever sent it to send it again.";
  $("card").innerHTML = `<div class="empty"><h2 style="font-family:var(--display);font-weight:400;font-size:32px;margin:0 0 8px">We couldn't find this invitation</h2><p>${why}</p></div>`;
}

// d: the invitation's details; ev: one of its events (its own date, time and place), if it has several
function calLink(d, ev) {
  const x = ev || d;
  if (!x.date) return "";
  const day = x.date.replace(/-/g, ""), t = (v) => (v || "00:00").replace(":", "") + "00";
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(eventTitle(d) + (ev?.name ? " · " + ev.name : ""))
    + `&dates=${day}T${t(x.start)}/${day}T${t(x.end || x.start)}&ctz=Asia/Singapore&location=` + encodeURIComponent([x.venue, x.address].filter(Boolean).join(", "));
}
function mapLink(x) { const place = [x.venue, x.address].filter(Boolean).join(", "); return place ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place) : ""; }

/* Two-language cards: the guest picks with a button. Start with their last choice, or their phone's language if it's the second one. */
function pickLang(d) {
  if (!d.lang2) return d.lang1;
  try { const saved = localStorage.getItem("jemput.lang"); if (saved === d.lang1 || saved === d.lang2) return saved; } catch { }
  return (navigator.languages || [navigator.language || ""]).some((l) => String(l).toLowerCase().startsWith(d.lang2)) ? d.lang2 : d.lang1;
}
function renderCard() {
  const d = cleanDetails(inv.details);
  if (!lang || (lang !== d.lang1 && lang !== d.lang2)) lang = pickLang(d);
  $("langSw").innerHTML = langSwitchHTML(d, lang);
  // flip pages: the schedule has a page of its own, so the cover leaves it out
  const cd = cleanDetails(inv.details), cover = cd.view !== "card" && cd.extras.some((x) => x.text.trim() || x.time.trim())
    ? { ...inv, details: { ...inv.details, hidden: [...cd.hidden, "extras"] } } : inv;
  $("card").innerHTML = cardHTML(cover, guest?.name, lang, myEv.map((e) => e.id));
}
$("langSw").addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]"); if (!b || b.dataset.lang === lang) return;
  lang = b.dataset.lang;
  try { localStorage.setItem("jemput.lang", lang); } catch { }
  if (draft) readDraft();
  renderCard(); renderDetails(); renderRsvp(); renderParts(); relabel(); document.documentElement.lang = lang;
  $("langSw").querySelector(`[data-lang="${lang}"]`)?.focus();
});

function renderDetails() {
  const d = cleanDetails(inv.details), second = lang && lang === d.lang2;
  const T = (k) => (second && d[k] ? translated(d[k], d.tr[k], d).text : d[k]);
  const place = [d.venue, d.address].filter(Boolean).join(", ");   // maps search with the original address
  const map = place ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place) : "";
  $("details").hidden = false;
  if (myEv.length) {
    // one block per event, each with its own Maps and calendar buttons
    $("details").innerHTML = myEv.map((e) => `<section class="ev-detail">
        <h2 class="ev-h">${esc(eventName(e, d, lang))}</h2>
        <dl>
          ${e.date ? `<dt>${w("date")}</dt><dd class="f-when">${esc(fmtDate(e.date, lang))}</dd>` : ""}
          ${timeRange(e) ? `<dt>${w("time")}</dt><dd class="f-when">${esc(timeRange(e, lang))}</dd>` : ""}
          ${e.venue || e.address ? `<dt>${w("venue")}</dt><dd class="f-where">${esc(e.venue)}${e.address ? `<div class="sub">${esc(e.address)}</div>` : ""}</dd>` : ""}
        </dl>
        <div class="links">${mapLink(e) ? `<a class="btn ghost sm" href="${mapLink(e)}" target="_blank" rel="noopener">${w("maps")}<span class="vh">: ${esc(e.name)}</span></a>` : ""}
          ${e.date ? `<a class="btn ghost sm" href="${calLink(d, e)}" target="_blank" rel="noopener">${w("cal")}<span class="vh">: ${esc(e.name)}</span></a>` : ""}</div>
      </section>`).join("")
      + (d.dress ? `<dl class="ev-dress"><dt>${w("dress")}</dt><dd class="f-dress">${esc(T("dress"))}</dd></dl>` : "") + notesHTML(d);
    return;
  }
  $("details").innerHTML = `<dl>
      ${d.date ? `<dt>${w("date")}</dt><dd class="f-when">${esc(fmtDate(d.date, lang))}</dd>` : ""}
      ${timeRange(d) ? `<dt>${w("time")}</dt><dd class="f-when">${esc(timeRange(d, lang))}</dd>` : ""}
      ${d.venue || d.address ? `<dt>${w("venue")}</dt><dd class="f-where">${esc(T("venue"))}${d.address ? `<div class="sub">${esc(T("address"))}</div>` : ""}</dd>` : ""}
      ${d.dress ? `<dt>${w("dress")}</dt><dd class="f-dress">${esc(T("dress"))}</dd>` : ""}
    </dl>
    <div class="links">${map ? `<a class="btn ghost sm" href="${map}" target="_blank" rel="noopener">${w("maps")}</a>` : ""}
    ${d.date ? `<a class="btn ghost sm" href="${calLink(d)}" target="_blank" rel="noopener">${w("cal")}</a>` : ""}</div>` + notesHTML(d);
}
/** With pages, the notes (parking, gifts…) sit under the details; on a single card they're already on the card. */
function notesHTML(d) {
  const list = notesOf(d); if (d.view === "card" || !list.length) return "";
  const second = lang && lang === d.lang2;
  return `<section class="notes" aria-labelledby="notesH"><h3 id="notesH">${esc(w("goodToKnow"))}</h3>
    <ul>${list.map((x) => `<li>${esc(second ? translated(x.text, x.tr, d).text : x.text)}</li>`).join("")}</ul></section>`;
}
function render() {
  renderCard();
  document.documentElement.lang = lang || "en";
  renderDetails();
  renderRsvp();
  const has = renderParts();
  if (!openingDone) {
    openingDone = true;
    const view = cleanDetails(inv.details).view;
    if (view !== "card") {
      // pages (to flip, slide, stack, tap through or scroll): the card, then each part that has something in it
      buildBook({
        card: $("card"), details: $("details"), ...(has.schedule ? { schedule: $("schedSec") } : {}),
        ...(has.photos ? { photos: $("gallery") } : {}), reply: $("rsvp"), ...(has.wishes ? { wishes: $("wishesSec") } : {}),
      }, { top: [$("offlineNote"), $("previewNote")], foot: document.querySelector(".foot-note") }, view);
      $("langSw").classList.add("pg-lang");
      document.body.classList.toggle("has-lang", !!cleanDetails(inv.details).lang2);
      fitCover();   // the language switch takes room at the top
    }
    setupMusic(); setupOpening();
  }
}
/** The countdown, schedule, photos and wishes. Says which of them have anything to show. */
function renderParts() {
  renderCountdown($("details"));
  const paged = cleanDetails(inv.details).view !== "card";
  const schedule = paged && renderSchedule($("schedSec"));
  if (!paged) $("schedSec").hidden = true;
  return { schedule, photos: renderGallery($("gallery")), wishes: renderWishes($("wishesSec")) };
}

function renderRsvp() {
  const el = $("rsvp"); el.hidden = false;
  const d = cleanDetails(inv.details), g = guest;

  // Already replied: show the answer, with a way to change it.
  if (mode === "personal" && g.status !== "pending" && !draft) {
    const evList = perEvent ? `<ul class="ev-answers">${myEv.map((e) => {
      const r = answerFor(g, e);
      return `<li><span class="ev-n">${esc(eventName(e, d, lang))}</span> <span class="pill ${r.s === "yes" ? "yes" : "no"}">${r.s === "yes" ? esc(w("evGoing", r.n)) : esc(w("evNot"))}</span></li>`;
    }).join("")}</ul>` : "";
    el.innerHTML = `<div class="thanks"><h3>${perEvent ? w("evSeeYou") : g.status === "yes" ? w("seeYou") : w("thanksNo")}</h3>
      ${perEvent ? evList : `<p class="sub">${g.status === "yes" ? w("saved", g.coming) : w("missed")}</p>`}
      ${g.status === "yes" && mode === "personal" && !preview ? `<div class="pass" id="pass"><p class="pass-h">${w("passTitle")}</p><div class="pass-qr" id="passQr" role="img" aria-label="${esc(w("passAlt", g.name))}"></div><p class="sub">${esc(g.name)} · ${esc(w("passSeats", g.coming))}</p></div>` : ""}
      <button class="btn ghost" id="change">${w("change")}</button>
      ${isGroup ? `<button class="linkbtn" id="someoneElse">${esc(w("someoneElse", g.name))}</button>` : ""}</div>`;
    replyButton();
    $("change").onclick = () => {
      const replies = {}; for (const e of myEv) { const r = answerFor(g, e); if (r.s) replies[e.id] = r; }
      draft = { status: g.status, coming: g.coming || 1, dietary: g.dietary || "", note: g.note || "", replies }; renderRsvp();
    };
    if (isGroup) $("someoneElse").onclick = replyForSomeoneElse;
    if ($("passQr")) drawPass();
    return;
  }

  const groupForm = mode === "group";
  if (!draft) formShownAt = Date.now();
  draft ||= { status: "", coming: groupForm ? 1 : maxSeats, dietary: "", note: "", name: "", phone: "", replies: {} };
  draft.replies ||= {};
  const seatHint = groupForm ? w("upTo", maxSeats) : w("reserved", maxSeats);
  // separate events: a yes or no for each, and how many for each yes
  const seatOpts = (n) => Array.from({ length: maxSeats }, (_, i) => `<option ${i + 1 === +n ? "selected" : ""}>${i + 1}</option>`).join("");
  if (perEvent) {
    const rs = myEv.map((e) => draft.replies[e.id]?.s);
    draft.status = rs.every(Boolean) ? (rs.includes("yes") ? "yes" : "no") : "";
  }
  const answers = perEvent ? `<p class="sub" style="margin:0">${w("evIntro")}</p>${myEv.map((e) => {
    const r = draft.replies[e.id] || {}, nm = esc(eventName(e, d, lang));
    return `<fieldset class="ev-q"><legend><span class="ev-n">${nm}</span>${evWhen(e) ? `<span class="sub">${esc(evWhen(e))}</span>` : ""}</legend>
      <div class="choice sm"><button type="button" class="y" data-ev="${esc(e.id)}" data-evs="yes" aria-pressed="${r.s === "yes"}">${w("evYes")}</button>
        <button type="button" class="n" data-ev="${esc(e.id)}" data-evs="no" aria-pressed="${r.s === "no"}">${w("evNo")}</button></div>
      ${r.s === "yes" && maxSeats > 1 ? `<label class="f">${w("evHow")} <span class="sub">${seatHint}</span><select data-evn="${esc(e.id)}">${seatOpts(r.n)}</select></label>` : ""}
    </fieldset>`;
  }).join("")}` : "";
  const anyYes = perEvent ? myEv.some((e) => draft.replies[e.id]?.s === "yes") : draft.status === "yes";
  el.innerHTML = `<h3 id="rsvpTitle">${w("join")}</h3>
    ${d.rsvpBy ? `<p class="sub" style="margin:0">${esc(w("replyBy", fmtDate(d.rsvpBy, lang)))}</p>` : ""}
    ${groupForm ? `
      <label class="f">${w("name")}<input id="rName" maxlength="120" autocomplete="name" value="${esc(draft.name)}" placeholder="e.g. Daniel Tan"></label>
      <label class="f">${w("phone")}<input id="rPhone" type="tel" inputmode="tel" maxlength="40" autocomplete="tel" value="${esc(draft.phone)}" placeholder="9123 4567"></label>
      <p class="hint">${esc(w("numberNote", hostWord(d)))}</p>
      <label class="trap" aria-hidden="true">Leave this empty<input id="rWebsite" tabindex="-1" autocomplete="off"></label>` : ""}
    ${perEvent ? answers : `<div class="choice"><button type="button" class="y" data-s="yes" aria-pressed="${draft.status === "yes"}">${w("yes")}</button>
      <button type="button" class="n" data-s="no" aria-pressed="${draft.status === "no"}">${w("no")}</button></div>`}
    <div ${anyYes ? "" : "hidden"} style="display:grid;gap:12px">
      ${perEvent ? "" : `<label class="f">${w("howMany")} <span class="sub">${seatHint}</span>
        <select id="rComing">${seatOpts(draft.coming)}</select></label>`}
      <label class="f">${w("diet")}<input id="rDiet" maxlength="200" value="${esc(draft.dietary)}" placeholder="${esc(w("dietPh"))}"></label>
    </div>
    <label class="f">${esc(w("note", hostWord(d)))}<textarea id="rNote" maxlength="500">${esc(draft.note)}</textarea></label>
    <p class="form-error" id="rErr" role="alert" hidden></p>
    <button class="btn" id="rSend" ${draft.status && !preview ? "" : "disabled"}>${preview ? "Sending is off in preview" : w("send")}</button>`;
  replyButton();
  if (perEvent) {
    el.querySelectorAll(".ev-q .choice").forEach((c) => {
      c.onclick = (e) => {
        const b = e.target.closest("button[data-evs]"); if (!b) return;
        readDraft();
        const id = b.dataset.ev, prev = draft.replies[id];
        draft.replies[id] = { s: b.dataset.evs, n: b.dataset.evs === "yes" ? prev?.n || (groupForm ? 1 : maxSeats) : 0 };
        renderRsvp();
        el.querySelector(`[data-ev="${CSS.escape(id)}"][data-evs="${b.dataset.evs}"]`)?.focus();
      };
    });
  } else el.querySelector(".choice").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; readDraft(); draft.status = b.dataset.s; renderRsvp(); };
  $("rSend").onclick = groupForm ? sendGroup : send;
}

function readDraft() {
  const v = (id) => $(id)?.value;
  if ($("rComing")) draft.coming = +v("rComing");
  if ($("rDiet")) draft.dietary = v("rDiet");
  if ($("rNote")) draft.note = v("rNote");
  if ($("rName")) draft.name = v("rName");
  if ($("rPhone")) draft.phone = v("rPhone");
  document.querySelectorAll("[data-evn]").forEach((sel) => { const r = draft.replies?.[sel.dataset.evn]; if (r) r.n = +sel.value; });
}
/** The answers to send for separate events, and a single answer for the older reply functions. */
function evReplies() {
  const out = {}; for (const e of myEv) { const r = draft.replies[e.id]; out[e.id] = { s: r.s, n: r.s === "yes" ? r.n : 0 }; }
  const vals = Object.values(out), yes = vals.filter((r) => r.s === "yes");
  return { replies: out, status: yes.length ? "yes" : "no", coming: Math.max(1, ...yes.map((r) => r.n)) };
}
// the events database update (007) hasn't been run: fall back to one answer for everything
function missingFn(error) { return /Could not find the function|PGRST202|does not exist/i.test(error?.message || "") || error?.code === "PGRST202"; }

// the message is announced, and (when it's about one box) that box is marked as needing a fix and points to it
function showError(msg, field) {
  const e = $("rErr"); e.textContent = msg; e.hidden = false;
  document.querySelectorAll('#rsvp [aria-invalid="true"]').forEach((x) => { x.removeAttribute("aria-invalid"); x.removeAttribute("aria-errormessage"); });
  if (field && $(field)) {
    $(field).setAttribute("aria-invalid", "true"); $(field).setAttribute("aria-errormessage", "rErr");
    $(field).addEventListener("input", () => $(field).removeAttribute("aria-invalid"), { once: true });
  }
}
function busy(on) { const b = $("rSend"); b.disabled = on; b.textContent = on ? w("sending") : w("send"); on ? b.setAttribute("aria-busy", "true") : b.removeAttribute("aria-busy"); }

async function send() {
  if (preview) return;
  readDraft();
  if (perEvent && myEv.some((e) => !draft.replies[e.id]?.s)) { showError(w("errEach")); return; }
  busy(true);
  let res;
  if (perEvent) {
    const r = evReplies();
    res = await sb.rpc("submit_rsvp_events", { p_token: token, p_replies: r.replies, p_dietary: draft.dietary.trim(), p_note: draft.note.trim() });
    if (missingFn(res.error)) { draft.status = r.status; draft.coming = r.coming; }
  }
  if (!perEvent || missingFn(res.error)) {
    res = await sb.rpc("submit_rsvp", {
      p_token: token, p_status: draft.status, p_coming: draft.coming, p_dietary: draft.dietary.trim(), p_note: draft.note.trim(),
    });
  }
  const { data, error } = res;
  if (error) { busy(false); showError(w("errSend")); return; }
  guest = { ...guest, ...data }; draft = null; renderRsvp(); toast(w("sent"), { error: false });
}

async function sendGroup() {
  if (preview) return;
  readDraft();
  // spam traps: a hidden box only robots fill in, and replies faster than a person could type
  if ($("rWebsite")?.value) { draft = null; renderRsvp(); return; }
  if (Date.now() - formShownAt < 2500 && !quickOk) { quickOk = true; showError(w("errQuick")); return; }
  if (!draft.name.trim()) { showError(w("errName"), "rName"); $("rName").focus(); return; }
  if (draft.phone.replace(/\D/g, "").length < 8) { showError(w("errPhone"), "rPhone"); $("rPhone").focus(); return; }
  if (perEvent && myEv.some((e) => !draft.replies[e.id]?.s)) { showError(w("errEach")); return; }
  busy(true);
  const base = { p_token: groupToken, p_name: draft.name.trim(), p_phone: draft.phone.trim(), p_dietary: draft.dietary.trim(), p_note: draft.note.trim() };
  let res;
  if (perEvent) {
    const r = evReplies();
    res = await sb.rpc("submit_group_rsvp_events", { ...base, p_status: null, p_coming: null, p_replies: r.replies });
    if (missingFn(res.error)) { draft.status = r.status; draft.coming = r.coming; }
  }
  if (!perEvent || missingFn(res.error)) res = await sb.rpc("submit_group_rsvp", { ...base, p_status: draft.status, p_coming: draft.coming });
  const { data, error } = res;
  if (error) {
    busy(false);
    if (/Too many replies|a lot of replies/i.test(error.message || "")) { showError(w("errBusy")); return; }
    const known = /Please enter|Please choose|reached its limit|not found/i.test(error.message || "");
    showError(known ? error.message.replace("Invitation not found", "This group link has been turned off. Please ask whoever sent it for the current link.")
      : w("errSend"));
    return;
  }
  remember(data.token);
  token = data.token; mode = "personal"; maxSeats = Math.max(1, data.seats || maxSeats);
  guest = { name: data.name, seats: data.seats, status: data.status, coming: data.coming, dietary: data.dietary, note: data.note, replies: data.replies || {}, events: data.events };
  if (Array.isArray(data.events)) setEvents(data.events);
  draft = null; render();
  toast(data.updated ? w("updated") : w("sent"), { error: false });
}

function replyForSomeoneElse() {
  forget(); token = ""; guest = null; draft = null; mode = "group";
  sb.rpc("get_group_invite", { p_token: groupToken }).then(({ data }) => {
    if (!data) return notFound(null, true);
    inv = data.invitation; maxSeats = Math.max(1, data.max_seats || 1); setEvents(data.events); render();
    $("rsvp").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

/* ---------- opening: an envelope the guest taps, or a gentle fade-in ---------- */
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// petals or sparkles falling, and stickers blooming in, as the card appears
function celebrate() {
  const d = cleanDetails(inv.details), st = cleanStyle(inv.style);
  playFall(d.fall, [st.accent, st.frameA, st.frameB, st.ink].filter((c, i, a) => a.indexOf(c) === i));
  if (d.bloom === "1") bloom($("card"));
}
function setupOpening() {
  const d = cleanDetails(inv.details);
  if (d.opening === "fade" && !reduceMotion) $("card").classList.add("reveal");
  if (d.opening !== "envelope") { celebrate(); return; }
  const st = cleanStyle(inv.style);
  const ov = document.createElement("div");
  ov.className = "env-overlay";
  ov.style.cssText = `--env-bg:${st.bg};--env-inner:${mix(st.bg, st.ink, 0.1)};--env-flap:${mix(st.bg, st.accent, 0.14)};--env-line:${st.frameA};--env-seal:${st.accent};--env-seal-ink:${st.bg}`;
  ov.innerHTML = `<div class="env-wrap">
      <p class="env-kicker">${w("kicker")}</p>
      ${guest?.name ? `<p class="env-for">${esc(w("forName", guest.name))}</p>` : ""}
      <button type="button" class="env" aria-label="${w("openIt")}">
        <span class="env-back"></span><span class="env-paper"></span><span class="env-front"></span>
        <span class="env-flap"></span><span class="env-seal">${esc(initialsFor(d))}</span>
      </button>
      <p class="env-hint">${w("tap")}</p>
    </div>`;
  document.body.append(ov); document.body.classList.add("env-lock");
  // While the envelope is showing, the invitation behind it can't be reached, so Tab goes straight to the envelope.
  const behind = [document.querySelector("main"), document.querySelector(".music-btn"), document.querySelector(".reply-fab")].filter(Boolean);
  behind.forEach((el) => (el.inert = true));
  const btn = ov.querySelector(".env");
  btn.addEventListener("click", () => {
    music?.play();   // a tap is what allows sound to start on phones
    if (reduceMotion) return done();
    ov.classList.add("opening");
    setTimeout(() => ov.classList.add("leaving"), 750);
    setTimeout(done, 1300);
  }, { once: true });
  function done() {
    ov.remove(); document.body.classList.remove("env-lock");
    document.querySelectorAll("[inert]").forEach((el) => (el.inert = false));
    $("card").classList.add("reveal"); $("card").focus({ preventScroll: true });
    celebrate();
  }
}

/* ---------- background music: a play/pause button; it never starts by itself ---------- */
function setupMusic() {
  const d = cleanDetails(inv.details);
  if (!d.music) return;
  const audio = new Audio(musicUrl(d.music));
  audio.loop = true; audio.preload = "none";
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "music-btn"; btn.setAttribute("aria-pressed", "false");
  const ICON = { play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>', pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>' };
  const show = (on) => { btn.innerHTML = (on ? ICON.pause : ICON.play) + `<span>${on ? w("pause") : w("play")}</span>`; btn.setAttribute("aria-pressed", String(on)); };
  show(false);
  audio.addEventListener("play", () => show(true)); audio.addEventListener("pause", () => show(false));
  audio.addEventListener("error", () => { btn.remove(); });
  btn.addEventListener("click", () => (audio.paused ? audio.play().catch(() => toast("Couldn't play the music on this device.")) : audio.pause()));
  document.body.append(btn);
  music = { play: () => audio.play().catch(() => { }) };
}


/* ---------- a Reply button that stays at the bottom of the screen until the reply form is in view ---------- */
function replyButton() {
  if (cleanDetails(inv.details).view !== "card") return;   // the page bar has its own Reply button
  const pending = mode === "group" || (guest && guest.status === "pending") || !!draft;
  if (!replyBtn) {
    replyBtn = document.createElement("button");
    replyBtn.type = "button"; replyBtn.className = "btn reply-fab";
    replyBtn.addEventListener("click", () => {
      $("rsvp").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      setTimeout(() => $("rsvp").querySelector(".choice button, button, input")?.focus({ preventScroll: true }), reduceMotion ? 0 : 450);
    });
    document.body.append(replyBtn);
    new IntersectionObserver(([e]) => { rsvpSeen = e.isIntersecting; replyBtn.hidden = rsvpSeen || !replyBtn.dataset.on; }, { threshold: 0.15 }).observe($("rsvp"));
  }
  replyBtn.textContent = w("reply");
  replyBtn.dataset.on = pending ? "1" : "";
  replyBtn.hidden = rsvpSeen || !pending;
}


/* ---------- entry pass: a QR code of the guest's own link, for the hosts to scan at the door ---------- */
async function drawPass() {
  try {
    const { default: qrcode } = await import(QR_LIB);
    const qr = qrcode(0, "M");
    qr.addData(location.origin + location.pathname + "#" + token);
    qr.make();
    if ($("passQr")) $("passQr").innerHTML = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
  } catch { $("pass")?.remove(); }   // no connection: the hosts can still find the guest by name
}