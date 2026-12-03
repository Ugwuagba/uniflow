import { NextResponse } from "next/server";
import {
  normalizeAcademicField,
  normalizeRepRank,
} from "@/lib/constants/academics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const department = searchParams.get("department")?.trim() ?? "";
    const level = searchParams.get("level")?.trim() ?? "";

    if (!department || !level) {
      return NextResponse.json(
        { error: "Both department and level query parameters are required." },
        { status: 400 }
      );
    }

    const client = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient()
      : await createClient();

    const { data, error } = await client
      .from("users")
      .select("department, level, rep_rank")
      .eq("role", "course_rep");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const targetDept = normalizeAcademicField(department);
    const targetLevel = normalizeAcademicField(level);

    let mainTaken = false;
    let assistantTaken = false;

    for (const row of data ?? []) {
      if (
        normalizeAcademicField(row.department) === targetDept &&
        normalizeAcademicField(row.level) === targetLevel
      ) {
        const rank = normalizeRepRank(row.rep_rank);
        if (rank === "main") mainTaken = true;
        if (rank === "assistant") assistantTaken = true;
      }
    }

    return NextResponse.json({
      department,
      level,
      slots: {
        main: { taken: mainTaken },
        assistant: { taken: assistantTaken },
      },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to check Course Rep slot availability.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
