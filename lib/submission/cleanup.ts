import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export async function runCleanup() {
  const days = Number(process.env.RETENTION_DAYS || 90);
  if (!Number.isFinite(days) || days < 1) throw new Error("RETENTION_DAYS must be at least 1");
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const admin = createAdminClient();

  const { data: old, error } = await admin
    .from("sessions")
    .select("id, pdf_path")
    .lt("created_at", cutoff)
    .limit(500);
  if (error) throw error;
  if (!old?.length) return { deletedSessions: 0, deletedPdfs: 0, cutoff };

  const paths = old.map((s) => s.pdf_path).filter((p): p is string => Boolean(p));
  if (paths.length) {
    const { error: storageError } = await admin.storage.from("pdfs").remove(paths);
    if (storageError) throw storageError;
  }
  const { error: deleteError } = await admin
    .from("sessions")
    .delete()
    .in(
      "id",
      old.map((s) => s.id),
    );
  if (deleteError) throw deleteError;

  return { deletedSessions: old.length, deletedPdfs: paths.length, cutoff };
}
