import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { resolveUserRole } from "@/lib/auth/roles";
import { isUserCourseRepForCourse } from "@/lib/constants/academics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      sessionId?: string;
      courseId?: string;
    } | null;

    const sessionId = body?.sessionId?.trim();
    const courseId = body?.courseId?.trim();

    if (!sessionId || !courseId) {
      return NextResponse.json(
        { error: "Missing sessionId or courseId." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "You must be signed in to join a live classroom." },
        { status: 401 }
      );
    }

    const role = await resolveUserRole(supabase, user);

    const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient()
      : supabase;

    const [{ data: course }, { data: enrollment }, { data: session }, { data: profile }] =
      await Promise.all([
        dbClient
          .from("courses")
          .select("id, lecturer_id, course_rep_id, department, level")
          .eq("id", courseId)
          .maybeSingle(),
        supabase
          .from("enrollments")
          .select("id")
          .eq("course_id", courseId)
          .eq("student_id", user.id)
          .maybeSingle(),
        dbClient
          .from("live_sessions")
          .select("*")
          .eq("id", sessionId)
          .eq("course_id", courseId)
          .maybeSingle(),
        dbClient
          .from("users")
          .select("full_name, department, level")
          .eq("id", user.id)
          .maybeSingle(),
      ]);

    if (!course) {
      return NextResponse.json(
        { error: "Course not found." },
        { status: 404 }
      );
    }

    const meta = user.user_metadata ?? {};
    const isLecturer = course.lecturer_id === user.id || role === "admin";
    const isCourseRep = isUserCourseRepForCourse(
      {
        id: user.id,
        role,
        department:
          profile?.department ??
          (typeof meta.department === "string" ? meta.department : null),
        level:
          profile?.level ??
          (typeof meta.level === "string" ? meta.level : null),
      },
      course
    );
    const isHost = isLecturer || isCourseRep;
    const isMember = isHost || Boolean(enrollment);

    if (!isMember) {
      return NextResponse.json(
        { error: "You must be enrolled in this course to join the live class." },
        { status: 403 }
      );
    }

    if (!session) {
      return NextResponse.json(
        { error: "Live session not found." },
        { status: 404 }
      );
    }

    if (session.status === "ended") {
      return NextResponse.json(
        { error: "This live class has already ended." },
        { status: 400 }
      );
    }

    if (session.status !== "live" && !isHost) {
      return NextResponse.json(
        { error: "This live class has not started yet." },
        { status: 400 }
      );
    }

    const livekitUrl = (
      process.env.NEXT_PUBLIC_LIVEKIT_URL ||
      process.env.LIVEKIT_URL ||
      ""
    ).trim();
    const apiKey = (process.env.LIVEKIT_API_KEY || "").trim();
    const apiSecret = (process.env.LIVEKIT_API_SECRET || "").trim();

    if (!livekitUrl || !apiKey || !apiSecret) {
      return NextResponse.json(
        {
          error:
            "LiveKit is not configured yet. Add LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and NEXT_PUBLIC_LIVEKIT_URL to your environment variables.",
        },
        { status: 503 }
      );
    }

    if (!livekitUrl.startsWith("wss://")) {
      return NextResponse.json(
        {
          error:
            "Invalid LiveKit server URL. NEXT_PUBLIC_LIVEKIT_URL must start with wss://.",
        },
        { status: 503 }
      );
    }

    const roomId = session.livekit_room_id?.trim();
    if (!roomId) {
      return NextResponse.json(
        { error: "Live session is missing a valid room identifier." },
        { status: 500 }
      );
    }

    const metadataName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name.trim()
        : null;
    const fullName =
      profile?.full_name?.trim() ||
      metadataName ||
      user.email?.trim() ||
      "UniFlow Member";

    const accessToken = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: `${fullName}${isLecturer ? " (Lecturer)" : isCourseRep ? " (Course Rep)" : ""
        }`,
      ttl: "4h",
    });

    accessToken.addGrant({
      roomJoin: true,
      room: roomId,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: isHost,
    });

    const jwt = await accessToken.toJwt();
    if (typeof jwt !== "string" || jwt.trim().length === 0) {
      return NextResponse.json(
        { error: "Failed to sign LiveKit access token." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      token: jwt.trim(),
      serverUrl: livekitUrl,
      roomName: roomId,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to generate LiveKit classroom token.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

