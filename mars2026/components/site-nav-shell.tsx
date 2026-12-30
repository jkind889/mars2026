import { getServerClaims } from "@/lib/supabase/server";
import { hasEnvVars } from "@/lib/utils";
import { SiteNav } from "@/components/site-nav";

export async function SiteNavShell() {
  if (!hasEnvVars) return <SiteNav userEmail={null} />;
  const claims = await getServerClaims();
  const userEmail =
    typeof claims?.email === "string" ? claims.email : null;

  return <SiteNav userEmail={userEmail} />;
}
