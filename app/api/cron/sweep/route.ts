import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/cron-auth";
import { runSweep } from "@/lib/submission/sweep";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new NextResponse("Unauthorized", { status: 401 });
  try {
    return NextResponse.json(await runSweep());
  } catch (err) {
    console.error("[cron/sweep] failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "sweep failed" }, { status: 500 });
  }
}
