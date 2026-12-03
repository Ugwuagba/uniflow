import { redirect } from "next/navigation";
import { connection } from "next/server";
import { normalizeUserRole } from "@/lib/auth/roles";
import { syncUserProfileFromAuth } from "@/lib/auth/sync-profile";
import {
  matchesCourseDepartmentLevel,
  normalizeRepRank,
  type RepRank,
} from "@/lib/constants/academics";
import { calculateGpa, getAcademicStanding } from "@/lib/results/gpa";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Course, UserRole } from "@/types/database";

export interface CurrentUserContext {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  repRank: RepRank | null;
  department: string;
  matricNumber: string | null;
  level: string | null;
}

export interface CourseWithCounts extends Course {
  enrolledCount: number;
  lecturerName?: string | null;
}

/**
 * Fetches the authenticated user's profile and role, redirecting to /login if unauthenticated.
 */
export async function requireCurrentUserContext(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: CurrentUserContext;
}> {
  await connection();
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) {
    redirect("/login");
  }

  let { data: profile } = await supabase
    .from("users")
    .select("full_name, email, role, rep_rank, department, matric_number, level")
    .eq("id", authUser.id)
    .maybeSingle();

  const metadata = authUser.user_metadata ?? {};
  const needsProfileSync =
    !profile ||
    (!profile.department && typeof metadata.department === "string") ||
    (!profile.level && typeof metadata.level === "string") ||
    (profile.role === "course_rep" &&
      !profile.rep_rank &&
      typeof metadata.rep_rank === "string");

  if (needsProfileSync) {
    await syncUserProfileFromAuth(supabase, authUser);
    const refreshed = await supabase
      .from("users")
      .select("full_name, email, role, rep_rank, department, matric_number, level")
      .eq("id", authUser.id)
      .maybeSingle();
    profile = refreshed.data;
  }

  const role = normalizeUserRole(
    profile?.role ?? (typeof metadata.role === "string" ? metadata.role : null)
  );
  const repRank =
    role === "course_rep"
      ? normalizeRepRank(
          profile?.rep_rank ??
            (typeof metadata.rep_rank === "string" ? metadata.rep_rank : null)
        )
      : null;

  return {
    supabase,
    user: {
      id: authUser.id,
      fullName:
        profile?.full_name ??
        (typeof metadata.full_name === "string" ? metadata.full_name : null) ??
        authUser.email ??
        "UniFlow User",
      email: profile?.email ?? authUser.email ?? "",
      role,
      repRank,
      department:
        profile?.department ??
        (typeof metadata.department === "string" ? metadata.department : null) ??
        "Department not set",
      matricNumber:
        profile?.matric_number ??
        (typeof metadata.matric_number === "string"
          ? metadata.matric_number
          : null),
      level:
        profile?.level ??
        (typeof metadata.level === "string" ? metadata.level : null),
    },
  };
}

/**
 * Fetches courses created by a lecturer along with enrolled student and active assignment counts.
 */
export async function getLecturerDashboardData(
  supabase: Awaited<ReturnType<typeof createClient>>,
  lecturerId: string
) {
  await connection();
  const { data: coursesData } = await supabase
    .from("courses")
    .select("*")
    .eq("lecturer_id", lecturerId)
    .order("created_at", { ascending: false });

  const courses = coursesData ?? [];
  const courseIds = courses.map((c) => c.id);

  if (courseIds.length === 0) {
    return {
      courses: [] as CourseWithCounts[],
      totalStudents: 0,
      activeAssignments: 0,
    };
  }

  const [{ data: enrollments }, { count: activeAssignmentsCount }] =
    await Promise.all([
      supabase
        .from("enrollments")
        .select("course_id")
        .in("course_id", courseIds),
      supabase
        .from("assignments")
        .select("id", { count: "exact", head: true })
        .in("course_id", courseIds)
        .gte("deadline_at", new Date().toISOString()),
    ]);

  const countMap = new Map<string, number>();
  (enrollments ?? []).forEach((row) => {
    countMap.set(row.course_id, (countMap.get(row.course_id) ?? 0) + 1);
  });

  const enriched: CourseWithCounts[] = courses.map((course) => ({
    ...course,
    enrolledCount: countMap.get(course.id) ?? 0,
  }));

  const totalStudents = enriched.reduce(
    (sum, course) => sum + course.enrolledCount,
    0
  );

  return {
    courses: enriched,
    totalStudents,
    activeAssignments: activeAssignmentsCount ?? 0,
  };
}

