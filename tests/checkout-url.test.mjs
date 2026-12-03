import assert from "node:assert/strict";
import test from "node:test";
import { checkoutUrl } from "../src/lib/checkout-url.ts";

const paymentLink = "https://buy.stripe.com/example";

test("checkout sends the displayed size and keeps other link parameters", () => {
  const url = checkoutUrl(
    `${paymentLink}?locale=en&client_reference_id=old`,
    "2XL",
  );
  assert.equal(url, `${paymentLink}?locale=en&client_reference_id=size_2XL`);
});

test("checkout requires a selected size and an HTTPS payment link", () => {
  assert.equal(checkoutUrl(paymentLink, null), null);
  assert.equal(checkoutUrl("", "L"), null);
  assert.equal(checkoutUrl("http://example.com", "L"), null);
});
