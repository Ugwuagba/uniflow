export type UserRole = "student" | "lecturer" | "course_rep" | "admin";

export type RepRank = "main" | "assistant";

export type SubmissionStatus = "submitted" | "late" | "graded";

export type ResultBatchStatus = "parsing" | "review" | "published";

export type GpaRecordSource = "claimed" | "manual";

export type PaymentStatus = "pending" | "confirmed" | "flagged";

export type LiveSessionStatus = "scheduled" | "live" | "ended";

export type BroadcastChannel = "in_app" | "email" | "whatsapp";

export type BroadcastDeliveryStatus = "queued" | "sent" | "failed";

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_whatsapp: string | null;
  matric_number: string | null;
  role: UserRole;
  rep_rank: RepRank | null;
  department: string | null;
  level: string | null;
  created_at: string;
}

export interface Course {
  id: string;
  course_code: string;
  title: string;
  credit_units: number;
  join_code: string;
  lecturer_id: string;
  course_rep_id: string | null;
  department: string | null;
  level: string | null;
  semester: string;
  session: string;
  created_at: string;
}

export interface Enrollment {
  id: string;
  course_id: string;
  student_id: string;
  enrolled_at: string;
}

export interface Assignment {
  id: string;
  course_id: string;
  title: string;
  instructions: string | null;
  requires_video_defense: boolean;
  deadline_at: string;
  allow_late: boolean;
  created_at: string;
}

export interface Submission {
  id: string;
  assignment_id: string;
  student_id: string;
  file_url: string | null;
  video_url: string | null;
  status: SubmissionStatus;
  score: number | null;
  feedback: string | null;
  submitted_at: string;
}

export interface ResultBatch {
  id: string;
  course_id: string;
  uploaded_by: string;
  source_file_url: string;
  status: ResultBatchStatus;
  published_at: string | null;
  created_at: string;
}

export interface CourseResult {
  id: string;
  batch_id: string;
  course_id: string;
  matric_number: string;
  student_name_raw: string | null;
  score: number | null;
  grade: string | null;
  grade_point: number | null;
}

export interface StudentGpaRecord {
  id: string;
  student_id: string;
  course_code: string;
  credit_units: number;
  grade_point: number;
  level: string;
  semester: string;
  source: GpaRecordSource;
  created_at: string;
}

export interface Textbook {
  id: string;
  course_id: string;
  title: string;
  price: number;
  payment_details: string;
  created_by: string;
  created_at: string;
}

export interface TextbookPayment {
  id: string;
  textbook_id: string;
  student_id: string;
  receipt_url: string;
  ai_extracted_ref: string | null;
  ai_extracted_amount: number | null;
  payment_status: PaymentStatus;
  collected: boolean;
  collected_at: string | null;
  confirmed_by: string | null;
  created_at: string;
}

export interface LiveSession {
  id: string;
  course_id: string;
  host_id: string;
  livekit_room_id: string;
  title: string;
  scheduled_at: string;
  status: LiveSessionStatus;
  created_at: string;
}

export interface CourseMessage {
  id: string;
  course_id: string;
  sender_id: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
}

export interface Broadcast {
  id: string;
  course_id: string;
  sender_id: string;
  title: string;
  message: string;
  channels: BroadcastChannel[];
  created_at: string;
}

export interface BroadcastDelivery {
  id: string;
  broadcast_id: string;
  user_id: string;
  channel: BroadcastChannel;
  status: BroadcastDeliveryStatus;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  is_read: boolean;
  link: string | null;
  created_at: string;
}

/**
 * Mapped helper so interface models satisfy @supabase/supabase-js Record<string, unknown> constraints.
 */
type TableRow<T> = { [K in keyof T]: T[K] };

