import type { AnswerDoc } from "@/lib/content";
import type { Language, SessionStatus } from "@/lib/supabase/database.types";

export type ClientState = {
  sessionId: string;
  examTitle: string;
  studentName: string;
  language: Language;
  allowEarlySubmit: boolean;
  status: SessionStatus;
  startedAt: string | null;
  endsAt: string | null;
  wordCount: number;
  lastSavedAt: string | null;
  submittedAt: string | null;
  emailedStudentAt: string | null;
  noLock: boolean;
  serverNow: string;
  content?: AnswerDoc | null;
};

export type StudentErrorKey =
  | "codeNotFound"
  | "examNotOpen"
  | "examClosed"
  | "emailInUse"
  | "nameRequired"
  | "classRequired"
  | "emailInvalid"
  | "sessionMissing"
  | "sessionTakenOver"
  | "wrongPassword"
  | "syncFailed"
  | "tooManyAttempts"
  | "notAllowed"
  | "badRequest"
  | "generic";

export function studentChannel(sessionId: string) {
  return `session:${sessionId}`;
}

export type LeaveReason ="tab_hidden" | "window_blur" | "fullscreen_exit" | "page_unload";
export const LEAVE_REASONS: readonly LeaveReason[] = [
  "tab_hidden",
  "window_blur",
  "fullscreen_exit",
  "page_unload",
];
