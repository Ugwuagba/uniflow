"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ControlBar,
  GridLayout,
  LayoutContextProvider,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useCreateLayoutContext,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import "@livekit/components-styles";
import {
  RemoteTrackPublication,
  RoomEvent,
  Track,
} from "livekit-client";
import {
  AlertCircle,
  LogOut,
  Mic,
  PhoneOff,
  Radio,
  Users,
  Wifi,
} from "lucide-react";
import { updateLiveSessionStatus } from "@/app/actions/live";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";
import type { LiveSession } from "@/types/database";

export interface LiveClassroomRoomProps {
  courseId: string;
  courseCode: string;
  session: LiveSession;
  token: string;
  serverUrl: string;
  isLecturer: boolean;
  onLeave: () => void;
}

interface ClassroomInnerProps {
  courseId: string;
  courseCode: string;
  session: LiveSession;
  isLecturer: boolean;
  lowBandwidth: boolean;
  onToggleLowBandwidth: () => void;
  onLeave: () => void;
}

function ClassroomInner({
  courseId,
  courseCode,
  session,
  isLecturer,
  lowBandwidth,
  onToggleLowBandwidth,
  onLeave,
}: ClassroomInnerProps) {
  const router = useRouter();
  const room = useRoomContext();
  const participants = useParticipants();
  const [ending, setEnding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const allTracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  );

  // Disable local camera and incoming remote camera video tracks when Audio-Only mode is active.
  useEffect(() => {
    if (!room) return;

    async function applyBandwidthPreference() {
      if (lowBandwidth) {
        try {
          await room.localParticipant?.setCameraEnabled(false);
        } catch {
          // Ignore if no camera permission
        }
      }

      room.remoteParticipants?.forEach((participant) => {
        participant.trackPublications?.forEach((pub) => {
          if (pub.source === Track.Source.Camera) {
            pub.setEnabled(!lowBandwidth);
          }
        });
      });
    }

    void applyBandwidthPreference();

    const handleTrackSubscribed = (
      _track: unknown,
      publication: RemoteTrackPublication
    ) => {
      if (lowBandwidth && publication.source === Track.Source.Camera) {
        publication.setEnabled(false);
      }
    };

    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    return () => {
      room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    };
  }, [room, lowBandwidth]);

  const visibleTracks = lowBandwidth
    ? allTracks.filter(
        (trackRef) => trackRef.source === Track.Source.ScreenShare
      )
    : allTracks;

  async function handleLeaveRoom() {
    try {
      await room?.disconnect();
    } catch {
      // Ignore disconnect errors if already closed
    }
    onLeave();
  }

  async function handleEndForEveryone() {
    setActionError(null);
    setEnding(true);
    try {
      const result = await updateLiveSessionStatus(
        session.id,
        courseId,
        "ended"
      );
      if (!result.ok) {
        setActionError(result.error ?? "Failed to end class.");
        return;
      }
      try {
        await room?.disconnect();
      } catch {
        // Ignore disconnect errors if already closed
      }
      onLeave();
      router.refresh();
    } finally {
      setEnding(false);
    }
  }

  return (
    <Card className="overflow-hidden border-border bg-background shadow-lg">
      {/* Top Classroom Bar */}
      <div className="flex flex-col justify-between gap-3 border-b border-border bg-background px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="maroon">{courseCode}</Badge>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-border bg-danger-bg px-2.5 py-0.5 text-[11px] font-bold text-danger">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-danger" />
              </span>
              LIVE
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
              <Users className="h-3.5 w-3.5" />
              {participants.length}{" "}
              {participants.length === 1 ? "participant" : "participants"}
            </span>
          </div>
          <h3 className="font-heading text-base font-bold text-foreground">
            {session.title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={lowBandwidth ? "primary" : "secondary"}
            size="sm"
            onClick={onToggleLowBandwidth}
          >
            <Radio className="h-3.5 w-3.5" />
            {lowBandwidth ? "Audio-Only Active" : "Low-Bandwidth Audio Mode"}
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleLeaveRoom}
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave Class
          </Button>

          {isLecturer ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={ending}
              onClick={handleEndForEveryone}
            >
              <PhoneOff className="h-3.5 w-3.5" />
              {ending ? "Ending..." : "End Class for Everyone"}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Low-Bandwidth Banner */}
      {lowBandwidth ? (
        <div className="flex items-center justify-between gap-2 border-b border-brand-border bg-brand-tint px-4 py-2 text-xs font-semibold text-brand-maroon">
          <span className="inline-flex items-center gap-2">
            <Wifi className="h-3.5 w-3.5" />
            Audio-Only Mode Active &mdash; saving mobile data
          </span>
          <span className="hidden text-[11px] font-medium sm:inline">
            Camera streams paused; lecture audio &amp; slides stay clear.
          </span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="m-4 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {/* Video / Audio Stage */}
      <div className="relative h-[28rem] w-full bg-[#111827] text-white">
        {lowBandwidth && visibleTracks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-5 p-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-brand-maroon/90 text-white shadow-lg">
              <Mic className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <p className="font-heading text-lg font-semibold">
                Connected in Audio-Only Mode
              </p>
              <p className="text-xs text-white/75">
                {participants.length}{" "}
                {participants.length === 1 ? "person" : "people"} in the
                classroom
              </p>
            </div>
            <div className="flex max-w-xl flex-wrap items-center justify-center gap-2">
              {participants.map((p) => (
                <span
                  key={p.identity}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                    p.isSpeaking
                      ? "border-success bg-success/20 text-white"
                      : "border-white/15 bg-white/10 text-white/85"
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      p.isSpeaking ? "bg-success" : "bg-white/40"
                    )}
                  />
                  {p.name || p.identity}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <GridLayout tracks={visibleTracks} style={{ height: "100%" }}>
            <ParticipantTile />
          </GridLayout>
        )}
      </div>

      <RoomAudioRenderer />

      {/* Media Controls */}
      <div className="border-t border-border bg-surface px-4 py-2">
        <ControlBar
          variation="minimal"
          controls={{
            microphone: true,
            camera: !lowBandwidth,
            screenShare: true,
            chat: false,
            leave: false,
            settings: true,
          }}
        />
      </div>
    </Card>
  );
}

/**
 * Embedded LiveKit classroom wrapper with Audio-Only Low-Bandwidth toggle.
 */
export function LiveClassroomRoom({
  courseId,
  courseCode,
  session,
  token,
  serverUrl,
  isLecturer,
  onLeave,
}: LiveClassroomRoomProps) {
  const layoutContext = useCreateLayoutContext();
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const hasValidConnection =
    typeof token === "string" &&
    token.trim().length > 0 &&
    typeof serverUrl === "string" &&
    serverUrl.trim().startsWith("wss://");

  if (!hasValidConnection) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-xl border border-danger-border bg-danger-bg p-4 text-xs text-danger"
      >
        <div className="flex items-start gap-2 font-medium">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Invalid LiveKit connection credentials. Please check the LiveKit
            server URL and token configuration.
          </span>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={onLeave}>
          Return to Live Sessions
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {roomError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{roomError}</span>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={onLeave}>
            Exit Room
          </Button>
        </div>
      ) : null}

      <LiveKitRoom
        token={token.trim()}
        serverUrl={serverUrl.trim()}
        connect={true}
        audio={true}
        video={!lowBandwidth}
        onDisconnected={onLeave}
        onError={(err) =>
          setRoomError(
            err?.message || "Unable to connect to the live classroom."
          )
        }
        data-lk-theme="default"
      >
        <LayoutContextProvider value={layoutContext}>
          <ClassroomInner
            courseId={courseId}
            courseCode={courseCode}
            session={session}
            isLecturer={isLecturer}
            lowBandwidth={lowBandwidth}
            onToggleLowBandwidth={() => setLowBandwidth((prev) => !prev)}
            onLeave={onLeave}
          />
        </LayoutContextProvider>
      </LiveKitRoom>
    </div>
  );
}

