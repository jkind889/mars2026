import type { CartItem } from "./checkout-security";

export const MAX_QUANTITY = 99;

export function normalizeItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized = new Map<number, number>();

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const candidate = item as {
      variantId?: unknown;
      quantity?: unknown;
    };
    const variantId = Number(candidate.variantId);
    const quantity = Math.floor(Number(candidate.quantity));

    if (
      !Number.isSafeInteger(variantId) ||
      variantId <= 0 ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      continue;
    }

    const currentQuantity = normalized.get(variantId) ?? 0;
    normalized.set(
      variantId,
      Math.min(MAX_QUANTITY, currentQuantity + quantity),
    );
  }

  return Array.from(normalized, ([variantId, quantity]) => ({
    variantId,
    quantity,
  }));
}

export function changeCartVariant(
  items: CartItem[],
  from: number,
  to: number,
): CartItem[] {
  if (
    from === to ||
    !Number.isSafeInteger(to) ||
    to <= 0 ||
    !items.some((item) => item.variantId === from)
  ) {
    return items;
  }

  // Normalize once after the swap so matching sizes merge in the same update.
  return normalizeItems(
    items.map((item) =>
      item.variantId === from ? { ...item, variantId: to } : item,
    ),
  );
}
