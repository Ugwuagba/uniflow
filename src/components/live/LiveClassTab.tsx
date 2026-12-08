"use client";

import { Component, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  Loader2,
  Play,
  Radio,
  Trash2,
  Video,
} from "lucide-react";
import {
  deleteLiveSession,
  startLiveSessionNow,
  updateLiveSessionStatus,
} from "@/app/actions/live";
import { ScheduleSessionModal } from "@/components/live/ScheduleSessionModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import type { LiveSession } from "@/types/database";

const LiveClassroomRoom = dynamic(
  () =>
    import("@/components/live/LiveClassroomRoom").then(
      (mod) => mod.LiveClassroomRoom
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-background p-12 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin text-brand-maroon" />
        Connecting to live classroom...
      </div>
    ),
  }
);

interface LiveKitErrorBoundaryProps {
  onDismiss: () => void;
  children: ReactNode;
}

interface LiveKitErrorBoundaryState {
  errorMessage: string | null;
}

class LiveKitErrorBoundary extends Component<
  LiveKitErrorBoundaryProps,
  LiveKitErrorBoundaryState
> {
  state: LiveKitErrorBoundaryState = { errorMessage: null };

  static getDerivedStateFromError(error: Error): LiveKitErrorBoundaryState {
    return {
      errorMessage:
        error?.message || "An unexpected error occurred in the live classroom.",
    };
  }

  componentDidCatch(error: Error) {
    console.error("[LiveKitErrorBoundary]", error);
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-xs text-danger"
        >
          <div className="flex items-start gap-2 font-medium">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Live classroom could not start: {this.state.errorMessage}
            </span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              this.setState({ errorMessage: null });
              this.props.onDismiss();
            }}
          >
            Return to Live Sessions
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}

export interface LiveClassTabProps {
  courseId: string;
  courseCode: string;
  isLecturer: boolean;
  sessions: LiveSession[];
}

interface ActiveRoomConnection {
  session: LiveSession;
  token: string;
  serverUrl: string;
}

function formatSessionDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Course Workspace Live Class tab: active live classroom banner, lecturer scheduling/instant launch,
 * upcoming & past sessions list, and embedded LiveKit room.
 */
