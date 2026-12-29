# Cart

## Responsibilities

The cart owns browser-side selection and quantity state. It deliberately does
not own product names, availability, or prices.

Primary files:

- `mars2026/components/cart-provider.tsx`
- `mars2026/lib/cart-items.ts`
- `mars2026/components/wall/poster-viewer.tsx`
- `mars2026/components/wall/wall-cart.tsx`
- `mars2026/app/cart/page.tsx`
- `mars2026/components/checkout-success-cart-cleanup.tsx`

## Stored shape

The `CartProvider` wraps the entire application and persists this minimal shape
under the local-storage key `mars-cart-v1`:

```json
[{ "variantId": 7, "quantity": 2 }]
```

Invalid rows are discarded, duplicate variant rows are combined, and each
variant quantity is capped at 99. A browser `storage` listener synchronizes cart
changes across tabs. If local storage is unavailable, the in-memory cart remains
usable for the current page lifetime.

## Cart page flow

The cart starts with the wall's server-rendered catalog and rechecks active
sizes and prices when opened after a minute or when the window regains focus.
Changing a print to a size already in the cart combines the quantities. Missing
variants block checkout until removed. The checkout API independently validates
all prices and availability.

Visitors can review their local selections directly on the wall before signing
in. Direct requests to `/cart` and anonymous checkout attempts lead to sign-in
with `/cart` as the return path.

## Starting checkout

The provider keeps a UUID checkout-attempt identifier even when the cart closes.
The checkout button posts it with
`variantId`/`quantity` rows to `/api/checkout`. The identifier is reused for
retries until the cart changes or the API explicitly asks the client to reset
it. This is the browser half of checkout idempotency; the server behavior is in
[Checkout flow](checkout-flow.md).

## Paid-order cleanup

The success screen never clears the whole cart blindly. Once an order is
confirmed paid, it subtracts the quantities captured in that order. Items added
after checkout therefore remain. Processed order identifiers are remembered in
`mars-cart-cleaned-orders-v1` (up to 50 entries) so refreshing a success page
does not subtract the same quantities twice.

For pending, failed, canceled, or unverified checkouts, the cart is unchanged.
