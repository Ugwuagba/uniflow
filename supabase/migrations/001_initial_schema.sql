-- ============================================================================
-- UniFlow Initial PostgreSQL Schema
-- Idempotent migration: safe to re-run against a Supabase PostgreSQL database.
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 2. Tables
-- ============================================================================

-- 2.1 Users (1:1 profile linked to auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL UNIQUE,
  phone_whatsapp text,
  matric_number text UNIQUE,
  role text NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'lecturer', 'course_rep', 'admin')),
  department text,
  level text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 Courses
CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL,
  title text NOT NULL,
  credit_units int NOT NULL CHECK (credit_units > 0),
  join_code text NOT NULL UNIQUE,
  lecturer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_rep_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  semester text NOT NULL,
  session text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 Enrollments
CREATE TABLE IF NOT EXISTS public.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, student_id)
);

-- 2.4 Assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  instructions text,
  requires_video_defense boolean NOT NULL DEFAULT false,
  deadline_at timestamptz NOT NULL,
  allow_late boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.5 Submissions
CREATE TABLE IF NOT EXISTS public.submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  file_url text,
  video_url text,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'late', 'graded')),
  score numeric,
  feedback text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id)
);

-- 2.6 Result Batches (Broadsheet uploads)
CREATE TABLE IF NOT EXISTS public.result_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_file_url text NOT NULL,
  status text NOT NULL DEFAULT 'parsing'
    CHECK (status IN ('parsing', 'review', 'published')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.7 Course Results (Parsed rows from broadsheets)
CREATE TABLE IF NOT EXISTS public.course_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.result_batches(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  matric_number text NOT NULL,
  student_name_raw text,
  score numeric,
  grade text,
  grade_point numeric
);

-- 2.8 Student GPA Records
CREATE TABLE IF NOT EXISTS public.student_gpa_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_code text NOT NULL,
  credit_units int NOT NULL CHECK (credit_units > 0),
  grade_point numeric NOT NULL CHECK (grade_point >= 0),
  level text NOT NULL,
  semester text NOT NULL,
  source text NOT NULL DEFAULT 'claimed'
    CHECK (source IN ('claimed', 'manual')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.9 Textbooks
CREATE TABLE IF NOT EXISTS public.textbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title text NOT NULL,
  price numeric NOT NULL CHECK (price >= 0),
  payment_details text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.10 Textbook Payments
CREATE TABLE IF NOT EXISTS public.textbook_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  textbook_id uuid NOT NULL REFERENCES public.textbooks(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  receipt_url text NOT NULL,
  ai_extracted_ref text UNIQUE,
  ai_extracted_amount numeric,
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'confirmed', 'flagged')),
  collected boolean NOT NULL DEFAULT false,
  collected_at timestamptz,
  confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.11 Live Sessions
CREATE TABLE IF NOT EXISTS public.live_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  livekit_room_id text NOT NULL UNIQUE,
  title text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'live', 'ended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.12 Course Messages
CREATE TABLE IF NOT EXISTS public.course_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.13 Broadcasts
CREATE TABLE IF NOT EXISTS public.broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  channels text[] NOT NULL DEFAULT ARRAY['in_app']::text[],
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.14 Broadcast Deliveries
CREATE TABLE IF NOT EXISTS public.broadcast_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid NOT NULL REFERENCES public.broadcasts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'email', 'whatsapp')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.15 Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);
CREATE INDEX IF NOT EXISTS idx_users_matric_number ON public.users(matric_number);

CREATE INDEX IF NOT EXISTS idx_courses_lecturer_id ON public.courses(lecturer_id);
CREATE INDEX IF NOT EXISTS idx_courses_course_rep_id ON public.courses(course_rep_id);
CREATE INDEX IF NOT EXISTS idx_courses_course_code ON public.courses(course_code);

CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON public.enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON public.enrollments(student_id);

CREATE INDEX IF NOT EXISTS idx_assignments_course_id ON public.assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_assignments_deadline_at ON public.assignments(deadline_at);

CREATE INDEX IF NOT EXISTS idx_submissions_assignment_id ON public.submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON public.submissions(student_id);

