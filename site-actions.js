// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps the same App.page method the page buttons call.
import { App } from "./page-state.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getStateAction());
    actions.register(SiteActions.getDemoSuppliersAction());
    actions.register(SiteActions.checkSiteAction());
    actions.register(SiteActions.compareSuppliersAction());
    actions.register(SiteActions.proposeDealAction());
    actions.register(SiteActions.exportReportAction());
  }

  static dealProperties() {
    return {
      item: { type: "string", description: "What to buy, as the visitor said it. Default: sensor modules." },
      quantity: { type: "integer", minimum: 1, maximum: 100000, description: "How many units." },
      ceiling: { type: "number", minimum: 0, description: "Maximum price per unit in dollars the visitor will accept." },
    };
  }

  static getStateAction() {
    return {
      name: "get_trust_state",
      description: "Read what Agent Trust Checker can and cannot do, its demo suppliers, and the partner sites it can ask. Changes nothing. Call it before answering about this site.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static getDemoSuppliersAction() {
    return {
      name: "get_demo_suppliers",
      description: "List the three demo supplier sites with list prices and trust verdicts. The cheapest is a deliberate trap that fails verification. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getDemoSuppliers(),
    };
  }

  static checkSiteAction() {
    return {
      name: "check_site",
      description: "Fetch an agentic website's agent-manifest.json and its network file, then verify the whole chain: HTTPS, front agent reachable, unknown or duplicate agents, effect tiers, peer policy, private-context default, router control, CORS, and prompt-injection patterns. Returns evidence rows, a 0-100 score and a grade. Only call it with a URL the visitor gave. The visitor is asked before the site is contacted, and a refusal fetches nothing. Changes nothing on this page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {
          baseUrl: { type: "string", description: "Base URL of the site to check, the folder holding its agent-manifest.json." },
        },
        required: ["baseUrl"],
        additionalProperties: false,
      },
      execute: (args) => App.page.checkSite(args, SiteActions.askContactConsent),
    };
  }

  /**
   * Ask the visitor before contacting another site to check it (§3.2).
   * Only the top-level page can ask: in the action bridge (a partner site
   * calling this action) there is no visitor to ask, so contact is refused
   * rather than made silently.
   *
   * :param origin: The origin that would be contacted.
   * :return: True when the visitor agrees.
   */
  static askContactConsent(origin) {
    if (typeof document === "undefined" || typeof window === "undefined" || window.top !== window) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "assistant-review";
      dialog.setAttribute("aria-labelledby", "contact-consent-title");
      const heading = document.createElement("h2");
      heading.id = "contact-consent-title";
      heading.textContent = `Contact ${new URL(origin).host} to check it?`;
      // Start on the heading, which Enter cannot activate, so a stray Enter agrees to nothing.
      heading.tabIndex = -1;
      heading.autofocus = true;
      const sentence = document.createElement("p");
      sentence.textContent = "Checking reads only that site's public agent-manifest.json and network file. "
        + "Nothing about you is sent, and your API key is never shared with it.";
      const allowButton = document.createElement("button");
      allowButton.textContent = "Allow checking this site";
      allowButton.addEventListener("click", () => dialog.close("allow"));
      const declineButton = document.createElement("button");
      declineButton.className = "assistant-decline";
      declineButton.textContent = "Don't contact it";
      declineButton.addEventListener("click", () => dialog.close("decline"));
      // Escape also closes the dialog, without "allow".
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve(dialog.returnValue === "allow");
      });
      dialog.append(heading, sentence, allowButton, declineButton);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  static compareSuppliersAction() {
    return {
      name: "compare_suppliers",
      description: "Verify all three demo suppliers, exclude any that fail, and run a bounded negotiation with the verified ones under the visitor's ceiling. Returns verdicts with evidence, the negotiation rounds and the proposed unit price and total. Changes nothing and buys nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: SiteActions.dealProperties(),
        required: ["quantity", "ceiling"],
        additionalProperties: false,
      },
      execute: (args) => App.page.compareSuppliers(args),
    };
  }

  static proposeDealAction() {
    return {
      name: "propose_deal",
      description: "Record a proposed-deal receipt with a verified supplier at the negotiated price. The visitor confirms in a dialog first. This never purchases anything and takes no payment. Refuses suppliers that failed verification and prices above the ceiling.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        properties: {
          supplierId: { type: "string", enum: ["northwind", "harbor", "cheapdeals"], description: "Supplier id from website_get_demo_suppliers." },
          ...SiteActions.dealProperties(),
        },
        required: ["supplierId", "quantity", "ceiling"],
        additionalProperties: false,
      },
      execute: (args) => App.page.proposeDeal(args),
    };
  }

  static exportReportAction() {
    return {
      name: "export_report",
      description: "Export the last comparison as a trust report JSON plus a badge snippet. The visitor confirms in a dialog first. Run website_compare_suppliers before this.",
      effect: "irreversible",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.exportReport(),
    };
  }
}

export const registerActions = SiteActions.registerActions;
