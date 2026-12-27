// Integration: the real runtime drives the front agent with a scripted model.
// Proves the chat really calls website_* tools, propose_deal needs confirmation,
// and declining changes nothing. Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "./scripted_model.mjs";
import { App } from "../page-state.js";
import { registerActions } from "../site-actions.js";

const BASE = "http://localhost:8087";
const readJson = async p => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
App.page.suppliers = await readJson("../examples/suppliers.json");

async function setup(model, confirm) {
  const config = await readJson("../trust_checker.network.json");
  const manifest = await readJson("../agent-manifest.json");
  const network = new AgentNetwork(config, "trust_checker");
  const registry = new ActionRegistry();
  await registerActions({ register: registry.register.bind(registry, { base: BASE, network: "trust_checker" }) });
  const ctx = {
    network, manifest, actions: registry, baseOrigin: BASE,
    displayOrigin: new URL(BASE).host, trace: new TraceBus(), isTop: true,
    frontMan: network.findFrontMan(), history: [], llm: model,
    confirmWebsiteActions: confirm,
  };
  return { ctx, network, registry };
}

test("front agent really calls website_compare_suppliers and answers from it", async () => {
  const model = new ScriptedModel([
    { tool: "website_compare_suppliers", arguments: { item: "sensor modules", quantity: 50, ceiling: 40 } },
    { text: "Northwind Components wins under $40; CheapDeals is the trap." },
  ]);
  const { ctx } = await setup(model, async () => true);
  const result = await runAgent(ctx, ctx.frontMan,
    "Compare the demo suppliers for 50 sensor modules under $40 each.", null, []);
  assert.ok(model.toolNames(0).includes("website_compare_suppliers"));
  const toolResult = model.toolResults(1)[0];
  assert.equal(toolResult.status, "succeeded");
  assert.match(JSON.stringify(toolResult), /Northwind/);
  assert.match(JSON.stringify(toolResult), /DO NOT CONNECT/);
  assert.match(result.text, /Northwind/);
});

test("propose_deal is hidden without confirmation; declining changes nothing", async () => {
  const model = new ScriptedModel([]);
  const noConfirm = await setup(model, undefined);
  const spec = noConfirm.network.getAgentSpec("deal_agent");
  const table = await buildToolTable(noConfirm.ctx, spec, [], null);
  assert.equal(table.toolByName.get("website_propose_deal"), undefined);

  const declining = await setup(model, async () => false);
  const table2 = await buildToolTable(declining.ctx, declining.network.getAgentSpec("deal_agent"), [], null);
  const entry = table2.toolByName.get("website_propose_deal");
  assert.ok(entry, "propose_deal offered when confirmation is available");
  const before = App.page.lastReceipt;
  const receipt = await dispatchToolCall(declining.ctx, entry,
    { supplierId: "northwind", item: "sensor modules", quantity: 50, ceiling: 40 }, null, []);
  assert.equal(receipt.status, "cancelled");
  assert.equal(App.page.lastReceipt, before, "discard leaves state unchanged, no receipt");
});

test("propose_deal with confirmation records a receipt and buys nothing", async () => {
  const model = new ScriptedModel([]);
  const approving = await setup(model, async () => true);
  const table = await buildToolTable(approving.ctx, approving.network.getAgentSpec("deal_agent"), [], null);
  const entry = table.toolByName.get("website_propose_deal");
  const receipt = await dispatchToolCall(approving.ctx, entry,
    { supplierId: "northwind", item: "sensor modules", quantity: 50, ceiling: 40 }, null, []);
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.ok, true);
  assert.match(receipt.result.receipt.note, /No purchase/);
});