CREATE INDEX IF NOT EXISTS idx_result_batches_course_id ON public.result_batches(course_id);
CREATE INDEX IF NOT EXISTS idx_result_batches_uploaded_by ON public.result_batches(uploaded_by);

CREATE INDEX IF NOT EXISTS idx_course_results_batch_id ON public.course_results(batch_id);
CREATE INDEX IF NOT EXISTS idx_course_results_course_matric ON public.course_results(course_id, matric_number);

CREATE INDEX IF NOT EXISTS idx_student_gpa_records_student_id ON public.student_gpa_records(student_id);
CREATE INDEX IF NOT EXISTS idx_student_gpa_records_level_sem ON public.student_gpa_records(student_id, level, semester);

CREATE INDEX IF NOT EXISTS idx_textbooks_course_id ON public.textbooks(course_id);
CREATE INDEX IF NOT EXISTS idx_textbooks_created_by ON public.textbooks(created_by);

CREATE INDEX IF NOT EXISTS idx_textbook_payments_textbook_id ON public.textbook_payments(textbook_id);
CREATE INDEX IF NOT EXISTS idx_textbook_payments_student_id ON public.textbook_payments(student_id);
CREATE INDEX IF NOT EXISTS idx_textbook_payments_status ON public.textbook_payments(payment_status);

CREATE INDEX IF NOT EXISTS idx_live_sessions_course_id ON public.live_sessions(course_id);
CREATE INDEX IF NOT EXISTS idx_live_sessions_status ON public.live_sessions(status);

