import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/student-session";
import { ExamClient } from "./exam-client";

export const metadata: Metadata = { title: "Exam — ExamType" };

export default async function ExamPage({ params }: PageProps<"/exam/[sessionId]">) {
  const { sessionId } = await params;
  if (!isUuid(sessionId)) notFound();
  return <ExamClient sessionId={sessionId} />;
}
