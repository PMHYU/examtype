import type { ExamStatus } from "@/lib/supabase/database.types";

const styles: Record<ExamStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  open: "bg-green-100 text-green-800",
  closed: "bg-slate-200 text-slate-600",
};

export function ExamStatusBadge({
  status,
  label,
}: {
  status: ExamStatus;
  label: string;
}) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {label}
    </span>
  );
}
