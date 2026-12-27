# Devpost submission draft (paste-ready)

**Title:** Agent Trust Checker — before your agent trusts another agent, check it

**Tagline:** Verify agentic websites with evidence, exclude the malicious cheapest quote, and
negotiate a proposed deal only with sites that pass. It never buys anything.

**What it does:** A static agentic website built with the official agentify-website skill and
runtime. The front agent answers only from real site-action tool results
(get_trust_state / get_demo_suppliers / check_site / compare_suppliers), a specialist owns the
irreversible propose_deal and export_report actions behind a confirmation dialog, and three
real partner networks from the official Agentic Websites list (Agent Atlas, Agent Customs,
NandaSeal Trust Studio) are called only after visitor consent, on the visitor's own key, which
never reaches partners. check_site fetches any site's manifest + network and verifies the
whole chain — HTTPS, front agent reachable, unknown/duplicate agents, effect tiers, peer
policy, private-context default, router control, CORS, injection patterns — with evidence
rows, a 0–100 score and a grade, failing closed. Verdicts are heuristic risk assessments, not
safety guarantees. The no-key demo tells the trap story: the cheapest supplier is malicious
and gets excluded; changing the ceiling changes the outcome. Trust report JSON + badge export.

**Built with:** HTML/CSS/ES modules, official agentify-website runtime (unmodified),
Neuro SAN-style network HOCON → JSON, hosted Otari default router (visitor BYOK).

**Challenges:** Making trust checks meaningful from published files alone, and keeping the
chat, the demo buttons and the bridge on one set of rules so the agent can never do what the
page would refuse.

**Accomplishments:** Official conformance file checks all PASS locally; 11 Node tests including
a scripted-model chat that really calls the tools and a decline-changes-nothing confirmation
test; three live partner networks verified callable and consent-gated.

**What's next:** Signed manifests, reputation attestations, MCP tool verification.

## Remaining steps for Qeen (only you can do these)
1. Register on Devpost + Join Hackathon: https://cognizant-agenticweb.devpost.com/ (free).
   Optionally claim Otari credits after registration.
2. Deploy is handled by Muse (GitHub Pages). Verify https://2602761453-bit.github.io/agent-trust-checker/
3. Record <2 min demo video from DEMO_SCRIPT.md (your own voice), upload public to YouTube.
4. Take 1–3 screenshots of the site.
5. Submit on Devpost before 2027-01-12 00:00 Beijing time: site URL, description above,
   video link, screenshots.
