import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cron-auth";
import { runCleanup } from "@/lib/submission/cleanup";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new NextResponse("Unauthorized", { status: 401 });
  try {
    return NextResponse.json(await runCleanup());
  } catch (err) {
    console.error("[cron/cleanup] failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "cleanup failed" }, { status: 500 });
  }
}