CREATE INDEX IF NOT EXISTS idx_course_messages_course_created ON public.course_messages(course_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_messages_sender_id ON public.course_messages(sender_id);

CREATE INDEX IF NOT EXISTS idx_broadcasts_course_id ON public.broadcasts(course_id);
CREATE INDEX IF NOT EXISTS idx_broadcasts_sender_id ON public.broadcasts(sender_id);

CREATE INDEX IF NOT EXISTS idx_broadcast_deliveries_broadcast_id ON public.broadcast_deliveries(broadcast_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_deliveries_user_id ON public.broadcast_deliveries(user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read) WHERE is_read = false;

-- ============================================================================
-- 4. Auth Trigger: Auto-create public.users row on auth.users signup
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta_role text;
  resolved_role text;
  resolved_name text;
BEGIN
  meta_role := lower(trim(COALESCE(new.raw_user_meta_data ->> 'role', 'student')));
  IF meta_role IN ('student', 'lecturer', 'course_rep', 'admin') THEN
    resolved_role := meta_role;
  ELSE
    resolved_role := 'student';
  END IF;

  resolved_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(split_part(COALESCE(new.email, ''), '@', 1), ''),
    'UniFlow User'
  );

  INSERT INTO public.users (
    id,
    full_name,
    email,
    phone_whatsapp,
    matric_number,
    role,
    department,
    level
  )
  VALUES (
    new.id,
    resolved_name,
    COALESCE(new.email, ''),
    NULLIF(trim(new.raw_user_meta_data ->> 'phone_whatsapp'), ''),
    NULLIF(trim(new.raw_user_meta_data ->> 'matric_number'), ''),
    resolved_role,
    NULLIF(trim(new.raw_user_meta_data ->> 'department'), ''),
    NULLIF(trim(new.raw_user_meta_data ->> 'level'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 5. RLS Helper Functions (SECURITY DEFINER to prevent recursive policy checks)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_course_lecturer(target_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = target_course_id
      AND c.lecturer_id = auth.uid()
  )
  OR public.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_course_staff(target_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = target_course_id
      AND (c.lecturer_id = auth.uid() OR c.course_rep_id = auth.uid())
  )
  OR public.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_course_member(target_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_course_staff(target_course_id)
  OR EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.course_id = target_course_id
      AND e.student_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.shares_course_with(target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE public.is_course_member(c.id)
      AND (
        c.lecturer_id = target_user_id
        OR c.course_rep_id = target_user_id
        OR EXISTS (
          SELECT 1
          FROM public.enrollments e
          WHERE e.course_id = c.id
            AND e.student_id = target_user_id
        )
      )
  );
$$;

-- ============================================================================
-- 6. Row-Level Security (RLS) Enablement & Policies
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_gpa_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbook_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcast_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 6.1 users
DROP POLICY IF EXISTS "Users can view own profile or course peers" ON public.users;
CREATE POLICY "Users can view own profile or course peers"
  ON public.users FOR SELECT
  TO authenticated
  USING (
    auth.uid() = id
    OR public.is_admin()
    OR public.shares_course_with(id)
  );

DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
CREATE POLICY "Users can update own profile"
  ON public.users FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 6.2 courses
DROP POLICY IF EXISTS "Course members can view courses" ON public.courses;
CREATE POLICY "Course members can view courses"
  ON public.courses FOR SELECT
  TO authenticated
  USING (public.is_course_member(id));

DROP POLICY IF EXISTS "Lecturers can create courses" ON public.courses;
CREATE POLICY "Lecturers can create courses"
  ON public.courses FOR INSERT
  TO authenticated
  WITH CHECK (
    lecturer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role IN ('lecturer', 'admin')
    )
  );

DROP POLICY IF EXISTS "Lecturers can update own courses" ON public.courses;
CREATE POLICY "Lecturers can update own courses"
  ON public.courses FOR UPDATE
  TO authenticated
  USING (public.is_course_lecturer(id))
  WITH CHECK (public.is_course_lecturer(id));

DROP POLICY IF EXISTS "Lecturers can delete own courses" ON public.courses;
CREATE POLICY "Lecturers can delete own courses"
  ON public.courses FOR DELETE
  TO authenticated
  USING (public.is_course_lecturer(id));

-- 6.3 enrollments
DROP POLICY IF EXISTS "Students and staff can view enrollments" ON public.enrollments;
CREATE POLICY "Students and staff can view enrollments"
  ON public.enrollments FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR public.is_course_staff(course_id)
  );

DROP POLICY IF EXISTS "Students or staff can create enrollments" ON public.enrollments;
CREATE POLICY "Students or staff can create enrollments"
  ON public.enrollments FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    OR public.is_course_staff(course_id)
  );

DROP POLICY IF EXISTS "Students or lecturers can remove enrollments" ON public.enrollments;
CREATE POLICY "Students or lecturers can remove enrollments"
  ON public.enrollments FOR DELETE
  TO authenticated
  USING (
    student_id = auth.uid()
    OR public.is_course_lecturer(course_id)
  );

-- 6.4 assignments
DROP POLICY IF EXISTS "Course members can view assignments" ON public.assignments;
CREATE POLICY "Course members can view assignments"
  ON public.assignments FOR SELECT
  TO authenticated
  USING (public.is_course_member(course_id));

DROP POLICY IF EXISTS "Lecturers can manage assignments" ON public.assignments;
CREATE POLICY "Lecturers can manage assignments"
  ON public.assignments FOR ALL
  TO authenticated
  USING (public.is_course_lecturer(course_id))
  WITH CHECK (public.is_course_lecturer(course_id));

-- 6.5 submissions
DROP POLICY IF EXISTS "Students and lecturers can view submissions" ON public.submissions;
CREATE POLICY "Students and lecturers can view submissions"
  ON public.submissions FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND public.is_course_lecturer(a.course_id)
    )
  );

DROP POLICY IF EXISTS "Enrolled students can create submissions" ON public.submissions;
CREATE POLICY "Enrolled students can create submissions"
  ON public.submissions FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND public.is_course_member(a.course_id)
    )
  );

DROP POLICY IF EXISTS "Students and lecturers can update submissions" ON public.submissions;
CREATE POLICY "Students and lecturers can update submissions"
  ON public.submissions FOR UPDATE
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND public.is_course_lecturer(a.course_id)
    )
  )
  WITH CHECK (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND public.is_course_lecturer(a.course_id)
    )
  );

DROP POLICY IF EXISTS "Students and lecturers can delete submissions" ON public.submissions;
CREATE POLICY "Students and lecturers can delete submissions"
  ON public.submissions FOR DELETE
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_id AND public.is_course_lecturer(a.course_id)
    )
  );

