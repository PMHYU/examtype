import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/student-session";
import { DoneClient } from "./done-client";

export const metadata: Metadata = { title: "Exam received — ExamType" };

export default async function DonePage({ params }: PageProps<"/done/[sessionId]">) {
  const { sessionId } = await params;
  if (!isUuid(sessionId)) notFound();
  return <DoneClient sessionId={sessionId} />;
}
