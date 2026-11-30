-- ============================================================================
-- UniFlow RLS & Security Hardening Migration (002)
-- Idempotent migration: safe to re-run against an existing UniFlow database.
-- ============================================================================

-- 1. Prevent non-admin users from escalating their own role via public.users UPDATE
CREATE OR REPLACE FUNCTION public.prevent_self_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- Allow privileged server/service_role or admin users to update roles.
    IF current_setting('role', true) = 'service_role'
       OR auth.uid() IS NULL
       OR public.is_admin() THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Forbidden: cannot modify your own role.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_self_role_escalation ON public.users;
CREATE TRIGGER trg_prevent_self_role_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_role_escalation();

-- 2. Harden notifications RLS:
--    - Users can SELECT, UPDATE (is_read), and DELETE only their own rows.
--    - Users can INSERT own notifications, and course staff can INSERT notifications
--      for students enrolled in courses they manage.
DROP POLICY IF EXISTS "Users manage own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
CREATE POLICY "Users view own notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users or course staff can create notifications" ON public.notifications;
CREATE POLICY "Users or course staff can create notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.enrollments e
      WHERE e.student_id = user_id
        AND public.is_course_staff(e.course_id)
    )
  );

-- 3. Re-assert Course Rep & Lecturer access on textbook_payments
DROP POLICY IF EXISTS "Students and course staff can view textbook_payments" ON public.textbook_payments;
CREATE POLICY "Students and course staff can view textbook_payments"
  ON public.textbook_payments FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id
        AND public.is_course_staff(t.course_id)
    )
  );

DROP POLICY IF EXISTS "Course staff can update textbook_payments" ON public.textbook_payments;
CREATE POLICY "Course staff can update textbook_payments"
  ON public.textbook_payments FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id
        AND public.is_course_staff(t.course_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.textbooks t
      WHERE t.id = textbook_id
        AND public.is_course_staff(t.course_id)
    )
  );

-- 4. Re-assert Course Staff & Recipient access on broadcast_deliveries
DROP POLICY IF EXISTS "Recipients and staff can view broadcast_deliveries" ON public.broadcast_deliveries;
CREATE POLICY "Recipients and staff can view broadcast_deliveries"
  ON public.broadcast_deliveries FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.broadcasts b
      WHERE b.id = broadcast_id
        AND public.is_course_staff(b.course_id)
    )
  );