export function LiveClassTab({
  courseId,
  courseCode,
  isLecturer,
  sessions,
}: LiveClassTabProps) {
  const router = useRouter();
  const [activeConnection, setActiveConnection] =
    useState<ActiveRoomConnection | null>(null);
  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);
  const [startingNow, setStartingNow] = useState(false);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const liveSessions = useMemo(
    () => sessions.filter((s) => s.status === "live"),
    [sessions]
  );
  const scheduledSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === "scheduled")
        .sort(
          (a, b) =>
            new Date(a.scheduled_at).getTime() -
            new Date(b.scheduled_at).getTime()
        ),
    [sessions]
  );
  const endedSessions = useMemo(
    () => sessions.filter((s) => s.status === "ended"),
    [sessions]
  );

  async function requestAndJoinSession(session: LiveSession) {
    setError(null);
    setJoiningSessionId(session.id);

    try {
      const response = await fetch("/api/livekit/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.id,
          courseId,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        token?: unknown;
        serverUrl?: unknown;
        error?: string;
      } | null;

      const resolvedToken =
        typeof payload?.token === "string" ? payload.token.trim() : "";
      const resolvedUrl =
        typeof payload?.serverUrl === "string" ? payload.serverUrl.trim() : "";

      if (
        !response.ok ||
        resolvedToken.length === 0 ||
        !resolvedUrl.startsWith("wss://")
      ) {
        setError(
          payload?.error ??
            (resolvedUrl && !resolvedUrl.startsWith("wss://")
              ? "Invalid LiveKit server URL. Expected a wss:// endpoint."
              : "Could not connect to LiveKit classroom. Check your configuration.")
        );
        return;
      }

      setActiveConnection({
        session,
        token: resolvedToken,
        serverUrl: resolvedUrl,
      });
    } catch {
      setError("Network error while connecting to live classroom.");
    } finally {
      setJoiningSessionId(null);
    }
  }

  async function handleStartNow() {
    setError(null);
    setStartingNow(true);
    try {
      const result = await startLiveSessionNow(courseId);
      if (!result.ok || !result.data) {
        setError(result.error ?? "Unable to start live class.");
        return;
      }

      router.refresh();
      await requestAndJoinSession(result.data);
    } finally {
      setStartingNow(false);
    }
  }

  async function handleGoLive(session: LiveSession) {
    setError(null);
    setBusySessionId(session.id);
    try {
      const result = await updateLiveSessionStatus(
        session.id,
        courseId,
        "live"
      );
      if (!result.ok || !result.data) {
        setError(result.error ?? "Unable to start scheduled class.");
        return;
      }

      router.refresh();
      await requestAndJoinSession(result.data);
    } finally {
      setBusySessionId(null);
    }
  }

  async function handleDelete(sessionId: string) {
    setError(null);
    setBusySessionId(sessionId);
    try {
      const result = await deleteLiveSession(sessionId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to delete session.");
        return;
      }
      router.refresh();
    } finally {
      setBusySessionId(null);
    }
  }

  if (
    activeConnection &&
    typeof activeConnection.token === "string" &&
    activeConnection.token.length > 0 &&
    activeConnection.serverUrl.startsWith("wss://")
  ) {
    const handleLeave = () => {
      setActiveConnection(null);
      router.refresh();
    };

    return (
      <LiveKitErrorBoundary onDismiss={handleLeave}>
        <LiveClassroomRoom
          courseId={courseId}
          courseCode={courseCode}
          session={activeConnection.session}
          token={activeConnection.token}
          serverUrl={activeConnection.serverUrl}
          isLecturer={isLecturer}
          onLeave={handleLeave}
        />
      </LiveKitErrorBoundary>
    );
  }

  const primaryLiveSession = liveSessions[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header & Lecturer Controls */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Embedded Live Classrooms
          </h2>
          <p className="text-sm text-muted">
            Join audio/video lectures and screen shares directly in UniFlow,
            with low-bandwidth audio mode for weak networks.
          </p>
        </div>

        {isLecturer ? (
          <div className="flex flex-wrap items-center gap-2">
            <ScheduleSessionModal courseId={courseId} courseCode={courseCode} />
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={startingNow}
              onClick={handleStartNow}
            >
              {startingNow ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Starting...
                </>
              ) : (
                <>
                  <Radio className="h-4 w-4" />
                  Start Class Now
                </>
              )}
            </Button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Active Live Banner */}
      {primaryLiveSession ? (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-brand-border bg-brand-tint p-5 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-background px-2.5 py-0.5 text-[11px] font-bold text-brand-maroon">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-maroon opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-maroon" />
                </span>
                LIVE NOW
              </span>
              <span className="text-xs font-medium text-brand-maroon">
                {courseCode} Classroom Open
              </span>
            </div>
            <h3 className="font-heading text-lg font-bold text-foreground">
              {primaryLiveSession.title}
            </h3>
            <p className="text-xs text-muted">
              Started {formatSessionDate(primaryLiveSession.scheduled_at)}
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="lg"
            disabled={joiningSessionId === primaryLiveSession.id}
            onClick={() => requestAndJoinSession(primaryLiveSession)}
            className="shrink-0"
          >
            {joiningSessionId === primaryLiveSession.id ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Joining...
              </>
            ) : (
              <>
                <Video className="h-4 w-4" />
                Join Live Classroom
              </>
            )}
          </Button>
        </div>
      ) : null}

      {/* Scheduled Sessions */}
      <Card>
        <CardHeader>
          <CardTitle>Upcoming Scheduled Classes</CardTitle>
          <CardDescription>
            {scheduledSessions.length > 0
              ? `${scheduledSessions.length} upcoming ${
                  scheduledSessions.length === 1 ? "session" : "sessions"
                } scheduled.`
              : "No upcoming live classes scheduled."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {scheduledSessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-10 text-center">
              <CalendarClock className="mx-auto h-6 w-6 text-muted" />
              <p className="mt-2 text-sm font-medium text-foreground">
                No scheduled sessions yet
              </p>
              <p className="mt-1 text-xs text-muted">
                {isLecturer
                  ? 'Click "Start Class Now" to begin immediately or "Schedule Class" to notify students ahead of time.'
                  : "You will be notified as soon as your lecturer schedules or starts a live class."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {scheduledSessions.map((session) => {
                const isBusy = busySessionId === session.id;
                return (
                  <div
                    key={session.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="maroon">Scheduled</Badge>
                        <span className="text-xs font-medium text-muted">
                          {formatSessionDate(session.scheduled_at)}
                        </span>
                      </div>
                      <p className="font-heading text-sm font-semibold text-foreground">
                        {session.title}
                      </p>
                      {!isLecturer ? (
                        <p className="text-xs text-muted">
                          Classroom opens automatically when your lecturer goes
                          live.
                        </p>
                      ) : null}
                    </div>

                    {isLecturer ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleGoLive(session)}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          Go Live
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleDelete(session.id)}
                          aria-label="Delete scheduled session"
                          className="text-danger hover:bg-danger-bg hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Past Ended Sessions */}
      {endedSessions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Past Live Classes</CardTitle>
            <CardDescription>
              Completed live sessions for {courseCode}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {endedSessions.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      {session.title}
                    </span>
                    <Badge variant="default">Ended</Badge>
                  </div>
                  <p className="text-xs text-muted">
                    {formatSessionDate(session.scheduled_at)}
                  </p>
                </div>

                {isLecturer ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busySessionId === session.id}
                    onClick={() => handleDelete(session.id)}
                    aria-label="Delete past session"
                    className="text-danger hover:bg-danger-bg hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

