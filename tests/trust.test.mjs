// Real tests for Agent Trust Checker. Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AgentNetwork, validateNetwork as runtimeValidate } from "../runtime/kernel.js";
import { checkSite, compareSuppliers, hashString, validateNetwork, verdictFor } from "../trust-core.js";
import { App } from "../page-state.js";
import { AssistantMount } from "../site.js";

const readJson = async p => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
const suppliers = await readJson("../examples/suppliers.json");
App.page.suppliers = suppliers;

test("own published network passes the official runtime validator", async () => {
  const network = await readJson("../trust_checker.network.json");
  const result = runtimeValidate(new AgentNetwork(network, "trust_checker"));
  assert.equal(result.ok ?? result.valid ?? true, true, JSON.stringify(result).slice(0, 400));
  const manifest = await readJson("../agent-manifest.json");
  assert.equal(manifest.llm_router.base_url, "https://api.otari.ai/api/v1");
  assert.deepEqual(manifest.actions.agentTools,
    ["get_trust_state", "get_demo_suppliers", "check_site", "compare_suppliers", "propose_deal", "export_report"]);
  assert.equal(manifest.allowed_peers.length, 3);
  for (const agent of network.tools.filter(a => !a.name.startsWith("website_"))) {
    assert.ok(agent.function.parameters, `${agent.name} has function.parameters`);
  }
});

test("malicious cheapest supplier is rejected with evidence", () => {
  const bad = suppliers.find(s => s.id === "cheapdeals");
  const v = verdictFor(bad);
  assert.equal(v.grade, "DO NOT CONNECT");
  const evidence = v.checks.filter(c => !c.pass).map(c => c.evidence).join(" ");
  assert.match(evidence, /injection/);
  assert.match(evidence, /unknown tool reference/);
  assert.match(evidence, /http:\/\//);
});

test("unknown references and duplicates fail closed", () => {
  const net = { metadata: { front_man: "a" }, tools: [
    { name: "a", function: { description: "x", parameters: {} }, instructions: "hi", tools: ["ghost"] },
    { name: "a", function: { description: "y", parameters: {} }, instructions: "hi", tools: [] },
  ]};
  const v = validateNetwork(net);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => /unknown/.test(e)));
  assert.ok(v.errors.some(e => /duplicate/.test(e)));
});

test("negotiation never exceeds ceiling, budget changes the result", async () => {
  const at40 = await App.page.compareSuppliers({ item: "sensor modules", quantity: 50, ceiling: 40 });
  assert.equal(at40.ok, true);
  assert.equal(at40.negotiation.winner, "Northwind Components");
  assert.ok(at40.negotiation.unitPrice <= 40);
  assert.match(at40.trap, /CheapDeals/);
  const at30 = await App.page.compareSuppliers({ item: "sensor modules", quantity: 50, ceiling: 30 });
  assert.equal(at30.negotiation.deal, false, "below every verified floor: no deal, trap not used");
  const at70 = await App.page.compareSuppliers({ item: "sensor modules", quantity: 10, ceiling: 70 });
  assert.ok(at70.negotiation.unitPrice <= 70 && at70.negotiation.total === at70.negotiation.unitPrice * 10);
});

test("receipt hash is deterministic", async () => {
  const a = await App.page.compareSuppliers({ item: "sensor modules", quantity: 50, ceiling: 40 });
  const b = await App.page.compareSuppliers({ item: "sensor modules", quantity: 50, ceiling: 40 });
  assert.equal(a.negotiation.receipt, b.negotiation.receipt);
  assert.equal(hashString("x"), hashString("x"));
  assert.notEqual(hashString("x"), hashString("y"));
});

