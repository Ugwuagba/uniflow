"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookMarked,
  ClipboardCheck,
  FileText,
  FileVideo,
  Megaphone,
  MessageSquare,
  Radio,
  Users,
} from "lucide-react";
import type { CourseMessageWithSender } from "@/app/actions/chat";
import { AssignmentsTab } from "@/components/assignments/AssignmentsTab";
import type { BroadcastHistoryItem } from "@/components/chat/BroadcastsPanel";
import {
  CourseChatTab,
  type ChatParticipantInfo,
} from "@/components/chat/CourseChatTab";
import { LiveClassTab } from "@/components/live/LiveClassTab";
import { ResultsTab } from "@/components/results/ResultsTab";
import { TextbooksTab } from "@/components/textbooks/TextbooksTab";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { formatRepRankLabel } from "@/lib/constants/academics";
import { cn } from "@/lib/utils";
import type {
  Assignment,
  CourseResult,
  LiveSession,
  RepRank,
  ResultBatch,
  Submission,
  Textbook,
  TextbookPayment,
} from "@/types/database";

export interface RosterStudent {
  id: string;
  fullName: string;
  matricNumber: string | null;
  level: string | null;
  enrolledAt: string;
  isCourseRep?: boolean;
  repRank?: RepRank | null;
}

export interface CourseWorkspaceTabsProps {
  courseId: string;
  courseCode: string;
  courseTitle?: string;
  creditUnits: number;
  courseSemester: string;
  currentUserId: string;
  studentMatricNumber: string | null;
  studentLevel: string | null;
  alreadyClaimedCourse: boolean;
  courseRepId: string | null;
  isLecturer?: boolean;
  isCourseRep?: boolean;
  canManageCourseRep: boolean;
  canPinMessages: boolean;
  canManageTextbooks: boolean;
  initialTab?: string;
  roster: RosterStudent[];
  assignments: Assignment[];
  submissionCounts: Record<string, number>;
  mySubmissions: Record<string, Submission>;
  initialMessages: CourseMessageWithSender[];
  initialPinnedMessages: CourseMessageWithSender[];
  chatParticipants: ChatParticipantInfo[];
  resultBatches: ResultBatch[];
  courseResults: CourseResult[];
  textbooks: Textbook[];
  textbookPayments: TextbookPayment[];
  liveSessions: LiveSession[];
  broadcasts: BroadcastHistoryItem[];
}

export type TabId =
  | "overview"
  | "assignments"
  | "live"
  | "results"
  | "textbooks"
  | "chat";

const VALID_TABS = new Set<TabId>([
  "overview",
  "assignments",
  "live",
  "results",
  "textbooks",
  "chat",
]);

const TABS: { id: TabId; label: string; icon: typeof Users }[] = [
  { id: "overview", label: "Overview & Roster", icon: Users },
  { id: "assignments", label: "Assignments", icon: FileVideo },
  { id: "live", label: "Live Class", icon: Radio },
  { id: "results", label: "Results", icon: FileText },
  { id: "textbooks", label: "Textbooks", icon: BookMarked },
  { id: "chat", label: "Course Chat & Broadcasts", icon: MessageSquare },
];

function resolveTabId(tabParam?: string | null): TabId {
  if (tabParam && VALID_TABS.has(tabParam as TabId)) {
    return tabParam as TabId;
  }
  return "overview";
}

/**
 * Interactive horizontal tab navigation for a unified course workspace.
 */