-- 6.6 result_batches
DROP POLICY IF EXISTS "Lecturers and enrolled members on published batches can view result_batches" ON public.result_batches;
CREATE POLICY "Lecturers and enrolled members on published batches can view result_batches"
  ON public.result_batches FOR SELECT
  TO authenticated
  USING (
    public.is_course_lecturer(course_id)
    OR (status = 'published' AND public.is_course_member(course_id))
  );

DROP POLICY IF EXISTS "Lecturers can manage result_batches" ON public.result_batches;
CREATE POLICY "Lecturers can manage result_batches"
  ON public.result_batches FOR ALL
  TO authenticated
  USING (public.is_course_lecturer(course_id))
  WITH CHECK (public.is_course_lecturer(course_id));

-- 6.7 course_results
DROP POLICY IF EXISTS "Lecturers and members on published results can view course_results" ON public.course_results;
CREATE POLICY "Lecturers and members on published results can view course_results"
  ON public.course_results FOR SELECT
  TO authenticated
  USING (
    public.is_course_lecturer(course_id)
    OR (
      public.is_course_member(course_id)
      AND EXISTS (
        SELECT 1 FROM public.result_batches rb
        WHERE rb.id = batch_id AND rb.status = 'published'
      )
    )
  );

DROP POLICY IF EXISTS "Lecturers can manage course_results" ON public.course_results;
CREATE POLICY "Lecturers can manage course_results"
  ON public.course_results FOR ALL
  TO authenticated
  USING (public.is_course_lecturer(course_id))
  WITH CHECK (public.is_course_lecturer(course_id));

-- 6.8 student_gpa_records
DROP POLICY IF EXISTS "Students manage own GPA records" ON public.student_gpa_records;
CREATE POLICY "Students manage own GPA records"
  ON public.student_gpa_records FOR ALL
  TO authenticated
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

-- 6.9 textbooks
DROP POLICY IF EXISTS "Course members can view textbooks" ON public.textbooks;
CREATE POLICY "Course members can view textbooks"
  ON public.textbooks FOR SELECT
  TO authenticated
  USING (public.is_course_member(course_id));

DROP POLICY IF EXISTS "Course staff can manage textbooks" ON public.textbooks;
CREATE POLICY "Course staff can manage textbooks"
  ON public.textbooks FOR ALL
  TO authenticated
  USING (public.is_course_staff(course_id))
  WITH CHECK (public.is_course_staff(course_id));

-- 6.10 textbook_payments
DROP POLICY IF EXISTS "Students and course staff can view textbook_payments" ON public.textbook_payments;
CREATE POLICY "Students and course staff can view textbook_payments"
  ON public.textbook_payments FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_staff(t.course_id)
    )
  );

DROP POLICY IF EXISTS "Enrolled students can submit textbook_payments" ON public.textbook_payments;
CREATE POLICY "Enrolled students can submit textbook_payments"
  ON public.textbook_payments FOR INSERT
  TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_member(t.course_id)
    )
  );

DROP POLICY IF EXISTS "Course staff can update textbook_payments" ON public.textbook_payments;
CREATE POLICY "Course staff can update textbook_payments"
  ON public.textbook_payments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_staff(t.course_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_staff(t.course_id)
    )
  );

DROP POLICY IF EXISTS "Students or staff can delete textbook_payments" ON public.textbook_payments;
CREATE POLICY "Students or staff can delete textbook_payments"
  ON public.textbook_payments FOR DELETE
  TO authenticated
  USING (
    (student_id = auth.uid() AND payment_status = 'pending')
    OR EXISTS (
      SELECT 1 FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_staff(t.course_id)
    )
  );

-- 6.11 live_sessions
DROP POLICY IF EXISTS "Course members can view live_sessions" ON public.live_sessions;
CREATE POLICY "Course members can view live_sessions"
  ON public.live_sessions FOR SELECT
  TO authenticated
  USING (public.is_course_member(course_id));

