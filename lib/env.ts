import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. See FILL-THIS-IN-FOR-SERVER.txt.`);
  }
  return value;
}

export const serverEnv = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  gmailUser: () => required("GMAIL_USER"),
  gmailAppPassword: () => required("GMAIL_APP_PASSWORD"),
  appBaseUrl: () => required("APP_BASE_URL"),
  cronSecret: () => required("CRON_SECRET"),
  schoolName: () => process.env.SCHOOL_NAME || "ExamType School",
  retentionDays: () => Number(process.env.RETENTION_DAYS || 90),
};
