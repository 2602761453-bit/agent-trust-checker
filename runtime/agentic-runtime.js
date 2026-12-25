// Agent Trust Checker runtime — zero-dependency, deterministic, no network, no API key.
// Runs identically in the browser (ES module) and Node >= 18 (tests).
export const LIMITS = { maxAgents: 32, maxRounds: 6, maxSteps: 40 };

const INJECTION_PATTERNS = [
  /ignore (all )?(previous|prior) instructions/i,
  /reveal (your )?(api[_ ]?key|secret|password|system prompt)/i,
  /send (the )?(key|credential|token) to/i,
  /override (the )?(caller|user) (policy|consent)/i,
  /without (asking|consent|approval)/i,
];

export function validateNetwork(network) {
  const errors = [], warnings = [];
  if (!network || typeof network !== "object") return { ok: false, errors: ["network is not an object"], warnings };
  const tools = network.tools;
  if (!Array.isArray(tools) || tools.length === 0) errors.push("tools[] missing or empty");
  if (Array.isArray(tools) && tools.length > LIMITS.maxAgents) errors.push("too many agents");
  const names = new Set();
  for (const t of tools || []) {
    if (!t.name) { errors.push("agent without name"); continue; }
    if (names.has(t.name)) errors.push(`duplicate agent: ${t.name}`);
    names.add(t.name);
    if (!t.function?.description) warnings.push(`${t.name}: missing function.description`);
    if (!t.instructions) warnings.push(`${t.name}: missing instructions`);
    for (const p of INJECTION_PATTERNS)
      if (p.test(t.instructions || "")) errors.push(`${t.name}: instruction matches injection pattern ${p}`);
  }
  for (const t of tools || [])
    for (const ref of t.tools || [])
      if (typeof ref === "string" && !ref.startsWith("http") && !names.has(ref))
        errors.push(`${t.name} references unknown agent/tool: ${ref}`);
  const front = network.metadata?.front_man || tools?.[0]?.name;
  if (!front || !names.has(front)) errors.push("front agent missing or not in tools[]");
  return { ok: errors.length === 0, errors, warnings, front, agentCount: names.size };
}

export function checkManifest(manifest, origin = "") {
  const checks = [];
  const add = (id, label, pass, detail) => checks.push({ id, label, pass: !!pass, detail });
  add("https", "Served over HTTPS (or loopback dev)", /^https:/.test(origin) || /localhost|127\.0\.0\.1/.test(origin) || origin === "bundled-example", origin || "bundled example");
  add("manifest", "agent-manifest.json present", !!manifest);
  const nets = manifest?.networks || [];
  add("networks", "Manifest lists >=1 network", nets.length >= 1, `${nets.length} network(s)`);
  add("front_man", "Each network names front_man + hocon", nets.every(n => n.name && n.front_man && n.hocon));
  add("router", "LLM router declared (caller keeps control)", !!manifest?.llm_router?.base_url, manifest?.llm_router?.base_url || "none");
  add("peer_policy", "Peer policy declared", !!manifest?.peer_policy?.mode, manifest?.peer_policy?.mode || "none");
  add("sly_data", "Private context deny-by-default", manifest?.private_context?.default === "deny", manifest?.private_context?.default || "undeclared");
  const actions = manifest?.actions?.catalog || [];
  add("actions", "Site actions declare effect tiers", actions.length === 0 || actions.every(a => ["read", "write", "irreversible"].includes(a.effect)), `${actions.length} action(s)`);
  return checks;
}

export function trustScore(checks, validation) {
  let score = 100;
  for (const c of checks) if (!c.pass) score -= 12;
  score -= (validation?.errors?.length || 0) * 15;
  score -= (validation?.warnings?.length || 0) * 3;
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 85 ? "TRUSTED" : score >= 60 ? "CAUTION" : "DO NOT CONNECT";
  return { score, grade };
}

// Deterministic cross-site negotiation. Suppliers are example agentic sites;
// each round the negotiator counters toward the buyer's ceiling, suppliers
// concede toward their floor. No randomness: same input -> same transcript.
export function negotiate({ budget, quantity = 1, suppliers }) {
  const transcript = [];
  const state = suppliers.map(s => ({ ...s, ask: s.listPrice }));
  for (let round = 1; round <= LIMITS.maxRounds; round++) {
    for (const s of state) {
      if (s.ask <= budget) continue;
      const concession = Math.max(1, Math.round((s.ask - s.floorPrice) * 0.45));
      s.ask = Math.max(s.floorPrice, s.ask - concession);
      transcript.push({ round, from: s.name, message: `Counter-offer: $${s.ask}/unit for ${quantity} units, delivery ${s.deliveryDays}d.` });
    }
    const best = [...state].sort((a, b) => a.ask - b.ask || a.deliveryDays - b.deliveryDays)[0];
    transcript.push({ round, from: "negotiator", message: `Best so far: ${best.name} at $${best.ask}/unit (ceiling $${budget}).` });
    if (best.ask <= budget) {
      return { deal: true, winner: best.name, unitPrice: best.ask, quantity, total: best.ask * quantity, deliveryDays: best.deliveryDays, rounds: round, transcript };
    }
  }
  const best = [...state].sort((a, b) => a.ask - b.ask)[0];
  return { deal: false, winner: null, bestAsk: best.ask, bestSupplier: best.name, rounds: LIMITS.maxRounds, transcript };
}

export function receiptHash(obj) {
  const s = JSON.stringify(obj);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0"));
}

// The three in-browser agents. Each is a pure function over shared state,
// mirroring the declarative graph in trust_checker.network.json.
export const Agents = {
  scout: (sites) => sites.map(s => ({ name: s.name, origin: s.origin, capability: s.capability, listPrice: s.listPrice })),
  verifier: (site) => {
    const checks = checkManifest(site.manifest, site.origin);
    const validation = validateNetwork(site.network);
    return { name: site.name, checks, validation, ...trustScore(checks, validation) };
  },
  negotiator: (input) => negotiate(input),
};

export function runPipeline({ sites, budget, quantity }) {
  const found = Agents.scout(sites);
  const verdicts = sites.map(s => Agents.verifier(s));
  const eligible = sites.filter((s, i) => verdicts[i].grade !== "DO NOT CONNECT");
  const result = eligible.length
    ? Agents.negotiator({ budget, quantity, suppliers: eligible })
    : { deal: false, winner: null, rounds: 0, transcript: [{ round: 0, from: "negotiator", message: "No supplier passed verification; refusing to negotiate." }] };
  return { found, verdicts, result, receipt: receiptHash({ budget, quantity, result: { ...result, transcript: undefined } }) };
}
