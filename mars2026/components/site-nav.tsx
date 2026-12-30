"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/cart-provider";
import { LogoutButton } from "@/components/logout-button";
import { WallStar } from "@/components/wall/wall-star";
import styles from "./site-studio.module.css";

const links = [
  { href: "/", label: "Poster wall" },
  { href: "/archive", label: "Archive" },
  { href: "/commissions", label: "Commissions" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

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
          <Link href={link.href} key={link.href}>
            {link.label}
          </Link>
        ))}
      </nav>

      <div className={styles.navActions}>
        <Link href="/cart">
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
