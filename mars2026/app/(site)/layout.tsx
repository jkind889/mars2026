import { Suspense } from "react";
import { ThemeProvider } from "next-themes";
import { SiteFooter } from "@/components/site-footer";
import { SiteNavShell } from "@/components/site-nav-shell";
import { SiteOcean } from "@/components/site-ocean";
import { SiteOrnaments } from "@/components/site-ornaments";

export default function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      enableColorScheme={false}
      disableTransitionOnChange
    >
      <div className="site-layout">
        <a className="ocean-skip-link" href="#ocean-controls">
          Skip to animation controls
        </a>
        <Suspense fallback={null}>
          <SiteNavShell />
        </Suspense>
        <SiteOrnaments />
        {children}
        <SiteOcean />
        <SiteFooter />
      </div>
    </ThemeProvider>
  );
}
