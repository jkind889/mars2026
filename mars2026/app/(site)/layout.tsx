import { Suspense } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { SiteNavShell } from "@/components/site-nav-shell";
import { SiteOcean } from "@/components/site-ocean";
import styles from "@/components/site-studio.module.css";

export default function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className={styles.shell}>
      <a className="ocean-skip-link" href="#ocean-controls">
        Skip to animation controls
      </a>
      <Suspense fallback={<SiteNav userEmail={null} />}>
        <SiteNavShell />
      </Suspense>
      <div className={styles.main}>{children}</div>
      <SiteOcean />
      <SiteFooter />
    </div>
  );
}
