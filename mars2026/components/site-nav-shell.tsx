import { createClient } from "@/lib/supabase/server";
import { hasEnvVars } from "@/lib/utils";
import { SiteNav } from "@/components/site-nav";

export async function SiteNavShell() {
  if (!hasEnvVars) return <SiteNav userEmail={null} />;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userEmail =
    typeof data?.claims?.email === "string" ? data.claims.email : null;

  return <SiteNav userEmail={userEmail} />;
}
