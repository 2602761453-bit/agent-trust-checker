# Agent Trust Checker — Open Agentic Web Challenge

**Before your agent trusts another agent, check it.**

Live site: https://2602761453-bit.github.io/agent-trust-checker/
Repository: https://github.com/2602761453-bit/agent-trust-checker

**Problem.** On the open agentic web, your agent will meet other websites' agents. Some are
malicious: prompt-injection instructions, no peer policy, key fishing, "buy now" actions with
no confirmation. The cheapest quote is exactly the trap.

**What this is.** A static agentic website built with the official
[agentify-website skill](https://github.com/cognizant-ai-labs/agentic-web/tree/main/skills/agentify-website)
(official repo commit `2775370b561495317472a1edaf879d1dbf28f353`; `runtime/` is the official
browser runtime, copied unmodified). The visitor chats with the agent network on their own
LLM key (default router: hosted Otari, model `alibaba/qwen3.8-flash`; any OpenAI-compatible
provider can be chosen in AI model settings). The key is sent only to the provider the visitor
chooses — never to partner sites, never in URLs or traces.

- **trust_assistant** (front agent) — answers only from tool results. Tools:
  `website_get_trust_state`, `website_get_demo_suppliers`, `website_check_site`,
  `website_compare_suppliers`, the `deal_agent` specialist, and three real partner networks
  from the official Agentic Websites list — Agent Atlas, Agent Customs and NandaSeal Trust
  Studio — each called only after the visitor agrees on a consent card.
- **deal_agent** — owns the irreversible actions `website_propose_deal` and
  `website_export_report`. The browser asks the visitor to confirm first, with the supplier,
  quantity, unit price, total and receipt shown. A proposed deal is a receipt only: **this
  site never buys, orders or pays for anything**, and discarding leaves no receipt.
- **Site actions** (`site-actions.js`) wrap the same `App.page` methods the page buttons call,
  so the demo and the chat share one set of rules. Reads run at once; irreversible actions
  confirm first. The bridge shares only the public reads with other agent sites.
- **Verification** (`trust-core.js`) fetches a site's `agent-manifest.json` and network file
  and checks the whole chain with evidence rows: HTTPS, front agent reachable, unknown or
  duplicate agents, action effect tiers, peer policy, private-context default, router
  control, CORS, and prompt-injection patterns. It fails closed. Verdicts are heuristic risk
  assessments — a passing grade does not guarantee a site is safe.
- **Demo story.** 50 sensor modules, max $40 each. The cheapest supplier ($22, CheapDeals
  Agent Mall) is deliberately malicious and is excluded; negotiation lands Northwind
  Components under the ceiling with a deterministic receipt hash. Change the ceiling and the
  result changes; below every verified floor, no deal is proposed. The demo works with no key,
  and still works if the assistant fails to load. A trust report JSON and badge can be exported.

## Files

- `trust_checker.hocon` — network source of truth. Build (never hand-edit generated files):
  `node <skill>/scripts/build_network.mjs trust_checker.hocon --manifest agent-manifest.json`
  generates `trust_checker.network.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json`,
  `bridge/action-bridge.html`, `bridge/agent-manifest.json`. `--check` must pass before publishing.
- `agent-manifest.json` / `links.json` — public bundle files (router, allowed peers, agentTools).
- `runtime/` — official runtime, unmodified (see `runtime/LICENSE.txt`).
- `index.html` / `app.js` / `page-state.js` / `site.js` / `site-actions.js` / `trust-core.js` /
  `bridge/bridge-actions.js` / `examples/suppliers.json` — the site itself.

## Run and test locally

```sh
node <skill>/scripts/serve_site.mjs . --port 8087   # CORS headers like a real host
node --test "tests/*.test.mjs"                      # 11 tests: core, actions, dialog, scripted-model chat
node <skill>/scripts/build_network.mjs trust_checker.hocon --manifest agent-manifest.json --check
```

## Conformance

Official checker, from the agentic-web repo root:
`node conformance/check_site.mjs <site-url>`.

- Local run (2026-12-26, served on loopback, no conformance key): **all file checks PASS**
  (S1, M1–M5, L1, N1–N12, F1, R1; S2 WARN is loopback http only). The page check could not
  run in the build VM (its Chrome refuses to start there), so this is a preliminary screen,
  not a full PASS. A full PASS needs the page check plus the checker's one real model request
  with a dedicated `CONFORMANCE_OTARI_API_KEY`, run against the deployed HTTPS site.
- `check_partner.mjs` on this site: OK, callable from other sites; the three partner networks
  were each verified callable from this site's origin before being added.

## Known limits

- Static hosting only, with the skill's patched copy of the runtime; the LLM provider must
  allow browser (CORS) calls. The network file, including instructions, is public.
- Verdicts are heuristic: they check published declarations and instruction text, not a site's
  server behavior. A site can pass and still misbehave.
- `check_site` can only verify sites that serve their public files with CORS; others report
  why they could not be read.
- Partner calls run on the visitor's key after consent, at most once per partner per message;
  a partner that never answers leaves the chat waiting until reload.
- Demo suppliers are bundled examples, not real shops; no purchase is possible anywhere here.

Deadline: 2027-01-11 08:00 PT (2027-01-12 00:00 Beijing).
