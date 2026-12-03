-- ============================================================================
-- UniFlow Department + Level Course Reps (003)
-- Adds rep_rank on public.users (2 slots per department + level: main/assistant),
-- department + level on public.courses, and splits Lecturer vs Course Rep RLS.
-- ============================================================================

-- 1. Add rep_rank to public.users and enforce 1 main + 1 assistant slot per (department, level)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS rep_rank text
    CHECK (rep_rank IN ('main', 'assistant'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_dept_level_rep_rank
  ON public.users (lower(trim(department)), lower(trim(level)), rep_rank)
  WHERE role = 'course_rep'
    AND rep_rank IS NOT NULL
    AND department IS NOT NULL
    AND level IS NOT NULL;

-- 2. Add department and level to public.courses
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS department text;

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS level text;

CREATE INDEX IF NOT EXISTS idx_courses_department_level
  ON public.courses (lower(trim(department)), lower(trim(level)));

-- 3. Update handle_new_user() trigger to sync rep_rank alongside department & level
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta_role text;
  resolved_role text;
  meta_rep_rank text;
  resolved_rep_rank text;
  resolved_name text;
BEGIN
  meta_role := lower(trim(COALESCE(new.raw_user_meta_data ->> 'role', 'student')));
  IF meta_role IN ('student', 'lecturer', 'course_rep', 'admin') THEN
    resolved_role := meta_role;
  ELSE
    resolved_role := 'student';
  END IF;

  meta_rep_rank := lower(trim(COALESCE(new.raw_user_meta_data ->> 'rep_rank', '')));
  IF resolved_role = 'course_rep' AND meta_rep_rank IN ('main', 'assistant') THEN
    resolved_rep_rank := meta_rep_rank;
  ELSE
    resolved_rep_rank := NULL;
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
    rep_rank,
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
    resolved_rep_rank,
    NULLIF(trim(new.raw_user_meta_data ->> 'department'), ''),
    NULLIF(trim(new.raw_user_meta_data ->> 'level'), '')
  )
  ON CONFLICT (id) DO UPDATE SET
    rep_rank = COALESCE(public.users.rep_rank, EXCLUDED.rep_rank),
    department = COALESCE(public.users.department, EXCLUDED.department),
    level = COALESCE(public.users.level, EXCLUDED.level);

  RETURN new;
END;
$$;

-- 4. Update RLS helper functions to recognize Department + Level Course Reps
CREATE OR REPLACE FUNCTION public.is_course_rep(target_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    JOIN public.users u ON u.id = auth.uid()
    WHERE c.id = target_course_id
      AND (
        c.course_rep_id = auth.uid()
        OR (
          u.role = 'course_rep'
          AND c.department IS NOT NULL
          AND c.level IS NOT NULL
          AND u.department IS NOT NULL
          AND u.level IS NOT NULL
          AND lower(trim(u.department)) = lower(trim(c.department))
          AND lower(trim(u.level)) = lower(trim(c.level))
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_course_staff(target_course_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_course_lecturer(target_course_id)
  OR public.is_course_rep(target_course_id);
$$;

-- 5. Textbooks & Textbook Payments: ONLY Course Reps manage; Lecturers & Students can view
DROP POLICY IF EXISTS "Course staff can manage textbooks" ON public.textbooks;
DROP POLICY IF EXISTS "Course reps can manage textbooks" ON public.textbooks;
CREATE POLICY "Course reps can manage textbooks"
  ON public.textbooks FOR ALL
  TO authenticated
  USING (public.is_course_rep(course_id))
  WITH CHECK (public.is_course_rep(course_id));

DROP POLICY IF EXISTS "Course staff can update textbook_payments" ON public.textbook_payments;
DROP POLICY IF EXISTS "Course reps can update textbook_payments" ON public.textbook_payments;
CREATE POLICY "Course reps can update textbook_payments"
  ON public.textbook_payments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_rep(t.course_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_rep(t.course_id)
    )
  );

DROP POLICY IF EXISTS "Students or staff can delete textbook_payments" ON public.textbook_payments;
CREATE POLICY "Students or staff can delete textbook_payments"
  ON public.textbook_payments FOR DELETE
  TO authenticated
  USING (
    (student_id = auth.uid() AND payment_status = 'pending')
    OR EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id AND public.is_course_rep(t.course_id)
    )
  );

-- 6. Assignments: Course Reps & Lecturers can create; ONLY Lecturers update/delete
DROP POLICY IF EXISTS "Lecturers can manage assignments" ON public.assignments;
DROP POLICY IF EXISTS "Course staff can create assignments" ON public.assignments;
CREATE POLICY "Course staff can create assignments"
  ON public.assignments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_course_staff(course_id));

DROP POLICY IF EXISTS "Lecturers can update assignments" ON public.assignments;
CREATE POLICY "Lecturers can update assignments"
  ON public.assignments FOR UPDATE
  TO authenticated
  USING (public.is_course_lecturer(course_id))
  WITH CHECK (public.is_course_lecturer(course_id));

DROP POLICY IF EXISTS "Lecturers can delete assignments" ON public.assignments;
CREATE POLICY "Lecturers can delete assignments"
  ON public.assignments FOR DELETE
  TO authenticated
  USING (public.is_course_lecturer(course_id));

-- 7. Course Messages: Lecturers cannot insert into student discussion
DROP POLICY IF EXISTS "Course members can send course_messages" ON public.course_messages;
CREATE POLICY "Course members can send course_messages"
  ON public.course_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_course_member(course_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.courses c
      WHERE c.id = course_id AND c.lecturer_id = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'lecturer'
    )
  );
