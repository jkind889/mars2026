export type WallVariant = {
  id: number;
  label: string;
  price_cents: number;
  currency: string;
};

export type WallPoster = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  collection: string | null;
  thumbnail: string | null;
  preview: string | null;
  variants: WallVariant[];
};

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}

export function sizeLabel(label: string) {
  return label.replace(/^(\d+)\s*x\s*(\d+)\s+matte$/i, "$1 × $2″");
}
