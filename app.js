import { runPipeline, checkManifest, trustScore } from "./runtime/agentic-runtime.js";
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let pending = null;

$("run").onclick = async () => {
  const sites = await (await fetch("examples/suppliers.json")).json();
  $("consentText").textContent = `Contact ${sites.length} peer origins (${sites.map(s=>s.origin).join(", ")}) to read their public manifests? No credentials or private context will be sent.`;
  $("consent").hidden = false;
  pending = () => render(sites);
};
$("approve").onclick = () => { $("consent").hidden = true; pending?.(); };
$("deny").onclick = () => { $("consent").hidden = true; $("trace").innerHTML = "<li>Consent denied — no peer was contacted. Fail closed.</li>"; };

function render(sites) {
  const budget = +$("budget").value, quantity = +$("qty").value;
  const { found, verdicts, result, receipt } = runPipeline({ sites, budget, quantity });
  $("trace").innerHTML =
    `<li><b>scout</b> discovered ${found.length} sites: ${found.map(f=>esc(f.name)+" ($"+f.listPrice+")").join(", ")}</li>` +
    verdicts.map(v=>`<li><b>verifier</b> ${esc(v.name)}: ${v.score}/100 — ${esc(v.grade)}</li>`).join("") +
    `<li><b>negotiator</b> ${result.deal ? `deal with ${esc(result.winner)} at $${result.unitPrice}/unit` : "no deal within ceiling"} in ${result.rounds} round(s)</li>`;
  $("verdicts").innerHTML = verdicts.map(v => `<div class="verdict"><div class="score ${v.grade.split(" ")[0]}">${v.score}</div>
    <b>${esc(v.name)}</b><br>${esc(v.grade)}<ul>${v.checks.map(c=>`<li class="${c.pass?"pass":"fail"}">${c.pass?"✓":"✗"} ${esc(c.label)}${c.detail?" — "+esc(c.detail):""}</li>`).join("")}
    ${v.validation.errors.map(e=>`<li class="fail">✗ ${esc(e)}</li>`).join("")}</ul></div>`).join("");
  $("negotiation").innerHTML = "<ol>" + result.transcript.map(t=>`<li>[round ${t.round}] <b>${esc(t.from)}</b>: ${esc(t.message)}</li>`).join("") + "</ol>" +
    (result.deal ? `<p><b>Proposed deal (human confirms, nothing purchased):</b> ${result.quantity} × $${result.unitPrice} = <b>$${result.total}</b> from ${esc(result.winner)}, delivery ${result.deliveryDays} days. Receipt hash <code>${receipt}</code></p>`
                 : `<p>No verified supplier met the $${budget} ceiling. Best verified ask: $${result.bestAsk ?? "—"}.</p>`);
}

$("checkPeer").onclick = async () => {
  const base = $("peerUrl").value.trim().replace(/\/$/,"");
  if (!base) return;
  $("peerResult").textContent = "Fetching manifest…";
  try {
    const manifest = await (await fetch(base + "/agent-manifest.json")).json();
    const checks = checkManifest(manifest, base);
    const { score, grade } = trustScore(checks, { errors: [], warnings: [] });
    $("peerResult").textContent = `Score ${score}/100 — ${grade}\n` + checks.map(c=>`${c.pass?"✓":"✗"} ${c.label}${c.detail?" — "+c.detail:""}`).join("\n");
  } catch (e) { $("peerResult").textContent = "Could not fetch manifest (CORS or network): " + e.message + "\nFail closed: do not connect."; }
};

const saved = JSON.parse(localStorage.getItem("byok") || "null");
if (saved) { $("byokUrl").value = saved.url||""; $("byokModel").value = saved.model||""; $("byokStatus").textContent = "Saved profile present (key hidden)."; }
$("saveByok").onclick = () => { localStorage.setItem("byok", JSON.stringify({url:$("byokUrl").value, model:$("byokModel").value, key:$("byokKey").value})); $("byokKey").value=""; $("byokStatus").textContent="Saved in this browser only."; };
$("clearByok").onclick = () => { localStorage.removeItem("byok"); $("byokStatus").textContent="Deleted."; };
