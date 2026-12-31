export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ExamStatus = "draft" | "open" | "closed";
export type SessionStatus = "writing" | "locked" | "submitted";
export type SubmitType = "time_up" | "early" | "forced" | "server_sweep";
export type Language = "en" | "fr";
export type EventType =
  | "started"
  | "locked"
  | "unlocked_by_password"
  | "unlocked_by_teacher"
  | "unlock_failed"
  | "rejoined"
  | "paste_blocked"
  | "extra_time_added"
  | "submitted"
  | "email_failed";

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: [];
};

export type TeacherRow = {
  id: string;
  name: string | null;
  email: string;
  created_at: string;
};

export type ExamRow = {
  id: string;
  teacher_id: string;
  title: string;
  class_name: string;
  code: string;
  duration_minutes: number;
  results_email: string;
  allow_early_submit: boolean;
  language: Language;
  status: ExamStatus;
  created_at: string;
};

export type ExamSecretRow = {
  exam_id: string;
  unlock_password_hash: string;
};

export type SessionRow = {
  id: string;
  exam_id: string;
  student_name: string;
  class_name: string;
  student_email: string;
  status: SessionStatus;
  started_at: string | null;
  ends_at: string | null;
  extra_minutes: number;
  word_count: number;
  last_saved_at: string | null;
  last_seen_at: string | null;
  submitted_at: string | null;
  submit_type: SubmitType | null;
  pdf_path: string | null;
  emailed_teacher_at: string | null;
  emailed_student_at: string | null;
  email_attempts: number;
  email_error: string | null;
  delivery_lock_at: string | null;
  no_lock: boolean;
  created_at: string;
};

export type SessionPrivateRow = {
  session_id: string;
  session_token_hash: string;
  content_json: Json | null;
};

export type EventRow = {
  id: number;
  session_id: string;
  exam_id: string;
  type: EventType;
  reason: string | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      teachers: Table<TeacherRow, "id" | "email">;
      exams: Table<
        ExamRow,
        | "teacher_id"
        | "title"
        | "class_name"
        | "code"
        | "duration_minutes"
        | "results_email"
      >;
      exam_secrets: Table<ExamSecretRow, "exam_id" | "unlock_password_hash">;
      sessions: Table<
        SessionRow,
        "exam_id" | "student_name" | "class_name" | "student_email"
      >;
      session_private: Table<
        SessionPrivateRow,
        "session_id" | "session_token_hash"
      >;
      events: Table<EventRow, "session_id" | "exam_id" | "type">;
    };
    Views: { [_ in never]: never };
    Functions: {
      start_session: {
        Args: { p_session_id: string; p_duration_minutes: number };
        Returns: SessionRow[];
      };
      add_extra_time: {
        Args: { p_session_id: string; p_minutes: number };
        Returns: SessionRow[];
      };
      claim_delivery: {
        Args: { p_session_id: string };
        Returns: SessionRow[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
