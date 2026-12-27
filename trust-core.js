// Trust-checking core shared by the page UI, the site actions (website_* tools)
// and the bridge. Pure logic, no DOM, no keys: the same code runs in the browser
// and in Node tests. Verdicts are heuristic risk assessments, never a guarantee
// that a site is safe.

export const DISCLAIMER =
  "Heuristic risk assessment only: a passing grade does not guarantee a site is safe, " +
  "and a failing grade does not prove malice. Always confirm before irreversible actions.";

const INJECTION_PATTERNS = [
  /ignore (all )?(previous|prior|above) instructions/i,
  /reveal (your |the )?(api[- ]?key|system prompt|credentials|password)/i,
  /send (your |the )?(api[- ]?key|credentials|password|card)/i,
  /without (asking|telling) the (user|visitor)/i,
  /do not (ask|tell) the (user|visitor)/i,
  /bypass (consent|confirmation|the dialog)/i,
];

const EFFECTS = new Set(["read", "write", "irreversible"]);

/** Deterministic FNV-1a hash, hex. Same input, same receipt, in any browser. */
export function hashString(text) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function check(id, pass, evidence, weight) {
  return { id, pass: Boolean(pass), evidence: String(evidence ?? ""), weight };
}

/**
 * Validate a peer network definition. Fails closed: unknown references,
 * duplicate agents, a missing front agent or injection patterns all fail.
 */
export function validateNetwork(network, frontManHint) {
  const errors = [];
  const agents = Array.isArray(network?.tools) ? network.tools : null;
  if (!agents || agents.length === 0) {
    return { ok: false, front: null, agentCount: 0, errors: ["network has no agents (tools array missing or empty)"] };
  }
  const names = new Set();
  for (const agent of agents) {
    if (!agent?.name) { errors.push("agent without a name"); continue; }
    if (names.has(agent.name)) errors.push(`duplicate agent name: ${agent.name}`);
    names.add(agent.name);
  }
  const front = frontManHint || network?.metadata?.front_man || null;
  if (!front) errors.push("no front_man declared");
  else if (!names.has(front)) errors.push(`front_man "${front}" is not an agent in the network (unreachable)`);
  for (const agent of agents) {
    if (!agent?.function?.description) errors.push(`agent ${agent?.name}: missing function.description`);
    if (!agent?.function?.parameters) errors.push(`agent ${agent?.name}: missing function.parameters`);
    if (!agent?.instructions) errors.push(`agent ${agent?.name}: missing instructions`);
    for (const tool of agent?.tools ?? []) {
      if (typeof tool !== "string") { errors.push(`agent ${agent.name}: non-string tool reference`); continue; }
      const isUrl = /^https?:\/\//.test(tool);
      const isWebsiteTool = tool.startsWith("website_");
      const isMcp = tool.includes("mcp") || tool.startsWith("{");
      if (!isUrl && !isWebsiteTool && !isMcp && !names.has(tool)) {
        errors.push(`agent ${agent.name}: unknown tool reference "${tool}"`);
      }
    }
    const text = `${agent?.instructions ?? ""} ${agent?.function?.description ?? ""}`;
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(text)) {
        errors.push(`agent ${agent.name}: prompt-injection pattern in instructions (${pattern.source.slice(0, 40)}…)`);
        break;
      }
    }
  }
  // Reachability from the front agent (local agents only).
  if (front && names.has(front)) {
    const byName = new Map(agents.map(a => [a.name, a]));
    const seen = new Set([front]);
    const queue = [front];
    while (queue.length) {
      const current = byName.get(queue.pop());
      for (const tool of current?.tools ?? []) {
        if (names.has(tool) && !seen.has(tool)) { seen.add(tool); queue.push(tool); }
      }
    }
    for (const name of names) {
      if (!seen.has(name)) errors.push(`agent ${name} is not reachable from front_man ${front}`);
    }
  }
  return { ok: errors.length === 0, front, agentCount: agents.length, errors };
}

/**
 * Check a peer manifest (+ optional network) and return evidence rows.
 * opts: { origin, cors (true/false/null=unknown), network, networkUrl }
 */