DROP POLICY IF EXISTS "Course staff can manage live_sessions" ON public.live_sessions;
CREATE POLICY "Course staff can manage live_sessions"
  ON public.live_sessions FOR ALL
  TO authenticated
  USING (public.is_course_staff(course_id))
  WITH CHECK (public.is_course_staff(course_id));

-- 6.12 course_messages
DROP POLICY IF EXISTS "Course members can view course_messages" ON public.course_messages;
CREATE POLICY "Course members can view course_messages"
  ON public.course_messages FOR SELECT
  TO authenticated
  USING (public.is_course_member(course_id));

DROP POLICY IF EXISTS "Course members can send course_messages" ON public.course_messages;
CREATE POLICY "Course members can send course_messages"
  ON public.course_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_course_member(course_id)
  );

DROP POLICY IF EXISTS "Senders or staff can update course_messages" ON public.course_messages;
CREATE POLICY "Senders or staff can update course_messages"
  ON public.course_messages FOR UPDATE
  TO authenticated
  USING (
    sender_id = auth.uid()
    OR public.is_course_staff(course_id)
  )
  WITH CHECK (
    sender_id = auth.uid()
    OR public.is_course_staff(course_id)
  );

DROP POLICY IF EXISTS "Senders or staff can delete course_messages" ON public.course_messages;
CREATE POLICY "Senders or staff can delete course_messages"
  ON public.course_messages FOR DELETE
  TO authenticated
  USING (
    sender_id = auth.uid()
    OR public.is_course_staff(course_id)
  );

-- 6.13 broadcasts
DROP POLICY IF EXISTS "Course members can view broadcasts" ON public.broadcasts;
CREATE POLICY "Course members can view broadcasts"
  ON public.broadcasts FOR SELECT
  TO authenticated
  USING (public.is_course_member(course_id));

DROP POLICY IF EXISTS "Course staff can manage broadcasts" ON public.broadcasts;
CREATE POLICY "Course staff can manage broadcasts"
  ON public.broadcasts FOR ALL
  TO authenticated
  USING (public.is_course_staff(course_id))
  WITH CHECK (public.is_course_staff(course_id));

-- 6.14 broadcast_deliveries
DROP POLICY IF EXISTS "Recipients and staff can view broadcast_deliveries" ON public.broadcast_deliveries;
CREATE POLICY "Recipients and staff can view broadcast_deliveries"
  ON public.broadcast_deliveries FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.broadcasts b
      WHERE b.id = broadcast_id AND public.is_course_staff(b.course_id)
    )
  );

DROP POLICY IF EXISTS "Course staff can manage broadcast_deliveries" ON public.broadcast_deliveries;
CREATE POLICY "Course staff can manage broadcast_deliveries"
  ON public.broadcast_deliveries FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.broadcasts b
      WHERE b.id = broadcast_id AND public.is_course_staff(b.course_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.broadcasts b
      WHERE b.id = broadcast_id AND public.is_course_staff(b.course_id)
    )
  );

-- 6.15 notifications
DROP POLICY IF EXISTS "Users manage own notifications" ON public.notifications;
CREATE POLICY "Users manage own notifications"
  ON public.notifications FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 7. Private Storage Buckets & Baseline Object Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('assignments', 'assignments', false),
  ('defense-videos', 'defense-videos', false),
  ('result-broadsheets', 'result-broadsheets', false),
  ('textbook-receipts', 'textbook-receipts', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated users can upload to own storage folder" ON storage.objects;
CREATE POLICY "Authenticated users can upload to own storage folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('assignments', 'defense-videos', 'result-broadsheets', 'textbook-receipts')
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Authenticated users can read own storage objects" ON storage.objects;
CREATE POLICY "Authenticated users can read own storage objects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('assignments', 'defense-videos', 'result-broadsheets', 'textbook-receipts')
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Authenticated users can delete own storage objects" ON storage.objects;
CREATE POLICY "Authenticated users can delete own storage objects"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('assignments', 'defense-videos', 'result-broadsheets', 'textbook-receipts')
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================================
-- 8. Supabase Realtime Publication
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'course_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.course_messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

