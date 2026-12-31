export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;

  const g = globalThis as typeof globalThis & { __examtypeDevSweep?: boolean };
  if (g.__examtypeDevSweep) return;
  g.__examtypeDevSweep = true;

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn("[dev sweep] CRON_SECRET is not set; the sweeper won't run locally.");
    return;
  }
  const url = `${process.env.APP_BASE_URL || "http://localhost:3000"}/api/cron/sweep`;

  setInterval(async () => {
    try {
      const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
      const result = await res.json();
      if (result.submitted || result.delivered || result.failed) console.log("[dev sweep]", result);
    } catch {
    }
  }, 60_000);
}