export type Database = {
  public: {
    Tables: {
      users: {
        Row: TableRow<User>;
        Insert: TableRow<
          Omit<User, "created_at" | "phone_whatsapp" | "matric_number" | "department" | "level" | "role" | "rep_rank"> & {
            role?: UserRole;
            rep_rank?: RepRank | null;
            phone_whatsapp?: string | null;
            matric_number?: string | null;
            department?: string | null;
            level?: string | null;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<User, "id">>>;
        Relationships: [];
      };
      courses: {
        Row: TableRow<Course>;
        Insert: TableRow<
          Omit<Course, "id" | "created_at" | "course_rep_id" | "department" | "level"> & {
            id?: string;
            course_rep_id?: string | null;
            department?: string | null;
            level?: string | null;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Course, "id">>>;
        Relationships: [];
      };
      enrollments: {
        Row: TableRow<Enrollment>;
        Insert: TableRow<
          Omit<Enrollment, "id" | "enrolled_at"> & {
            id?: string;
            enrolled_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Enrollment, "id">>>;
        Relationships: [];
      };
      assignments: {
        Row: TableRow<Assignment>;
        Insert: TableRow<
          Omit<Assignment, "id" | "created_at" | "instructions" | "requires_video_defense" | "allow_late"> & {
            id?: string;
            instructions?: string | null;
            requires_video_defense?: boolean;
            allow_late?: boolean;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Assignment, "id">>>;
        Relationships: [];
      };
      submissions: {
        Row: TableRow<Submission>;
        Insert: TableRow<
          Omit<Submission, "id" | "submitted_at" | "file_url" | "video_url" | "status" | "score" | "feedback"> & {
            id?: string;
            file_url?: string | null;
            video_url?: string | null;
            status?: SubmissionStatus;
            score?: number | null;
            feedback?: string | null;
            submitted_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Submission, "id">>>;
        Relationships: [];
      };
      result_batches: {
        Row: TableRow<ResultBatch>;
        Insert: TableRow<
          Omit<ResultBatch, "id" | "created_at" | "status" | "published_at"> & {
            id?: string;
            status?: ResultBatchStatus;
            published_at?: string | null;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<ResultBatch, "id">>>;
        Relationships: [];
      };
      course_results: {
        Row: TableRow<CourseResult>;
        Insert: TableRow<
          Omit<CourseResult, "id" | "student_name_raw" | "score" | "grade" | "grade_point"> & {
            id?: string;
            student_name_raw?: string | null;
            score?: number | null;
            grade?: string | null;
            grade_point?: number | null;
          }
        >;
        Update: TableRow<Partial<Omit<CourseResult, "id">>>;
        Relationships: [];
      };
      student_gpa_records: {
        Row: TableRow<StudentGpaRecord>;
        Insert: TableRow<
          Omit<StudentGpaRecord, "id" | "created_at" | "source"> & {
            id?: string;
            source?: GpaRecordSource;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<StudentGpaRecord, "id">>>;
        Relationships: [];
      };
      textbooks: {
        Row: TableRow<Textbook>;
        Insert: TableRow<
          Omit<Textbook, "id" | "created_at"> & {
            id?: string;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Textbook, "id">>>;
        Relationships: [];
      };
      textbook_payments: {
        Row: TableRow<TextbookPayment>;
        Insert: TableRow<
          Omit<
            TextbookPayment,
            | "id"
            | "created_at"
            | "ai_extracted_ref"
            | "ai_extracted_amount"
            | "payment_status"
            | "collected"
            | "collected_at"
            | "confirmed_by"
          > & {
            id?: string;
            ai_extracted_ref?: string | null;
            ai_extracted_amount?: number | null;
            payment_status?: PaymentStatus;
            collected?: boolean;
            collected_at?: string | null;
            confirmed_by?: string | null;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<TextbookPayment, "id">>>;
        Relationships: [];
      };
      live_sessions: {
        Row: TableRow<LiveSession>;
        Insert: TableRow<
          Omit<LiveSession, "id" | "created_at" | "status"> & {
            id?: string;
            status?: LiveSessionStatus;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<LiveSession, "id">>>;
        Relationships: [];
      };
      course_messages: {
        Row: TableRow<CourseMessage>;
        Insert: TableRow<
          Omit<CourseMessage, "id" | "created_at" | "is_pinned"> & {
            id?: string;
            is_pinned?: boolean;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<CourseMessage, "id">>>;
        Relationships: [];
      };
      broadcasts: {
        Row: TableRow<Broadcast>;
        Insert: TableRow<
          Omit<Broadcast, "id" | "created_at" | "channels"> & {
            id?: string;
            channels?: BroadcastChannel[];
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Broadcast, "id">>>;
        Relationships: [];
      };
      broadcast_deliveries: {
        Row: TableRow<BroadcastDelivery>;
        Insert: TableRow<
          Omit<BroadcastDelivery, "id" | "updated_at" | "status"> & {
            id?: string;
            status?: BroadcastDeliveryStatus;
            updated_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<BroadcastDelivery, "id">>>;
        Relationships: [];
      };
      notifications: {
        Row: TableRow<Notification>;
        Insert: TableRow<
          Omit<Notification, "id" | "created_at" | "is_read" | "link"> & {
            id?: string;
            is_read?: boolean;
            link?: string | null;
            created_at?: string;
          }
        >;
        Update: TableRow<Partial<Omit<Notification, "id">>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