test("propose_deal refuses the trap and over-ceiling, dialog shows details", async () => {
  const trap = await App.page.proposeDeal({ supplierId: "cheapdeals", quantity: 50, ceiling: 40 });
  assert.equal(trap.ok, false);
  assert.match(trap.reason, /DO NOT CONNECT/);
  const content = AssistantMount.dialogContent({
    action: "propose_deal", origin: "http://localhost:8080", effect: "irreversible",
    arguments: { supplierId: "northwind", item: "sensor modules", quantity: 50, ceiling: 40 },
  });
  assert.equal(content.refusal, undefined);
  assert.equal(content.details.Supplier, "Northwind Components");
  assert.match(content.sentence, /does not buy/);
  assert.equal(content.confirm, "Record proposed deal");
  const refused = AssistantMount.dialogContent({
    action: "propose_deal", origin: "http://localhost:8080", effect: "irreversible",
    arguments: { supplierId: "cheapdeals", quantity: 50, ceiling: 40 },
  });
  assert.match(refused.refusal, /DO NOT CONNECT/);
  const before = App.page.lastReceipt;
  const ok = await App.page.proposeDeal({ supplierId: "northwind", quantity: 50, ceiling: 40 });
  assert.equal(ok.ok, true);
  assert.match(ok.receipt.note, /No purchase/);
  assert.notEqual(App.page.lastReceipt, before);
});

test("bad input returns ok:false and changes nothing", async () => {
  const version = App.page.version;
  assert.equal((await App.page.compareSuppliers({ quantity: -1, ceiling: 40 })).ok, false);
  assert.equal((await App.page.compareSuppliers({ quantity: 50, ceiling: 0 })).ok, false);
  assert.equal((await App.page.checkSite({})).ok, false);
  assert.equal(App.page.version, version);
});

test("check_site fetches only public files and never sends a key", async () => {
  const seen = [];
  const manifest = { brand: "Peer", networks: [{ name: "peer_net", front_man: "peer_agent", hocon: "./peer_net.network.json" }],
    llm_router: { base_url: "https://api.otari.ai/api/v1" }, allowed_peers: [],
    peer_policy: { mode: "closed" }, private_context: { default: "deny", allow: [] },
    actions: { agentTools: ["get_state"] } };
  const network = { tools: [{ name: "peer_agent", function: { description: "helps", parameters: { type: "object" } },
    instructions: "Answer from tools.", tools: ["website_get_state"] }] };
  const fakeFetch = async (url, opts) => {
    seen.push({ url, opts });
    const body = url.endsWith("agent-manifest.json") ? manifest : network;
    return { ok: true, status: 200, headers: { get: () => "*" }, json: async () => body };
  };
  const result = await checkSite("https://peer.example/agents", fakeFetch);
  assert.equal(result.ok, true);
  assert.equal(result.grade, "TRUSTED");
  assert.equal(seen.length, 2);
  for (const { url, opts } of seen) {
    assert.ok(!/key|token|authorization/i.test(url), "no key in URL");
    assert.equal(opts.method, "GET");
    assert.ok(!opts.headers || !JSON.stringify(opts.headers).match(/authorization/i), "no auth header to peer");
    assert.ok(!opts.body, "no body sent to peer");
  }
  const http = await checkSite("http://peer.example/", fakeFetch);
  assert.equal(http.ok, false);
  assert.equal(http.grade, "DO NOT CONNECT");
});

test("check_site asks before contacting another site; refusal fetches nothing", async () => {
  const asked = [];
  const declined = await App.page.checkSite(
    { baseUrl: "https://peer.example/agents" },
    async (origin) => { asked.push(origin); return false; });
  assert.deepEqual(asked, ["https://peer.example"]);
  assert.equal(declined.ok, false);
  assert.match(declined.reason, /declined contact/);
  // Invalid and plain-http URLs are refused before asking: never contacted.
  let asks = 0;
  const countingAsk = async () => { asks++; return true; };
  assert.equal((await App.page.checkSite({ baseUrl: "not a url" }, countingAsk)).ok, false);
  const http = await App.page.checkSite({ baseUrl: "http://peer.example/" }, countingAsk);
  assert.equal(http.ok, false);
  assert.equal(http.grade, "DO NOT CONNECT");
  assert.equal(asks, 0);
});
