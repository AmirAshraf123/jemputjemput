// Guests tab: the wishes guests have left, which the hosts can hide from the wall or delete.
import { $, sb, toast } from "./sb.js";
import { esc, cleanDetails } from "./card.js";

let ctx = null, list = [];
/** ctx: { inv } */
export function setupWishes(c) {
  ctx = c;
  $("waList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-wa]"); if (!b) return;
    const x = list.find((w) => w.id === b.dataset.id); if (!x) return;
    if (b.dataset.wa === "hide") {
      const { error } = await sb.from("wishes").update({ hidden: !x.hidden }).eq("id", x.id);
      if (error) return toast("Couldn't change it: " + error.message);
      x.hidden = !x.hidden; render();
      $("waList").querySelector(`[data-wa="hide"][data-id="${x.id}"]`)?.focus();
      toast(x.hidden ? "Hidden from the wall" : "Shown on the wall");
    } else if (b.dataset.wa === "del") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Delete for good?"; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ""; b.textContent = "Delete"; } }, 4000); return; }
      const { error } = await sb.from("wishes").delete().eq("id", x.id);
      if (error) return toast("Couldn't delete it: " + error.message);
      const i = list.indexOf(x); list.splice(i, 1); render();
      ($("waList").querySelectorAll("[data-wa='hide']")[Math.min(i, list.length - 1)] || $("waTitle")).focus?.();
      toast("Wish deleted");
    }
  });
  load();
}
/** The wishes loaded for this invitation (for the live preview). */
export const wishList = () => list;
export async function load() {
  const on = cleanDetails(ctx.inv.details).wishes === "1";
  const { data, error } = await sb.from("wishes").select("id, name, message, hidden, created_at").eq("invitation_id", ctx.inv.id).order("created_at", { ascending: false });
  if (error) {
    // the table only exists after database update 8
    list = [];
    $("wishAdmin").hidden = !on;
    $("waNote").innerHTML = 'The wishes wall needs a one-time database update. In Supabase, open <b>SQL Editor</b>, paste the contents of <code>supabase/008_wishes.sql</code>, and click <b>Run</b>.';
    $("waList").innerHTML = "";
    return;
  }
  list = data || [];
  $("wishAdmin").hidden = !on && !list.length;
  render();
}
function render() {
  const on = cleanDetails(ctx.inv.details).wishes === "1";
  const shown = list.filter((x) => !x.hidden).length;
  $("waNote").textContent = !list.length ? (on ? "No wishes yet. They'll appear here as guests leave them." : "")
    : `${shown} on the wall${list.length > shown ? `, ${list.length - shown} hidden` : ""}.${on ? "" : " The wall is switched off, so guests can't see them."}`;
  $("waList").innerHTML = list.map((x) => `<li class="${x.hidden ? "is-hidden" : ""}">
      <div><b>${esc(x.name)}</b> <span class="sub">${esc(new Date(x.created_at).toLocaleString("en-SG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))}${x.hidden ? " · hidden" : ""}</span>
        <p>${esc(x.message)}</p></div>
      <div class="wa-tools">
        <button type="button" class="btn sm ghost" data-wa="hide" data-id="${x.id}" aria-label="${x.hidden ? "Show" : "Hide"} the wish from ${esc(x.name)}">${x.hidden ? "Show" : "Hide"}</button>
        <button type="button" class="btn sm ghost" data-wa="del" data-id="${x.id}" aria-label="Delete the wish from ${esc(x.name)}">Delete</button>
      </div></li>`).join("");
}