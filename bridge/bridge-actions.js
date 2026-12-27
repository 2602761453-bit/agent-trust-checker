// Read actions shared with other agent sites through the action bridge.
// They return only what the public page shows (demo suppliers and verdicts),
// so every origin may call them. No write is shared: propose_deal and
// export_report stay on this site's own page, where the visitor confirms.
import { App } from "../page-state.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.getStateAction());
    actions.register(BridgeActions.getDemoSuppliersAction());
    actions.register(BridgeActions.compareSuppliersAction());
  }

  static getStateAction() {
    return {
      name: "get_trust_state",
      description: "Read what Agent Trust Checker can and cannot do, its demo suppliers, and the partner sites it can ask. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static getDemoSuppliersAction() {
    return {
      name: "get_demo_suppliers",
      description: "List the three demo supplier sites with list prices and trust verdicts. The cheapest is a deliberate trap that fails verification. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getDemoSuppliers(),
    };
  }

  static compareSuppliersAction() {
    return {
      name: "compare_suppliers",
      description: "Verify all three demo suppliers, exclude any that fail, and run a bounded negotiation with the verified ones under the given ceiling. Returns verdicts with evidence and the proposed unit price and total. Buys nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {
          item: { type: "string", description: "What to buy. Default: sensor modules." },
          quantity: { type: "integer", minimum: 1, maximum: 100000, description: "How many units." },
          ceiling: { type: "number", minimum: 0, description: "Maximum price per unit in dollars." },
        },
        required: ["quantity", "ceiling"],
        additionalProperties: false,
      },
      execute: (args) => App.page.compareSuppliers(args),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
