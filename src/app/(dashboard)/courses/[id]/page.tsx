import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, ShieldAlert, User } from "lucide-react";
import type { CourseMessageWithSender } from "@/app/actions/chat";
import type {
  BroadcastDeliveryCounts,
  BroadcastHistoryItem,
} from "@/components/chat/BroadcastsPanel";
import type { ChatParticipantInfo } from "@/components/chat/CourseChatTab";
import { CopyJoinCodeButton } from "@/components/courses/CopyJoinCodeButton";
import {
  CourseWorkspaceTabs,
  type RosterStudent,
} from "@/components/courses/CourseWorkspaceTabs";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { getDashboardPathForRole } from "@/lib/auth/roles";
import {
  formatRepRankLabel,
  isUserCourseRepForCourse,
  normalizeRepRank,
} from "@/lib/constants/academics";
import { requireCurrentUserContext } from "@/lib/courses/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CourseMessage,
  CourseResult,
  RepRank,
  Submission,
  TextbookPayment,
  UserRole,
} from "@/types/database";

interface CoursePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}

async function CourseWorkspaceContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id: courseId }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const { supabase, user } = await requireCurrentUserContext();
  const dashboardHref = getDashboardPathForRole(user.role);

  const readClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : supabase;

  const { data: course } = await readClient
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .maybeSingle();

  if (!course) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-danger-border bg-danger-bg text-danger">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <CardTitle className="pt-2">Access Denied</CardTitle>
          <CardDescription>
            You are not enrolled in this course, or the course does not exist.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Link
            href={dashboardHref}
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Dashboard
          </Link>
        </CardContent>
      </Card>
    );
  }

  const isLecturer = course.lecturer_id === user.id || user.role === "admin";
  const isCourseRep = isUserCourseRepForCourse(user, course);

  const { data: myEnrollment } = await readClient
    .from("enrollments")
    .select("id")
    .eq("course_id", course.id)
    .eq("student_id", user.id)
    .maybeSingle();

  if (!isLecturer && !isCourseRep && !myEnrollment) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-danger-border bg-danger-bg text-danger">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <CardTitle className="pt-2">Access Denied</CardTitle>
          <CardDescription>
            You must be enrolled in this course to open its workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Link
            href={dashboardHref}
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Dashboard
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isCourseRep && !myEnrollment) {
    await readClient.from("enrollments").upsert(
      {
        course_id: course.id,
        student_id: user.id,
      },
      { onConflict: "course_id,student_id", ignoreDuplicates: true }
    );
  }

  const isLecturerUser = isLecturer || user.role === "lecturer";

  const batchesQuery = readClient
    .from("result_batches")
    .select("*")
    .eq("course_id", course.id)
    .order("created_at", { ascending: false });

  const [
    { data: lecturerProfile },
    { data: enrollmentRows },
    { data: assignmentsData },
    { data: latestMessagesDesc },
    { data: pinnedMessagesData },
    { data: resultBatchesData },
    { data: textbooksData },
    { data: liveSessionsData },
    { data: broadcastsData },
  ] = await Promise.all([
    readClient
      .from("users")
      .select("id, full_name, role")
      .eq("id", course.lecturer_id)
      .maybeSingle(),
    readClient
      .from("enrollments")
      .select("student_id, enrolled_at")
      .eq("course_id", course.id)
      .order("enrolled_at", { ascending: true }),
    readClient
      .from("assignments")
      .select("*")
      .eq("course_id", course.id)
      .order("deadline_at", { ascending: true }),
    isLecturerUser
      ? Promise.resolve({ data: [] as CourseMessage[] })
      : readClient
          .from("course_messages")
          .select("*")
          .eq("course_id", course.id)
          .order("created_at", { ascending: false })
          .limit(50),
    isLecturerUser
      ? Promise.resolve({ data: [] as CourseMessage[] })
      : readClient
          .from("course_messages")
          .select("*")
          .eq("course_id", course.id)
          .eq("is_pinned", true)
          .order("created_at", { ascending: true }),
    isLecturer
      ? batchesQuery
      : batchesQuery.eq("status", "published"),
    readClient
      .from("textbooks")
      .select("*")
      .eq("course_id", course.id)
      .order("created_at", { ascending: false }),
    readClient
      .from("live_sessions")
      .select("*")
      .eq("course_id", course.id)
      .order("scheduled_at", { ascending: false }),
    readClient
      .from("broadcasts")
      .select("*")
      .eq("course_id", course.id)
      .order("created_at", { ascending: false }),
  ]);

  const liveSessions = liveSessionsData ?? [];
  const rawBroadcasts = broadcastsData ?? [];

  const canManageTextbooks = isCourseRep;
  const canViewAllPaymentSummaries = isCourseRep || isLecturer;
  const textbooks = textbooksData ?? [];
  const textbookIds = textbooks.map((t) => t.id);
  let textbookPayments: TextbookPayment[] = [];
  if (textbookIds.length > 0) {
    const paymentsQuery = readClient
      .from("textbook_payments")
      .select("*")
      .in("textbook_id", textbookIds)
      .order("created_at", { ascending: false });

    const { data: paymentsData } = canViewAllPaymentSummaries
      ? await paymentsQuery
      : await paymentsQuery.eq("student_id", user.id);

    textbookPayments = paymentsData ?? [];
  }

  const resultBatches = resultBatchesData ?? [];
  const batchIds = resultBatches.map((b) => b.id);
  let courseResults: CourseResult[] = [];
  if (batchIds.length > 0) {
    const { data: resultsData } = await readClient
      .from("course_results")
      .select("*")
      .in("batch_id", batchIds)
      .order("matric_number", { ascending: true });
    courseResults = resultsData ?? [];
  }

  let alreadyClaimedCourse = false;
  if (!isLecturer) {
    const { count: claimedCount } = await supabase
      .from("student_gpa_records")
      .select("id", { count: "exact", head: true })
      .eq("student_id", user.id)
      .eq("course_code", course.course_code.trim().toUpperCase());
    alreadyClaimedCourse = (claimedCount ?? 0) > 0;
  }

  const assignments = assignmentsData ?? [];
  const assignmentIds = assignments.map((a) => a.id);
  const submissionCounts: Record<string, number> = {};
  const mySubmissions: Record<string, Submission> = {};

  if (assignmentIds.length > 0) {
    if (isLecturer) {
      const { data: allSubmissions } = await readClient
        .from("submissions")
        .select("assignment_id")
        .in("assignment_id", assignmentIds);

      (allSubmissions ?? []).forEach((row) => {
        submissionCounts[row.assignment_id] =
          (submissionCounts[row.assignment_id] ?? 0) + 1;
      });
    } else {
      const { data: userSubmissions } = await supabase
        .from("submissions")
        .select("*")
        .in("assignment_id", assignmentIds)
        .eq("student_id", user.id);

      (userSubmissions ?? []).forEach((row) => {
        mySubmissions[row.assignment_id] = row;
      });
    }
  }

  const studentIds = (enrollmentRows ?? []).map((e) => e.student_id);
  const studentMap = new Map<
    string,
    {
      full_name: string;
      matric_number: string | null;
      level: string | null;
      department: string | null;
      role: UserRole;
      rep_rank: RepRank | null;
    }
  >();

  if (studentIds.length > 0) {
    const { data: studentProfiles } = await readClient
      .from("users")
      .select("id, full_name, matric_number, level, department, role, rep_rank")
      .in("id", studentIds);

    (studentProfiles ?? []).forEach((student) => {
      studentMap.set(student.id, {
        full_name: student.full_name,
        matric_number: student.matric_number,
        level: student.level,
        department: student.department,
        role: student.role,
        rep_rank: normalizeRepRank(student.rep_rank),
      });
    });
  }

  const roster: RosterStudent[] = (enrollmentRows ?? []).map((row) => {
    const profile = studentMap.get(row.student_id);
    const studentIsRep = profile
      ? isUserCourseRepForCourse(
          {
            id: row.student_id,
            role: profile.role,
            department: profile.department,
            level: profile.level,
          },
          course
        )
      : course.course_rep_id === row.student_id;

    return {
      id: row.student_id,
      fullName: profile?.full_name ?? "Enrolled Student",
      matricNumber: profile?.matric_number ?? null,
      level: profile?.level ?? null,
      enrolledAt: row.enrolled_at,
      isCourseRep: studentIsRep,
      repRank: studentIsRep ? (profile?.rep_rank ?? null) : null,
    };
  });

  // Resolve sender names and course roles for Realtime chat and initial history.
  const participantMap = new Map<string, ChatParticipantInfo>();
  if (lecturerProfile) {
    participantMap.set(lecturerProfile.id, {
      id: lecturerProfile.id,
      fullName: lecturerProfile.full_name,
      role: "lecturer",
    });
  }
  roster.forEach((student) => {
    participantMap.set(student.id, {
      id: student.id,
      fullName: student.fullName,
      role: student.isCourseRep ? "course_rep" : "student",
    });
  });

  const latestMessagesAsc = [...(latestMessagesDesc ?? [])].reverse();
  const rawPinnedMessages = pinnedMessagesData ?? [];
  const unknownSenderIds = Array.from(
    new Set(
      [...latestMessagesAsc, ...rawPinnedMessages, ...rawBroadcasts]
        .map((m) => m.sender_id)
        .filter((id) => !participantMap.has(id))
    )
  );

  if (unknownSenderIds.length > 0) {
    const { data: extraSenders } = await readClient
      .from("users")
      .select("id, full_name, role")
      .in("id", unknownSenderIds);

    (extraSenders ?? []).forEach((sender) => {
      const resolvedRole: UserRole =
        sender.id === course.lecturer_id
          ? "lecturer"
          : sender.id === course.course_rep_id
          ? "course_rep"
          : sender.role;
      participantMap.set(sender.id, {
        id: sender.id,
        fullName: sender.full_name,
        role: resolvedRole,
      });
    });
  }

  const enrichChatMessage = (
    msg: (typeof latestMessagesAsc)[number]
  ): CourseMessageWithSender => {
    const sender = participantMap.get(msg.sender_id);
    return {
      ...msg,
      sender_name: sender?.fullName ?? "Course Member",
      sender_role: sender?.role ?? "student",
    };
  };

  const initialMessages = latestMessagesAsc.map(enrichChatMessage);
  const initialPinnedMessages = rawPinnedMessages.map(enrichChatMessage);
  const chatParticipants = Array.from(participantMap.values());

  const broadcastIds = rawBroadcasts.map((b) => b.id);
  const deliveryMap = new Map<
    string,
    Record<"in_app" | "email" | "whatsapp", BroadcastDeliveryCounts>
  >();

  if (canManageTextbooks && broadcastIds.length > 0) {
    const { data: deliveriesData } = await supabase
      .from("broadcast_deliveries")
      .select("broadcast_id, channel, status")
      .in("broadcast_id", broadcastIds);

    (deliveriesData ?? []).forEach((row) => {
      const existing = deliveryMap.get(row.broadcast_id) ?? {
        in_app: { queued: 0, sent: 0, failed: 0 },
        email: { queued: 0, sent: 0, failed: 0 },
        whatsapp: { queued: 0, sent: 0, failed: 0 },
      };
      existing[row.channel][row.status] += 1;
      deliveryMap.set(row.broadcast_id, existing);
    });
  }

  const broadcasts: BroadcastHistoryItem[] = rawBroadcasts.map((b) => {
    const sender = participantMap.get(b.sender_id);
    return {
      ...b,
      sender_name: sender?.fullName ?? "Course Staff",
      sender_role: sender?.role ?? "lecturer",
      deliverySummary: deliveryMap.get(b.id) ?? {
        in_app: { queued: 0, sent: 0, failed: 0 },
        email: { queued: 0, sent: 0, failed: 0 },
        whatsapp: { queued: 0, sent: 0, failed: 0 },
      },
    };
  });

  const canSeeJoinCode = isLecturer || isCourseRep;
  const repBadgeLabel = isCourseRep ? formatRepRankLabel(user.repRank) : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={dashboardHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-brand-maroon"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
      </div>

      {/* Course Header */}
      <Card>
        <CardContent className="flex flex-col justify-between gap-5 p-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="maroon">{course.course_code}</Badge>
              {course.department && course.level ? (
                <Badge variant="default">
                  {course.department} &bull; {course.level}
                </Badge>
              ) : null}
              {repBadgeLabel ? (
                <Badge variant="maroon">{repBadgeLabel}</Badge>
              ) : null}
              <Badge variant="default">
                {course.credit_units}{" "}
                {course.credit_units === 1 ? "Credit Unit" : "Credit Units"}
              </Badge>
              <Badge variant="default">
                {course.semester} &bull; {course.session}
              </Badge>
            </div>

            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {course.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4 text-brand-maroon" />
                Lecturer:{" "}
                <strong className="font-medium text-foreground">
                  {lecturerProfile?.full_name ?? "Course Lecturer"}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-brand-maroon" />
                {roster.length}{" "}
                {roster.length === 1 ? "Student" : "Students"}
              </span>
            </div>
          </div>

          {canSeeJoinCode ? (
            <div className="flex flex-col items-start gap-1.5 rounded-xl border border-border bg-surface p-3.5 lg:items-end">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Course Join Code
              </span>
              <CopyJoinCodeButton joinCode={course.join_code} />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Horizontal Workspace Tabs */}
      <CourseWorkspaceTabs
        courseId={course.id}
        courseCode={course.course_code}
        courseTitle={course.title}
        creditUnits={course.credit_units}
        courseSemester={course.semester}
        currentUserId={user.id}
        studentMatricNumber={user.matricNumber}
        studentLevel={user.level}
        alreadyClaimedCourse={alreadyClaimedCourse}
        courseRepId={course.course_rep_id}
        isLecturer={isLecturerUser}
        isCourseRep={isCourseRep}
        canManageCourseRep={isLecturer}
        canPinMessages={isLecturer || isCourseRep}
        canManageTextbooks={canManageTextbooks}
        initialTab={resolvedSearchParams.tab}
        roster={roster}
        assignments={assignments}
        submissionCounts={submissionCounts}
        mySubmissions={mySubmissions}
        initialMessages={initialMessages}
        initialPinnedMessages={initialPinnedMessages}
        chatParticipants={chatParticipants}
        resultBatches={resultBatches}
        courseResults={courseResults}
        textbooks={textbooks}
        textbookPayments={textbookPayments}
        liveSessions={liveSessions}
        broadcasts={broadcasts}
      />
    </div>
  );
}

export default function CourseWorkspacePage({
  params,
  searchParams,
}: CoursePageProps) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading course workspace...
        </div>
      }
    >
      <CourseWorkspaceContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

