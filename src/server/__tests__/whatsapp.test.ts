import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import {
  buttonPayload,
  extractButtonTaps,
  parseAdminNumbers,
  parseButtonPayload,
  toWaId,
  verifyWebhookSignature,
} from "@/server/whatsapp";

describe("whatsapp helpers", () => {
  it("button payloads round-trip and reject junk", () => {
    expect(parseButtonPayload(buttonPayload("confirm", "b17-x"))).toEqual({ decision: "confirm", bookingId: "b17-x" });
    expect(parseButtonPayload("deny:b1")).toEqual({ decision: "deny", bookingId: "b1" });
    expect(parseButtonPayload("refund:b1")).toBeNull();
  });

  it("parses the approver list", () => {
    expect(parseAdminNumbers("03001234567, 0321-7654321;0333 1111111")).toEqual([
      "03001234567",
      "0321-7654321",
      "0333 1111111",
    ]);
    expect(parseAdminNumbers("0333 1111111").map(toWaId)).toEqual(["923331111111"]);
    expect(parseAdminNumbers(undefined)).toEqual([]);
  });

  it("converts local mobiles to WhatsApp ids", () => {
    expect(toWaId("03001234567")).toBe("923001234567");
    expect(toWaId("+92 300 1234567")).toBe("923001234567");
  });

  it("verifies Meta's X-Hub-Signature-256", () => {
    const body = '{"entry":[]}';
    const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifyWebhookSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature(`${body} `, sig, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body, null, "s3cret")).toBe(false);
  });

  it("extracts template quick-reply and interactive button taps", () => {
    const hook = {
      entry: [{ changes: [{ value: { messages: [
        { from: "923330000000", type: "button", button: { payload: "confirm:b1", text: "Confirm" } },
        { from: "923330000000", type: "interactive", interactive: { button_reply: { id: "deny:b2" } } },
        { from: "923330000000", type: "text", text: { body: "hi" } },
      ] } }] }],
    };
    expect(extractButtonTaps(hook)).toEqual([
      { from: "923330000000", payload: "confirm:b1" },
      { from: "923330000000", payload: "deny:b2" },
    ]);
    expect(extractButtonTaps({})).toEqual([]);
  });
});
