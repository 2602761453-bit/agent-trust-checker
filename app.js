// Page UI. Buttons call the same App.page methods the agent's website_* tools call.
import { App } from "./page-state.js";

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function verdictCard(v) {
  const rows = v.checks.map(c =>
    `<li class="${c.pass ? "pass" : "fail"}">${c.pass ? "✓" : "✗"} <strong>${esc(c.id)}</strong> — ${esc(c.evidence)}</li>`).join("");
  return `<div class="verdict"><h3>${esc(v.name)}</h3>
    <div class="score ${esc(v.grade.split(" ")[0])}">${v.score}/100 · ${esc(v.grade)}</div>
    ${v.listPrice ? `<p>List price $${v.listPrice} · delivery ${v.deliveryDays} days</p>` : ""}
    <ul>${rows}</ul></div>`;
}

async function runDemo() {
  const item = $("item").value || "sensor modules";
  const quantity = Number($("qty").value);
  const ceiling = Number($("budget").value);
  const result = await App.page.compareSuppliers({ item, quantity, ceiling });
  if (!result.ok) { $("negotiation").innerHTML = `<p class="fail">${esc(result.reason)}</p>`; return; }
  $("verdicts").innerHTML = result.verdicts.map(verdictCard).join("");
  const n = result.negotiation;
  $("negotiation").innerHTML =
    (result.trap ? `<p class="trap">⚠️ ${esc(result.trap)}</p>` : "") +
    (n.deal
      ? `<h3>Proposed deal (not a purchase)</h3>
         <p>${esc(n.winner)}: ${n.quantity} × $${n.unitPrice} = <strong>$${n.total}</strong>
         under your $${n.ceiling} ceiling, after ${n.rounds.length} rounds.
         Receipt <code>${esc(n.receipt)}</code>. ${esc(n.note)}</p>
         <button id="propose">Record proposed deal…</button> <span id="proposeStatus"></span>`
      : `<p>No deal proposed: ${esc(n.reason)}</p>`) +
    `<p class="hint">${esc(result.disclaimer)}</p>`;
  $("export").disabled = false;
  const propose = $("propose");
  if (propose) propose.addEventListener("click", async () => {
    const supplierId = App.page.suppliers.find(s => s.name === n.winner)?.id;
    if (!confirm(`Record a proposed-deal receipt with ${n.winner} (${n.quantity} × $${n.unitPrice} = $${n.total})?\n\nThis does not buy anything, place an order, or take payment.`)) {
      $("proposeStatus").textContent = "Discarded. Nothing was recorded.";
      return;
    }
    const r = await App.page.proposeDeal({ supplierId, item, quantity, ceiling });
    $("proposeStatus").textContent = r.ok
      ? `Receipt recorded: ${r.receipt.receipt}. No purchase was made.`
      : r.reason;
  });
}

async function checkPeer() {
  const baseUrl = $("peerUrl").value.trim();
  $("peerResult").innerHTML = "<p>Checking…</p>";
  const result = await App.page.checkSite({ baseUrl });
  $("peerResult").innerHTML = result.ok
    ? verdictCard(result) + `<p class="hint">${esc(result.disclaimer)}</p>`
    : `<p class="fail">${esc(result.reason)}</p>`;
}

async function exportReport() {
  if (!confirm("Export the trust report JSON from the last comparison?\n\nNothing is sent anywhere; the file downloads to your device.")) return;
  const r = await App.page.exportReport();
  if (!r.ok) { alert(r.reason); return; }
  const blob = new Blob([JSON.stringify(r.report, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "trust-report.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

$("run").addEventListener("click", runDemo);
$("checkPeer").addEventListener("click", checkPeer);
$("export").addEventListener("click", exportReport);
App.page.loadSuppliers().then(runDemo).catch(() => {});
