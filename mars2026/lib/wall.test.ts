import assert from "node:assert/strict";
import test from "node:test";
import { formatPrice, sizeLabel } from "./wall";

test("price labels retain fractional amounts and respect currency", () => {
  assert.equal(formatPrice(2500, "usd"), "$25");
  assert.equal(formatPrice(2550, "USD"), "$25.50");
  assert.equal(formatPrice(2512, "eur"), "€25.12");
});

test("only shorten standard matte print dimensions", () => {
  assert.equal(sizeLabel("11x17 Matte"), "11 × 17″");
  assert.equal(sizeLabel("17 X 11 matte"), "17 × 11″");
  assert.equal(sizeLabel("18x24 Gloss"), "18x24 Gloss");
  assert.equal(sizeLabel("A3"), "A3");
});
