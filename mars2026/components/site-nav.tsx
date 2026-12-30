"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/cart-provider";
import { WallStar } from "@/components/wall/wall-star";
import dynamic from "next/dynamic";
import styles from "./site-studio.module.css";

const LogoutButton = dynamic(() =>
  import("@/components/logout-button").then((m) => m.LogoutButton),
);

const links = [
  { href: "/", label: "Poster wall" },
  { href: "/archive", label: "Archive" },
  { href: "/commissions", label: "Commissions" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

function warmWallChunk(href: string) {
  if (href === "/archive") {
    void import("@/components/wall/wall-archive");
  } else if (href === "/about" || href === "/commissions" || href === "/contact") {
    void import("@/components/wall/wall-menu-panel");
  } else if (href === "/cart") {
    void import("@/components/wall/wall-cart");
  }
}

export function SiteNav({ userEmail }: { userEmail: string | null }) {
  const pathname = usePathname();
  const { itemCount, isHydrated } = useCart();

  return (
    <header className={styles.nav}>
      <Link className={styles.brand} href="/" aria-label="mars home">
        mars
        <WallStar />
      </Link>

      <nav className={styles.navLinks} aria-label="Main navigation">
        {links.map((link) => (
          <Link
            href={link.href}
            key={link.href}
            onPointerEnter={() => warmWallChunk(link.href)}
            onFocus={() => warmWallChunk(link.href)}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      <div className={styles.navActions}>
        <Link
          href="/cart"
          onPointerEnter={() => warmWallChunk("/cart")}
          onFocus={() => warmWallChunk("/cart")}
        >
          Cart
          {isHydrated && itemCount > 0 && (
            <span className={styles.cartCount}>{itemCount}</span>
          )}
        </Link>
        {userEmail ? (
          <>
            <Link
              className={styles.userEmail}
              prefetch={false}
              href="/account/orders"
              aria-current={
                pathname.startsWith("/account") ? "page" : undefined
              }
              title={userEmail}
            >
              {userEmail}
            </Link>
            <LogoutButton className={styles.navLogout} />
          </>
        ) : (
          <>
            <Link
              prefetch={false}
              href="/auth/login"
              aria-current={pathname === "/auth/login" ? "page" : undefined}
            >
              Log in
            </Link>
            <Link
              prefetch={false}
              href="/auth/sign-up"
              className={styles.navPrimary}
              aria-current={pathname === "/auth/sign-up" ? "page" : undefined}
            >
              Sign up
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