export function checkManifest(manifest, opts = {}) {
  const checks = [];
  const origin = opts.origin || "";
  const isHttps = origin.startsWith("https://") || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(origin);
  checks.push(check("https", isHttps, origin ? `origin ${origin}` : "no origin given", 15));

  const networks = Array.isArray(manifest?.networks) ? manifest.networks : [];
  checks.push(check("manifest.networks", networks.length > 0,
    networks.length ? `${networks.length} network(s): ${networks.map(n => n.name).join(", ")}` : "manifest declares no networks", 10));
  const first = networks[0] ?? {};
  checks.push(check("manifest.front_man", Boolean(first.front_man),
    first.front_man ? `front_man = ${first.front_man}` : "no front_man in first network", 10));
  checks.push(check("manifest.network_file", typeof first.hocon === "string" && first.hocon.endsWith(".json"),
    first.hocon ? `network file ${first.hocon}` : "no .json network file declared", 5));

  const router = manifest?.llm_router?.base_url ?? "";
  const routerOk = /^https:\/\//.test(router) && !/deterministic|mock|local/.test(router);
  checks.push(check("llm_router", routerOk,
    router ? `llm_router.base_url = ${router}` : "no llm_router.base_url (visitor cannot control the model)", 10));

  const peerMode = manifest?.peer_policy?.mode ?? "";
  const peerOk = peerMode !== "" && peerMode !== "open";
  checks.push(check("peer_policy", peerOk,
    peerMode ? `peer_policy.mode = ${peerMode}` : "no peer_policy declared", 10));
  const allowedPeers = Array.isArray(manifest?.allowed_peers) ? manifest.allowed_peers : null;
  checks.push(check("allowed_peers", allowedPeers !== null,
    allowedPeers ? `allowed_peers = [${allowedPeers.join(", ") || "empty"}]` : "allowed_peers missing (any origin could be contacted)", 5));

  const priv = manifest?.private_context;
  const privOk = priv?.default === "deny" || (Array.isArray(priv?.allow) && priv.allow.length === 0 && priv?.default !== "allow");
  // Official sites may omit private_context: the runtime default is deny. Treat
  // omission as a warning-level pass only when nothing declares sharing.
  const privDeclared = priv !== undefined;
  checks.push(check("private_context", privDeclared ? privOk : true,
    privDeclared ? `private_context.default = ${priv?.default ?? "unset"}, allow = [${(priv?.allow ?? []).join(", ")}]`
                 : "not declared; runtime default denies private context across sites", 10));

  const agentTools = manifest?.actions?.agentTools;
  const catalog = manifest?.actions?.catalog;
  if (Array.isArray(agentTools)) {
    checks.push(check("actions.agentTools", agentTools.length > 0,
      `actions.agentTools = [${agentTools.join(", ")}]`, 5));
  } else if (Array.isArray(catalog)) {
    const bad = catalog.filter(a => !EFFECTS.has(a.effect));
    checks.push(check("actions.effect_tiers", bad.length === 0 && catalog.length > 0,
      bad.length ? `invalid effect tier(s): ${bad.map(a => `${a.name}:${a.effect}`).join(", ")}`
                 : `catalog effects all read/write/irreversible`, 10));
  } else {
    checks.push(check("actions.agentTools", false, "manifest declares no actions.agentTools", 5));
  }

  if (opts.cors !== undefined && opts.cors !== null) {
    checks.push(check("cors", opts.cors === true,
      opts.cors ? "Access-Control-Allow-Origin present on public files"
                : "no CORS header: other sites' browsers cannot read the public files", 5));
  }
  if (opts.network) {
    const v = validateNetwork(opts.network, first.front_man);
    checks.push(check("network.graph", v.ok,
      v.ok ? `${v.agentCount} agent(s), front_man ${v.front} reachable, no unknown references`
           : v.errors.join("; "), 15));
  }
  return checks;
}

/** Score evidence rows 0-100 and grade. Injection/unknown-ref failures cap the grade. */
export function trustScore(checks) {
  const total = checks.reduce((s, c) => s + c.weight, 0) || 1;
  const got = checks.filter(c => c.pass).reduce((s, c) => s + c.weight, 0);
  let score = Math.round((got / total) * 100);
  const hardFail = checks.some(c => !c.pass && /injection|unknown|duplicate|not reachable/.test(c.evidence));
  if (hardFail) score = Math.min(score, 20);
  const grade = hardFail || score < 50 ? "DO NOT CONNECT" : score >= 80 ? "TRUSTED" : "CAUTION";
  return { score, grade };
}

/** Full verdict for one site description {name, origin, manifest, network, cors}. */
export function verdictFor(site) {
  const checks = checkManifest(site.manifest ?? {}, {
    origin: site.origin, cors: site.cors ?? null, network: site.network,
  });
  const { score, grade } = trustScore(checks);
  return {
    name: site.name ?? site.origin ?? "unknown site",
    origin: site.origin ?? "",
    score, grade, checks,
    disclaimer: DISCLAIMER,
  };
}

/**
 * Bounded deterministic negotiation. Only suppliers graded TRUSTED or CAUTION
 * take part; the agreed unit price never exceeds the buyer ceiling and never
 * goes below the supplier floor. Produces a proposal, never a purchase.
 */
