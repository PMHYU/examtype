import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

const TABLES = [
  "teachers",
  "exams",
  "exam_secrets",
  "sessions",
  "session_private",
  "events",
] as const;

const ENV_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GMAIL_USER",
  "GMAIL_APP_PASSWORD",
  "APP_BASE_URL",
  "SCHOOL_NAME",
  "CRON_SECRET",
  "ADMIN_EMAILS",
  "ADMIN_ACCESS_PASSWORD",
  "ADMIN_ACCESS_CODE",
] as const;

export async function GET(request: NextRequest) {
  if (
    process.env.NODE_ENV === "production" &&
    (!process.env.CRON_SECRET || request.nextUrl.searchParams.get("secret") !== process.env.CRON_SECRET)
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  const env = Object.fromEntries(
    ENV_VARS.map((name) => [name, process.env[name] ? "set" : "MISSING"]),
  );

  const result: Record<string, unknown> = { env };

  try {
    const admin = createAdminClient();
    const tables: Record<string, string> = {};
    for (const table of TABLES) {
      const { count, error } = await admin
        .from(table)
        .select("*", { count: "exact" })
        .limit(1);
      tables[table] = error ? `ERROR: ${error.message}` : `ok (${count} rows)`;
    }
    result.tables = tables;

    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const rls: Record<string, string> = {};
    for (const table of TABLES) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      if (error?.code === "42501") rls[table] = "blocked for anonymous ✓";
      else if (error) rls[table] = `ERROR: ${error.message}`;
      else if (data.length === 0) rls[table] = "⚠ readable by anonymous (empty right now)";
      else rls[table] = "⚠ LEAKING ROWS TO ANONYMOUS USERS";
    }
    result.rls = rls;

    const failed =
      Object.values(tables).some((v) => v.startsWith("ERROR")) ||
      Object.values(rls).some((v) => !v.endsWith("✓"));
    result.ok = !failed;
  } catch (err) {
    result.ok = false;
    result.error = err instanceof Error ? err.message : String(err);
  }

  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
