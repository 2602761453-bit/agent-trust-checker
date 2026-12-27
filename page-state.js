// Page state and operations, shared by the page buttons and the agent's
// website_* tools (site-actions.js). One set of rules: bad input returns
// {ok:false, reason} and changes nothing; nothing here ever purchases.
import { checkSite, compareSuppliers, verdictFor, hashString, DISCLAIMER } from "./trust-core.js";

const SUPPLIERS_URL = new URL("examples/suppliers.json", import.meta.url).href;

export class App {
  static page = {
    suppliers: null,
    lastComparison: null,
    lastReceipt: null,
    version: 0,

    async loadSuppliers() {
      if (!this.suppliers) {
        const res = await fetch(SUPPLIERS_URL);
        this.suppliers = await res.json();
      }
      return this.suppliers;
    },

    /** Read: what this site is, its demo suppliers, peers and limits. */
    async getState() {
      const suppliers = await this.loadSuppliers();
      return {
        ok: true,
        site: "Agent Trust Checker",
        headline: "Before your agent trusts another agent, check it.",
        demoSuppliers: suppliers.map(s => ({
          id: s.id, name: s.name, origin: s.origin, capability: s.capability,
          listPrice: s.listPrice, deliveryDays: s.deliveryDays,
        })),
        partnerSites: [
          { name: "Agent Atlas", url: "https://agent-atlas-phi.vercel.app/agent_atlas", does: "directory and trust checker for agentic websites" },
          { name: "Agent Customs", url: "https://montbaga.github.io/agent-customs/agent_customs", does: "inspects a partner site before it runs" },
          { name: "NandaSeal Trust Studio", url: "https://cocvn157.github.io/nanda-seal/nanda_seal_verifier", does: "signs and verifies agent manifests" },
        ],
        canDo: [
          "check a site's manifest and network chain and show evidence",
          "compare the three demo suppliers and negotiate a proposed deal under a ceiling",
          "ask the partner sites above, after the visitor agrees on a consent card",
          "export a trust report JSON and a badge snippet",
        ],
        cannotDo: [
          "buy, order or pay for anything",
          "guarantee that a site is safe",
          "ask for or reveal anyone's API key, password or card details",
          "contact a partner site before the visitor agrees",
        ],
        disclaimer: DISCLAIMER,
        version: this.version,
      };
    },

    /** Read: the demo suppliers with their verdicts. */
    async getDemoSuppliers() {
      const suppliers = await this.loadSuppliers();
      return {
        ok: true,
        suppliers: suppliers.map(s => {
          const v = verdictFor(s);
          return { id: s.id, name: s.name, origin: s.origin, listPrice: s.listPrice,
                   deliveryDays: s.deliveryDays, score: v.score, grade: v.grade };
        }),
        note: "The cheapest supplier is a deliberate trap: it fails verification. " + DISCLAIMER,
      };
    },

    /**
     * Read: fetch and verify any agentic site's manifest + network chain.
     * Contacting another origin needs the visitor's agreement first (§3.2):
     * when askConsent is given, it is awaited with the site's origin before
     * any fetch, and a refusal contacts nothing. The page's own Check button
     * passes no askConsent, because typing the URL and pressing Check is the
     * visitor's own instruction. Invalid and plain-http URLs are refused
     * before asking, since they are never contacted either way.
     */
    async checkSite({ baseUrl } = {}, askConsent = null) {
      if (!baseUrl || typeof baseUrl !== "string") {
        return { ok: false, reason: "Give the site's base URL, for example https://example.com/agents." };
      }
      const trimmed = baseUrl.trim();
      let base;
      try { base = new URL(trimmed); } catch { return { ok: false, reason: `"${trimmed}" is not a valid URL.` }; }
      if (base.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(base.hostname)) {
        return { ok: false, reason: "Only https sites are checked (plain http is itself a failing verdict).", grade: "DO NOT CONNECT" };
      }
      const ownOrigin = globalThis.location?.origin;
      if (askConsent && base.origin !== ownOrigin) {
        const agreed = await askConsent(base.origin);
        if (!agreed) {
          return { ok: false, reason: `The visitor declined contact with ${base.origin}, so nothing was fetched. Do not retry unless they ask again.` };
        }
      }
      const result = await checkSite(trimmed);
      return result.ok ? result : { ok: false, reason: result.reason, grade: result.grade ?? null };
    },

    /** Read: verdicts for all demo suppliers + negotiation under the ceiling. */
    async compareSuppliers({ item = "sensor modules", quantity = 50, ceiling = 40 } = {}) {
      const bad = validateDealArgs({ item, quantity, ceiling });
      if (bad) return bad;
      const suppliers = await this.loadSuppliers();
      const result = compareSuppliers({ item, quantity, ceiling, suppliers });
      this.lastComparison = result;
      this.version++;
      return { ok: true, ...result };
    },

    /** Read-only check used before the propose_deal confirmation dialog. */
    async checkProposeDeal({ supplierId, item = "sensor modules", quantity = 50, ceiling = 40 } = {}) {
      const bad = validateDealArgs({ item, quantity, ceiling });
      if (bad) return bad;
      const suppliers = await this.loadSuppliers();
      const supplier = suppliers.find(s => s.id === supplierId);
      if (!supplier) return { ok: false, reason: `Unknown supplier "${supplierId}". Use an id from get_demo_suppliers.` };
      const verdict = verdictFor(supplier);
      if (verdict.grade === "DO NOT CONNECT") {
        return { ok: false, reason: `${supplier.name} failed verification (${verdict.score}/100, DO NOT CONNECT), so no deal will be proposed with it.` };
      }
      const comparison = compareSuppliers({ item, quantity, ceiling, suppliers });
      const n = comparison.negotiation;
      if (!n.deal) return { ok: false, reason: n.reason };
      if (n.winner !== supplier.name) {
        return { ok: false, reason: `Under a $${ceiling} ceiling the verified winner is ${n.winner} at $${n.unitPrice}/unit, not ${supplier.name}. Propose the deal with the winner instead.` };
      }
      return { ok: true, supplier: supplier.name, supplierId, item, quantity, ceiling,
               unitPrice: n.unitPrice, total: n.total, receipt: n.receipt, rounds: n.rounds };
    },


    /** Synchronous variant for the confirmation dialog (suppliers preloaded). */
    checkProposeDealSync(args = {}) {
      if (!this.suppliers) return { ok: true, pending: true };
      const { supplierId, item = "sensor modules", quantity = 50, ceiling = 40 } = args;
      const bad = validateDealArgs({ item, quantity, ceiling });
      if (bad) return bad;
      const supplier = this.suppliers.find(s => s.id === supplierId);
      if (!supplier) return { ok: false, reason: `Unknown supplier "${supplierId}".` };
      const verdict = verdictFor(supplier);
      if (verdict.grade === "DO NOT CONNECT") {
        return { ok: false, reason: `${supplier.name} failed verification (${verdict.score}/100, DO NOT CONNECT), so no deal will be proposed with it.` };
      }
      const n = compareSuppliers({ item, quantity, ceiling, suppliers: this.suppliers }).negotiation;
      if (!n.deal) return { ok: false, reason: n.reason };
      if (n.winner !== supplier.name) {
        return { ok: false, reason: `Under a $${ceiling} ceiling the verified winner is ${n.winner} at $${n.unitPrice}/unit, not ${supplier.name}.` };
      }
      return { ok: true, supplier: supplier.name, item, quantity, ceiling, unitPrice: n.unitPrice, total: n.total, receipt: n.receipt };
    },

    /** Irreversible (confirmation first): record a proposed-deal receipt. Never purchases. */
    async proposeDeal(args = {}) {
      const check = await this.checkProposeDeal(args);
      if (!check.ok) return check;
      this.lastReceipt = { ...check, proposedAt: new Date().toISOString(),
        note: "Proposed deal receipt only. No purchase was made and no payment was taken." };
      this.version++;
      return { ok: true, receipt: this.lastReceipt };
    },

    /** Irreversible (confirmation first): build the exportable trust report. */
    async exportReport() {
      if (!this.lastComparison) {
        return { ok: false, reason: "Run compare_suppliers first, then export its report." };
      }
      const report = {
        tool: "Agent Trust Checker",
        generatedAt: new Date().toISOString(),
        comparison: this.lastComparison,
        receipt: this.lastReceipt,
        disclaimer: DISCLAIMER,
      };
      report.reportHash = hashString(JSON.stringify(report.comparison));
      return { ok: true, report,
        badge: `<a href="https://2602761453-bit.github.io/agent-trust-checker/">Checked with Agent Trust Checker</a>` };
    },
  };
}

function validateDealArgs({ item, quantity, ceiling }) {
  if (!item || typeof item !== "string") return { ok: false, reason: "Say what item to compare." };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
    return { ok: false, reason: "Quantity must be a whole number between 1 and 100000." };
  }
  if (typeof ceiling !== "number" || !(ceiling > 0) || ceiling > 1000000) {
    return { ok: false, reason: "Ceiling must be a positive price per unit." };
  }
  return null;
}
