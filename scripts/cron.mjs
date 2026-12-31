const job = process.argv[2];
if (job !== "sweep" && job !== "cleanup") {
  console.error("Usage: npm run cron -- sweep|cleanup");
  process.exit(1);
}

const base = process.env.APP_BASE_URL || "http://localhost:3000";
const res = await fetch(`${base}/api/cron/${job}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
});
console.log(res.status, await res.text());
