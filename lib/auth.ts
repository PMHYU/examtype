import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireTeacher() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/teacher/login");

  return {
    supabase,
    teacher: { id: claims.sub, email: (claims.email as string) ?? "" },
  };
}
