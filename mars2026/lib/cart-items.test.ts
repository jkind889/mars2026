import assert from "node:assert/strict";
import test from "node:test";
import { changeCartVariant, normalizeItems } from "./cart-items";

test("changing a size keeps the line quantity and order", () => {
  const items = [
    { variantId: 1, quantity: 3 },
    { variantId: 2, quantity: 2 },
  ];
  assert.deepEqual(changeCartVariant(items, 1, 3), [
    { variantId: 3, quantity: 3 },
    { variantId: 2, quantity: 2 },
  ]);
  assert.equal(items[0].variantId, 1);
  assert.equal(changeCartVariant(items, 1, 1), items);
  assert.equal(changeCartVariant(items, 1, -1), items);
  assert.equal(changeCartVariant(items, 8, 2), items);
});

test("switching to a size in the cart merges lines and respects the checkout cap", () => {
  const items = [
    { variantId: 1, quantity: 3 },
    { variantId: 2, quantity: 2 },
  ];
  assert.deepEqual(changeCartVariant(items, 1, 2), [
    { variantId: 2, quantity: 5 },
  ]);
  items[0].quantity = 98;
  assert.deepEqual(changeCartVariant(items, 2, 1), [
    { variantId: 1, quantity: 99 },
  ]);
});

test("corrupt storage cannot create a line with an invalid quantity", () => {
  assert.deepEqual(
    normalizeItems([
      { variantId: 2 },
      { variantId: 2, quantity: "bad" },
      { variantId: 2, quantity: Infinity },
      { variantId: 2, quantity: 1 },
    ]),
    [{ variantId: 2, quantity: 1 }],
  );
});