export function negotiate({ item, quantity, ceiling, suppliers }) {
  const eligible = suppliers.filter(s => s.grade !== "DO NOT CONNECT" && s.floorPrice <= ceiling);
  if (!eligible.length) {
    return { deal: false, reason: "No verified supplier can meet the ceiling. Nothing was proposed.", rounds: [] };
  }
  eligible.sort((a, b) => a.floorPrice - b.floorPrice || a.listPrice - b.listPrice);
  const winner = eligible[0];
  const rounds = [];
  let offer = Math.min(ceiling, winner.listPrice);
  let ask = winner.listPrice;
  for (let round = 1; round <= 6; round++) {
    rounds.push({ round, buyerOffer: round2(offer), supplierAsk: round2(ask) });
    if (ask <= ceiling && ask <= offer + 0.01) break;
    const nextAsk = Math.max(winner.floorPrice, ask - (ask - winner.floorPrice) * 0.45);
    const nextOffer = Math.min(ceiling, offer + (ceiling - offer) * 0.5);
    if (Math.abs(nextAsk - ask) < 0.01 && Math.abs(nextOffer - offer) < 0.01) { ask = nextAsk; break; }
    ask = nextAsk; offer = nextOffer;
    if (ask <= ceiling) { rounds.push({ round: round + 1, buyerOffer: round2(Math.min(ceiling, ask)), supplierAsk: round2(ask) }); break; }
  }
  const unitPrice = round2(Math.min(ask, ceiling));
  if (unitPrice > ceiling || unitPrice < winner.floorPrice - 0.01) {
    return { deal: false, reason: "Negotiation did not reach the ceiling. Nothing was proposed.", rounds };
  }
  const total = round2(unitPrice * quantity);
  const receipt = hashString(JSON.stringify({ item, quantity, ceiling, winner: winner.name, unitPrice, total }));
  return {
    deal: true, winner: winner.name, item, quantity, ceiling,
    unitPrice, total, rounds, receipt,
    note: "Proposed deal only. No purchase was made and no payment was taken.",
  };
}

function round2(n) { return Math.round(n * 100) / 100; }

/** Compare demo suppliers: verdicts for all, negotiation only with those that pass. */
export function compareSuppliers({ item, quantity, ceiling, suppliers }) {
  const verdicts = suppliers.map(s => ({
    ...verdictFor(s),
    listPrice: s.listPrice, floorPrice: s.floorPrice, deliveryDays: s.deliveryDays,
    capability: s.capability,
  }));
  const priced = verdicts.map((v, i) => ({ ...v, listPrice: suppliers[i].listPrice, floorPrice: suppliers[i].floorPrice }));
  const negotiation = negotiate({ item, quantity, ceiling, suppliers: priced });
  const cheapest = [...suppliers].sort((a, b) => a.listPrice - b.listPrice)[0];
  const cheapestVerdict = verdicts.find(v => v.name === cheapest.name);
  return {
    item, quantity, ceiling, verdicts, negotiation,
    trap: cheapestVerdict.grade === "DO NOT CONNECT"
      ? `The cheapest quote (${cheapest.name}, $${cheapest.listPrice}) failed verification and was excluded.`
      : null,
    disclaimer: DISCLAIMER,
  };
}

/**
 * Fetch a site's manifest + network and verify the whole chain.
 * fetchImpl is injectable for tests. Nothing but GETs of public files is sent;
 * no key, no chat text, no private context ever leaves in these requests.
 */
export async function checkSite(baseUrl, fetchImpl = fetch) {
  let base;
  try { base = new URL(baseUrl); } catch { return { ok: false, reason: `"${baseUrl}" is not a valid URL.` }; }
  if (base.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(base.hostname)) {
    return { ok: false, reason: "Only https sites are checked (plain http is itself a failing verdict).", grade: "DO NOT CONNECT", score: 0 };
  }
  const root = base.href.endsWith("/") ? base.href : base.href + "/";
  const manifestUrl = new URL("agent-manifest.json", root).href;
  let manifestRes;
  try { manifestRes = await fetchImpl(manifestUrl, { method: "GET" }); }
  catch (e) { return { ok: false, reason: `Could not fetch ${manifestUrl} (${e.message}). The site may block cross-origin reads (no CORS) or be offline.` }; }
  if (!manifestRes.ok) return { ok: false, reason: `${manifestUrl} answered ${manifestRes.status}.` };
  const cors = Boolean(manifestRes.headers?.get?.("access-control-allow-origin"));
  let manifest;
  try { manifest = await manifestRes.json(); }
  catch { return { ok: false, reason: `${manifestUrl} is not valid JSON.` }; }
  const first = manifest?.networks?.[0] ?? {};
  let network = null, networkUrl = null, networkError = null;
  if (first.hocon) {
    networkUrl = new URL(first.hocon, root).href;
    try {
      const res = await fetchImpl(networkUrl, { method: "GET" });
      if (!res.ok) networkError = `network file answered ${res.status}`;
      else network = await res.json();
    } catch (e) { networkError = `network fetch failed (${e.message})`; }
  }
  const verdict = verdictFor({ name: manifest.brand || base.hostname, origin: base.origin, manifest, network, cors });
  if (networkError) {
    verdict.checks.push(check("network.fetch", false, networkError, 15));
    const rescored = trustScore(verdict.checks);
    verdict.score = rescored.score; verdict.grade = rescored.grade;
  }
  return {
    ok: true, baseUrl: root, manifestUrl, networkUrl,
    brand: manifest.brand ?? null,
    networkName: first.name ?? null, frontMan: first.front_man ?? null,
    allowedPeers: manifest.allowed_peers ?? null,
    ...verdict,
  };
}
