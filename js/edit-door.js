// On the day: guests check themselves in by scanning a QR code at the entrance (door.html#<code>).
// The hosts switch it on, choose whether people not on the list may sign in, and print a sign with the code.
import { $, sb, toast } from "./sb.js";
import { esc, eventTitle, cleanStyle, cleanDetails, FONTS, fontCSSUrl } from "./card.js";

const QR_LIB = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm";
let ctx = null, door = null, confirmNew = false;
const link = () => new URL("door.html", location.href).href + "#" + door.token;

/** ctx: { inv } */
export async function setupDoor(c) {
  ctx = c;
  const { data, error } = await sb.from("invitations").select("door_token, door_enabled, door_walkins").eq("id", ctx.inv.id).maybeSingle();
  door = !error && data ? { token: data.door_token, on: !!data.door_enabled, walkins: !!data.door_walkins } : null;
  render();
  $("doorOn").addEventListener("change", async (e) => {
    const on = e.target.checked;
    if (await save({ door_enabled: on }, on ? "Self check-in is on. Put the QR code at the entrance" : "Self check-in is off. The code won't work now")) door.on = on;
    render();
  });
  $("doorWalk").addEventListener("change", async (e) => {
    const on = e.target.checked;
    if (await save({ door_walkins: on }, on ? "People not on the list can sign in. They're added as walk-ins" : "Only guests on the list can check in")) door.walkins = on;
    render();
  });
  $("doorCopy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(link()); toast("Check-in link copied"); }
    catch { $("doorLink").select(); toast("Couldn't copy automatically. The link is selected, so copy it from there."); }
  });
  $("doorLink").addEventListener("focus", (e) => e.target.select());
  $("doorPrint").addEventListener("click", printSign);
  $("doorNew").addEventListener("click", async () => {
    if (!confirmNew) { confirmNew = true; render(); return; }
    confirmNew = false;
    const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (await save({ door_token: token }, "New code made. Printed signs with the old code no longer work")) door.token = token;
    render();
  });
}
async function save(fields, ok) {
  const { error } = await sb.from("invitations").update(fields).eq("id", ctx.inv.id);
  if (error) { toast("Couldn't save: " + error.message); return false; }
  toast(ok); return true;
}
async function qrSVG(text, cell = 6) {
  const { default: qrcode } = await import(QR_LIB);
  const qr = qrcode(0, "M"); qr.addData(text); qr.make();
  return qr.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}
export async function render() {
  if (!ctx) return;
  $("doorSetup").hidden = !!door;
  $("doorOn").disabled = !door;
  if (!door) { $("doorBody").hidden = true; return; }
  $("doorOn").checked = door.on; $("doorWalk").checked = door.walkins;
  $("doorBody").hidden = !door.on;
  $("doorLink").value = link(); $("doorTry").href = link();
  $("doorNew").textContent = confirmNew ? "Printed signs will stop working. Confirm" : "Make a new code";
  $("doorNew").className = "btn sm " + (confirmNew ? "danger" : "ghost");
  if (door.on) $("doorQr").innerHTML = await qrSVG(link()).catch(() => `<p class="hint">Couldn't draw the QR code. Use the link instead.</p>`);
}
/** A sign for the entrance, in the invitation's colours and fonts, ready to print. */
async function printSign() {
  const d = cleanDetails(ctx.inv.details), s = cleanStyle(ctx.inv.style), nf = FONTS[s.nameFont], bf = FONTS[s.bodyFont];
  const fontUrl = fontCSSUrl([s.nameFont, s.bodyFont]);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Check-in sign: ${esc(eventTitle(d))}</title>
    ${fontUrl ? `<link rel="stylesheet" href="${fontUrl}">` : ""}
    <style>
      @page { size: A5 portrait; margin: 0 }
      html, body { margin: 0; height: 100% }
      body { display: grid; place-items: center; background: ${s.bg}; color: ${s.ink}; font-family: ${bf[1]}; -webkit-print-color-adjust: exact; print-color-adjust: exact }
      .sign { width: 120mm; min-height: 180mm; box-sizing: border-box; padding: 14mm 10mm; border: 1.2mm double ${s.accent}; display: grid; justify-items: center; align-content: center; gap: 5mm; text-align: center }
      .k { letter-spacing: .2em; text-transform: uppercase; font-size: 11pt; margin: 0 }
      h1 { font-family: ${nf[1]}; font-style: ${nf[2] || "normal"}; color: ${s.accent}; font-weight: 400; font-size: 30pt; line-height: 1.1; margin: 0 }
      .qr { width: 70mm; height: 70mm; background: #fff; padding: 3mm; border-radius: 3mm }
      .qr svg { width: 100%; height: 100% }
      .big { font-size: 18pt; margin: 0 }
      .small { font-size: 10pt; opacity: .8; margin: 0; max-width: 90mm }
    </style></head><body><div class="sign">
      <p class="k">Welcome</p><h1>${esc(eventTitle(d))}</h1>
      <div class="qr">${await qrSVG(link(), 8)}</div>
      <p class="big">Scan to check in</p>
      <p class="small">Point your phone's camera at the code, then follow the steps. Sila imbas untuk daftar masuk.</p>
    </div><script>addEventListener("load", () => setTimeout(() => print(), 400))<\/script></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const win = window.open(url, "_blank");
  if (!win) { toast("Your browser blocked the new tab. Allow pop-ups for this site, then try again."); return; }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