/**
 * Fetches courses a student/course rep is enrolled in (or assigned to as course rep), plus pending assignment count.
 */
export async function getStudentDashboardData(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
) {
  await connection();
  const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : supabase;

  const [
    { data: userProfile },
    { data: enrollmentRows },
    { data: repCourses },
    { data: gpaRows },
  ] = await Promise.all([
    dbClient
      .from("users")
      .select("role, department, level")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("enrollments")
      .select("course_id")
      .eq("student_id", userId),
    supabase
      .from("courses")
      .select("*")
      .eq("course_rep_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("student_gpa_records")
      .select("credit_units, grade_point")
      .eq("student_id", userId),
  ]);

  const enrolledIdSet = new Set((enrollmentRows ?? []).map((row) => row.course_id));
  let deptLevelCourseIds: string[] = [];

  if (
    userProfile?.role === "course_rep" &&
    userProfile.department &&
    userProfile.level
  ) {
    const { data: candidateCourses } = await dbClient
      .from("courses")
      .select("id, department, level")
      .order("created_at", { ascending: false });

    const matchedCourses = (candidateCourses ?? []).filter((course) =>
      matchesCourseDepartmentLevel(
        userProfile.department,
        userProfile.level,
        course.department,
        course.level
      )
    );

    deptLevelCourseIds = matchedCourses.map((c) => c.id);

    const missingEnrollments = deptLevelCourseIds
      .filter((courseId) => !enrolledIdSet.has(courseId))
      .map((courseId) => ({
        course_id: courseId,
        student_id: userId,
      }));

    if (missingEnrollments.length > 0) {
      await dbClient
        .from("enrollments")
        .upsert(missingEnrollments, {
          onConflict: "course_id,student_id",
          ignoreDuplicates: true,
        });
    }
  }

  const gpaRecords = gpaRows ?? [];
  const gpaSummary = calculateGpa(gpaRecords);
  const cgpa = gpaRecords.length > 0 ? gpaSummary.gpa : null;
  const cgpaStanding =
    cgpa !== null ? getAcademicStanding(cgpa).label : null;

  const enrolledIds = Array.from(enrolledIdSet);
  const allCourseIds = Array.from(
    new Set([
      ...enrolledIds,
      ...(repCourses ?? []).map((c) => c.id),
      ...deptLevelCourseIds,
    ])
  );

  if (allCourseIds.length === 0) {
    return {
      courses: [] as CourseWithCounts[],
      pendingAssignments: 0,
      cgpa,
      cgpaStanding,
    };
  }

  const [
    { data: coursesData },
    { data: allEnrollments },
    { data: upcomingAssignments },
    { data: studentSubmissions },
  ] = await Promise.all([
    dbClient
      .from("courses")
      .select("*")
      .in("id", allCourseIds)
      .order("created_at", { ascending: false }),
    dbClient
      .from("enrollments")
      .select("course_id")
      .in("course_id", allCourseIds),
    dbClient
      .from("assignments")
      .select("id")
      .in("course_id", allCourseIds)
      .gte("deadline_at", new Date().toISOString()),
    supabase
      .from("submissions")
      .select("assignment_id")
      .eq("student_id", userId),
  ]);

  const courses = coursesData ?? [];
  const lecturerIds = Array.from(new Set(courses.map((c) => c.lecturer_id)));
  const lecturerMap = new Map<string, string>();

  if (lecturerIds.length > 0) {
    const { data: lecturers } = await supabase
      .from("users")
      .select("id, full_name")
      .in("id", lecturerIds);
    (lecturers ?? []).forEach((lec) => {
      lecturerMap.set(lec.id, lec.full_name);
    });
  }

  const countMap = new Map<string, number>();
  (allEnrollments ?? []).forEach((row) => {
    countMap.set(row.course_id, (countMap.get(row.course_id) ?? 0) + 1);
  });

  const submittedIds = new Set(
    (studentSubmissions ?? []).map((s) => s.assignment_id)
  );
  const pendingAssignments = (upcomingAssignments ?? []).filter(
    (a) => !submittedIds.has(a.id)
  ).length;

  const enriched: CourseWithCounts[] = courses.map((course) => ({
    ...course,
    enrolledCount: countMap.get(course.id) ?? 0,
    lecturerName: lecturerMap.get(course.lecturer_id) ?? null,
  }));

  return {
    courses: enriched,
    pendingAssignments,
    cgpa,
    cgpaStanding,
  };
}