export function CourseWorkspaceTabs({
  courseId,
  courseCode,
  courseTitle,
  creditUnits,
  courseSemester,
  currentUserId,
  studentMatricNumber,
  studentLevel,
  alreadyClaimedCourse,
  courseRepId,
  isLecturer,
  isCourseRep = false,
  canManageCourseRep,
  canPinMessages,
  canManageTextbooks,
  initialTab,
  roster,
  assignments,
  submissionCounts,
  mySubmissions,
  initialMessages,
  initialPinnedMessages,
  chatParticipants,
  resultBatches,
  courseResults,
  textbooks,
  textbookPayments,
  liveSessions,
  broadcasts,
}: CourseWorkspaceTabsProps) {
  const resolvedIsLecturer = isLecturer ?? canManageCourseRep;
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab") ?? initialTab;
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    resolveTabId(urlTab)
  );

  useEffect(() => {
    setActiveTab(resolveTabId(urlTab));
  }, [urlTab]);

  function handleSelectTab(tabId: TabId) {
    setActiveTab(tabId);
    const params = new URLSearchParams(searchParams.toString());
    if (tabId === "overview") {
      params.delete("tab");
    } else {
      params.set("tab", tabId);
    }
    const query = params.toString();
    const nextUrl = query ? `/courses/${courseId}?${query}` : `/courses/${courseId}`;
    window.history.replaceState(null, "", nextUrl);
  }

  return (
    <div className="space-y-6">
      {/* Horizontal tab bar */}
      <div className="overflow-x-auto border-b border-border">
        <div
          role="tablist"
          aria-label="Course workspace sections"
          className="flex min-w-max items-center gap-1"
        >
          {TABS.map((tab) => {
            const isChatTab = tab.id === "chat";
            const Icon =
              isChatTab && resolvedIsLecturer ? Megaphone : tab.icon;
            const label =
              isChatTab && resolvedIsLecturer
                ? "Urgent Broadcasts"
                : tab.label;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                  active
                    ? "border-brand-maroon text-brand-maroon font-semibold"
                    : "border-transparent text-muted hover:border-border hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab panels */}
      {activeTab === "overview" ? (
        <Card>
          <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <CardTitle>Enrolled Students Roster</CardTitle>
              <CardDescription>
                {roster.length}{" "}
                {roster.length === 1 ? "student" : "students"} currently
                enrolled in this course.
              </CardDescription>
            </div>
            <Badge variant="default">
              {roster.length} {roster.length === 1 ? "Member" : "Members"}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-4">
            {roster.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-10 text-center">
                <Users className="mx-auto h-6 w-6 text-muted" />
                <p className="mt-2 text-sm font-medium text-foreground">
                  No students enrolled yet
                </p>
                <p className="mt-1 text-xs text-muted">
                  Share the 6-character join code so students can join this
                  course.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface text-xs font-semibold uppercase tracking-wider text-muted">
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Matric Number</th>
                      <th className="px-4 py-3">Level</th>
                      <th className="px-4 py-3 text-right">Course Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-background">
                    {roster.map((student) => {
                      const isRep =
                        Boolean(student.isCourseRep) ||
                        courseRepId === student.id;

                      return (
                        <tr
                          key={student.id}
                          className="transition-colors hover:bg-surface/60"
                        >
                          <td className="px-4 py-3 font-medium text-foreground">
                            {student.fullName}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-muted">
                            {student.matricNumber ?? "—"}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted">
                            {student.level ?? "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isRep ? (
                              <Badge variant="maroon" className="gap-1">
                                <ClipboardCheck className="h-3 w-3" />
                                {formatRepRankLabel(student.repRank)}
                              </Badge>
                            ) : (
                              <Badge variant="default">Student</Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : activeTab === "assignments" ? (
        <AssignmentsTab
          courseId={courseId}
          isLecturer={resolvedIsLecturer}
          isCourseRep={isCourseRep}
          totalEnrolled={roster.length}
          assignments={assignments}
          submissionCounts={submissionCounts}
          mySubmissions={mySubmissions}
        />
      ) : activeTab === "live" ? (
        <LiveClassTab
          courseId={courseId}
          courseCode={courseCode}
          isLecturer={resolvedIsLecturer || isCourseRep}
          sessions={liveSessions}
        />
      ) : activeTab === "results" ? (
        <ResultsTab
          courseId={courseId}
          courseCode={courseCode}
          courseTitle={courseTitle}
          creditUnits={creditUnits}
          courseSemester={courseSemester}
          isLecturer={resolvedIsLecturer}
          studentMatricNumber={studentMatricNumber}
          studentLevel={studentLevel}
          alreadyClaimedCourse={alreadyClaimedCourse}
          batches={resultBatches}
          results={courseResults}
        />
      ) : activeTab === "textbooks" ? (
        <TextbooksTab
          courseId={courseId}
          courseCode={courseCode}
          canManageTextbooks={canManageTextbooks}
          isLecturer={resolvedIsLecturer}
          textbooks={textbooks}
          payments={textbookPayments}
        />
      ) : (
        <CourseChatTab
          key={courseId}
          courseId={courseId}
          currentUserId={currentUserId}
          isLecturer={resolvedIsLecturer}
          canPin={canPinMessages}
          canDeleteAny={canManageCourseRep}
          initialMessages={initialMessages}
          initialPinnedMessages={initialPinnedMessages}
          participants={chatParticipants}
          broadcasts={broadcasts}
        />
      )}
    </div>
  );
}

