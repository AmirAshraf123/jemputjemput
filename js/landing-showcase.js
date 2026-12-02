// Home page: "See what guests see". A real guest page in a phone, playing example invitations in each layout,
// a few example cards, and what the guest list looks like when the replies come in.
import { $ } from "./sb.js";
import { cardHTML, presetById, defaultDetailsFor, esc, VIEWS, VIEW_HELP } from "./card.js";

// dates a couple of months ahead, so the countdown has something to count
const ahead = (days) => { const d = new Date(Date.now() + days * 864e5); return d.toISOString().slice(0, 10); };
const EXAMPLES = [
  {
    label: "Wedding", template: "songket",
    details: {
      ...defaultDetailsFor("wedding"), name1: "Hakim", name2: "Nadia", lang2: "ms", dress: "Baju Melayu or kurung in pastel",
      date: ahead(66), start: "09:00", end: "22:00", rsvpBy: ahead(45), wishes: "1",
      multi: "1", events: [
        { id: "e1", name: "Akad nikah", date: ahead(66), start: "09:00", end: "10:30", venue: "Masjid Sultan", address: "3 Muscat St, Singapore" },
        { id: "e2", name: "Reception", date: ahead(66), start: "19:00", end: "22:00", venue: "The Grand Ballroom", address: "10 Bayfront Ave, Singapore" },
      ],
      extras: [{ time: "7:00 pm", text: "Guests arrive" }, { time: "7:45 pm", text: "The couple's grand entrance" }, { time: "8:00 pm", text: "Dinner is served" }, { time: "9:30 pm", text: "Photos with the couple" }],
    },
  },
  {
    label: "Engagement", template: "peranakan",
    details: {
      ...defaultDetailsFor("engagement"), name1: "Wei Ling", name2: "Jun Hao", lang2: "zh", date: ahead(40), start: "11:00", end: "15:00",
      venue: "Kim Choo House", address: "109 East Coast Rd, Singapore", rsvpBy: ahead(25), wishes: "1",
      extras: [{ time: "11:00 am", text: "Tea ceremony" }, { time: "12:30 pm", text: "Lunch" }],
    },
  },
  {
    label: "Birthday", template: "confetti",
    details: {
      ...defaultDetailsFor("birthday"), name1: "Aiden", name2: "5th Birthday", date: ahead(21), start: "15:00", end: "18:00",
      venue: "Playtime Café", address: "2 Jurong East St 21, Singapore", rsvpBy: ahead(12), wishes: "1",
      extras: [{ time: "3:00 pm", text: "Games and face painting" }, { time: "4:30 pm", text: "Cake!" }],
    },
  },
];
const WISHES = [
  { name: "Aisyah", message: "Congratulations! Can't wait to celebrate with you." },
  { name: "Uncle Lim", message: "Wishing you both a lifetime of happiness." },
  { name: "Farid", message: "Semoga berbahagia hingga ke Jannah." },
];
const ORDER = ["flip", "stack", "stories", "slide", "scroll", "card"];
let ex = 0, view = "flip", ready = false;

export function setupShowcase() {
  if (!$("scPhone")) return;
  // the layouts
  $("scViews").innerHTML = ORDER.map((k) => `<button type="button" class="sc-view" data-view="${k}" aria-pressed="${k === view}">${esc(VIEWS[k])}</button>`).join("");
  $("scViews").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]"); if (!b) return;
    view = b.dataset.view; mark(); send();
  });
  // the example cards
  $("scCards").innerHTML = EXAMPLES.map((x, i) => `<li><button type="button" class="sc-card" data-ex="${i}" aria-pressed="${i === ex}">
      <span class="sc-card-pic" aria-hidden="true">${cardHTML({ details: x.details, style: presetById(x.template).style }, "")}</span>
      <span class="sc-card-name">${esc(x.label)}</span></button></li>`).join("");
  $("scCards").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ex]"); if (!b) return;
    ex = +b.dataset.ex; mark(); send();
  });
  mark();
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== $("scFrame").contentWindow) return;
    if (e.data?.type === "jemput:ready") { ready = true; send(); }
  });
  // load the phone only when it's about to be seen
  const start = () => { if (!$("scFrame").getAttribute("src")) $("scFrame").src = "invite.html#embed"; };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { start(); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe($("scPhone"));
  } else start();
}
function mark() {
  document.querySelectorAll("#scViews [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  document.querySelectorAll("#scCards [data-ex]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.ex === ex)));
  $("scHelp").textContent = VIEW_HELP[view];
}
function send() {
  const f = $("scFrame"); if (!ready || !f.contentWindow) return;
  const x = EXAMPLES[ex];
  f.contentWindow.postMessage({
    type: "jemput:show",
    inv: { template: x.template, details: { ...x.details, view }, style: presetById(x.template).style, photo: null },
    guest: "Auntie Rosnah & family", wishes: WISHES,
  }, location.origin);
}
