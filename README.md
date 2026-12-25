# Agent Trust Checker — Open Agentic Web Challenge

**Problem.** On the open agentic web, your agent will meet other websites' agents. Some will be
malicious: prompt-injection instructions, no peer policy, credentials fishing, "buy now" actions
with no effect tiers. The cheapest quote is exactly the trap.

**What this is.** A pure static agentic website (no server, no paid API, zero key by default) with
three in-browser agents declared as data in `trust_checker.network.json`:

- **scout** — discovers peer agentic sites and their published capabilities/prices.
- **verifier** — checks each peer against MVP Profile 0.3: HTTPS, manifest shape, `front_man`,
  caller-controlled LLM router, peer policy, private-context deny-by-default, action effect tiers,
  graph integrity (duplicate/unknown agents), and prompt-injection patterns in instructions.
  Scores 0–100: TRUSTED / CAUTION / DO NOT CONNECT. Fails closed.
- **negotiator** — bounded (≤6 rounds), deterministic counter-offer negotiation, only with sites
  that pass verification, never above the buyer's ceiling, outputting a proposed deal + receipt
  hash for human confirmation. It never purchases.

Cross-site contact requires an explicit consent card naming the origins. Private context is
deny-by-default; BYOK keys (optional) stay in the caller's browser and are never sent to peers.

## Conformance artifacts (MVP Profile 0.3)
- `agent-manifest.json` — networks, front_man, router, peer policy, private-context default, action catalog with effect tiers.
- `trust_checker.network.json` — resolved, data-only Neuro SAN-style network (orchestrator + scout/verifier/negotiator).
- `links.json` — peer-network link map (empty: peers are user-supplied/consented at runtime).
- `runtime/agentic-runtime.js` — zero-dependency ES module runtime; runs in browser and Node.
- `index.html` / `app.js` — interactive interface + optional BYOK settings.
- `examples/suppliers.json` — three bundled example supplier sites (one deliberately malicious).

## Run locally
```sh
cd cognizant-agentic
python3 -m http.server 8080   # then open http://127.0.0.1:8080/
node tests/run-tests.mjs      # deterministic test suite
```
Deploy: any static HTTPS host with CORS `Access-Control-Allow-Origin: *` on the JSON artifacts
(e.g. GitHub Pages). Deadline: 2027-01-11 08:00 PT (2027-01-12 00:00 Beijing).

## Demo story
Goal: 50 sensor modules, max $40/unit. Scout finds three suppliers; the cheapest ($22) is
CheapDeals Agent Mall — verifier rejects it (plain HTTP, injection instruction, unknown agent
reference, undeclared private-context policy, invalid action effect). Negotiator deals only with
verified suppliers and lands Northwind Components under ceiling, with a receipt hash.
