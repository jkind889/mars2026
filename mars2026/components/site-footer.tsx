import Link from "next/link";
import styles from "./site-studio.module.css";

const footerLinks = [
  { href: "/", label: "Poster wall" },
  { href: "/archive", label: "Archive" },
  { href: "/commissions", label: "Commissions" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <span>© MARS</span>
      <nav className={styles.footerLinks} aria-label="Footer navigation">
        {footerLinks.map((link) => (
          <Link href={link.href} key={link.href} prefetch={false}>
            {link.label}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
