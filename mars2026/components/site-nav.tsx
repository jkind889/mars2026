"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/components/cart-provider";
import dynamic from "next/dynamic";
import { ThemeSwitcher } from "@/components/theme-switcher";

const LogoutButton = dynamic(() =>
  import("@/components/logout-button").then((m) => m.LogoutButton),
);

const links = [
  { href: "/commissions", label: "Commissions" },
  { href: "/contact", label: "Contact" },
  { href: "/archive", label: "Archive" },
  { href: "/about", label: "About" },
];

function isActivePath(pathname: string, href: string) {
  if (href === "/commissions") return pathname === "/commissions";
  if (href === "/contact") return pathname.startsWith("/contact");
  if (href === "/about") return pathname.startsWith("/about");
  return (
    pathname.startsWith("/archive") ||
    pathname.startsWith("/gallery") ||
    pathname.startsWith("/posters")
  );
}

export function SiteNav({ userEmail }: { userEmail: string | null }) {
  const pathname = usePathname();
  const { itemCount, isHydrated } = useCart();
  const isCartActive = pathname.startsWith("/cart");
  const className = pathname === "/" ? "site-nav site-nav-home" : "site-nav";

  return (
    <header className={className}>
      <Link className="site-brand" href="/" aria-label="MARS home">
        MARS
      </Link>

      <nav className="site-links" aria-label="Main navigation">
        {links.map((link) => {
          const active = isActivePath(pathname, link.href);

          return (
            <Link
              href={link.href}
              key={link.href}
              className={active ? "is-active" : undefined}
              aria-current={active ? "page" : undefined}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      <div className="site-nav-actions">
        <ThemeSwitcher />
        <Link
          prefetch={false}
          href="/cart"
          className={isCartActive ? "is-active" : undefined}
          aria-current={isCartActive ? "page" : undefined}
        >
          Cart{isHydrated && itemCount ? ` (${itemCount})` : ""}
        </Link>
        {userEmail ? (
          <div className="site-user">
            <Link
              className="site-user-email"
              prefetch={false}
              href="/account/orders"
              title={userEmail}
            >
              {userEmail}
            </Link>
            <LogoutButton className="site-nav-logout" />
          </div>
        ) : (
          <div className="site-auth-links" aria-label="Account">
            <Link prefetch={false} href="/auth/login">
              Log in
            </Link>
            <Link prefetch={false} href="/auth/sign-up">
              Sign up
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
