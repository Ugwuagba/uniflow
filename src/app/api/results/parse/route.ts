import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import * as XLSX from "xlsx";
import { resolveUserRole } from "@/lib/auth/roles";
import { calculateGradeFromScore } from "@/lib/results/grading";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

interface ParsedStudentRow {
  matric_number: string;
  student_name_raw: string;
  score: number;
  needs_review: boolean;
}

const BROADSHEET_RESPONSE_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      matric_number: {
        type: Type.STRING,
        description: "Student matriculation or registration number in uppercase.",
      },
      student_name_raw: {
        type: Type.STRING,
        description: "Student full name as shown on the broadsheet.",
      },
      score: {
        type: Type.NUMBER,
        description: "Final numeric score between 0 and 100.",
      },
      needs_review: {
        type: Type.BOOLEAN,
        description:
          "True if handwriting, matric number, or score looks blurry or uncertain.",
      },
    },
    required: ["matric_number", "student_name_raw", "score", "needs_review"],
  },
};

const PARSE_PROMPT = `Extract every student result row from this university course result broadsheet.
Rules:
1. Extract every student row accurately. Do not skip rows or invent students.
2. Normalize matric_number to uppercase with leading/trailing spaces removed.
3. If the sheet lists CA and Exam columns without a Total column, sum them to produce the final score (0-100). If a Total score column exists, use it.
4. Set needs_review to true if handwriting, matric number, or score is blurry, crossed out, or uncertain; otherwise false.
5. Return ONLY valid JSON matching the schema.`;

function isSpreadsheetFile(mimeType: string, filePath: string): boolean {
  const lowerMime = mimeType.toLowerCase();
  const lowerPath = filePath.toLowerCase();
  return (
    lowerMime.includes("csv") ||
    lowerMime.includes("spreadsheet") ||
    lowerMime.includes("excel") ||
    lowerPath.endsWith(".csv") ||
    lowerPath.endsWith(".xlsx") ||
    lowerPath.endsWith(".xls")
  );
}

function resolveVisionMimeType(mimeType: string, filePath: string): string {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.startsWith("image/") || lowerMime === "application/pdf") {
    return lowerMime;
  }
  const lowerPath = filePath.toLowerCase();
  if (lowerPath.endsWith(".pdf")) return "application/pdf";
  if (lowerPath.endsWith(".png")) return "image/png";
  if (lowerPath.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function tryParseStandardSpreadsheet(
  sheet: XLSX.WorkSheet
): ParsedStudentRow[] | null {
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  if (rows.length === 0) return null;

  const sampleKeys = Object.keys(rows[0] ?? {});
  const findKey = (candidates: string[]) =>
    sampleKeys.find((key) =>
      candidates.includes(key.trim().toLowerCase().replace(/[_-]+/g, " "))
    );

  const matricKey = findKey([
    "matric",
    "matric number",
    "matric no",
    "matriculation number",
    "reg no",
    "registration number",
  ]);
  const scoreKey = findKey([
    "score",
    "total",
    "total score",
    "marks",
    "final score",
  ]);
  const nameKey = findKey([
    "name",
    "full name",
    "student name",
    "student",
  ]);

  if (!matricKey || !scoreKey) {
    return null;
  }

  const parsed: ParsedStudentRow[] = [];
  for (const row of rows) {
    const matric = String(row[matricKey] ?? "")
      .trim()
      .toUpperCase();
    const rawScore = Number(row[scoreKey]);
    if (!matric || Number.isNaN(rawScore)) {
      continue;
    }

    parsed.push({
      matric_number: matric,
      student_name_raw: nameKey ? String(row[nameKey] ?? "").trim() : "",
      score: rawScore,
      needs_review: false,
    });
  }

  return parsed.length > 0 ? parsed : null;
}

async function parseWithGemini(
  parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  >
): Promise<ParsedStudentRow[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to .env.local to parse broadsheets with AI."
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: parts,
    config: {
      responseMimeType: "application/json",
      responseSchema: BROADSHEET_RESPONSE_SCHEMA,
      temperature: 0.1,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("AI returned an empty response while reading the broadsheet.");
  }

  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new Error("AI broadsheet response was not a valid list of rows.");
  }

  return parsed as ParsedStudentRow[];
}

export async function POST(request: Request) {
  let createdBatchId: string | null = null;
  let cleanupClient: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    const body = (await request.json().catch(() => null)) as {
      courseId?: string;
      filePath?: string;
      mimeType?: string;
    } | null;

    const courseId = body?.courseId?.trim();
    const filePath = body?.filePath?.trim();
    const mimeType = body?.mimeType?.trim() || "";

    if (!courseId || !filePath || filePath.includes("..")) {
      return NextResponse.json(
        { error: "Missing or invalid courseId or filePath." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    cleanupClient = supabase;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "You must be signed in." },
        { status: 401 }
      );
    }

    const role = await resolveUserRole(supabase, user);
    if (role !== "lecturer" && role !== "admin") {
      return NextResponse.json(
        { error: "Only lecturers can parse result broadsheets." },
        { status: 403 }
      );
    }

    const { data: course } = await supabase
      .from("courses")
      .select("id, lecturer_id")
      .eq("id", courseId)
      .maybeSingle();

    if (!course || (course.lecturer_id !== user.id && role !== "admin")) {
      return NextResponse.json(
        { error: "Course not found or access denied." },
        { status: 403 }
      );
    }

    if (!filePath.startsWith(`${user.id}/${courseId}/`)) {
      return NextResponse.json(
        { error: "Invalid broadsheet storage path." },
        { status: 403 }
      );
    }

    const { data: batch, error: batchError } = await supabase
      .from("result_batches")
      .insert({
        course_id: courseId,
        uploaded_by: user.id,
        source_file_url: filePath,
        status: "parsing",
      })
      .select()
      .single();

    if (batchError || !batch) {
      return NextResponse.json(
        { error: batchError?.message ?? "Failed to create result batch." },
        { status: 500 }
      );
    }

    createdBatchId = batch.id;

    const storageClient = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient()
      : supabase;

    const { data: fileBlob, error: downloadError } = await storageClient.storage
      .from("result-broadsheets")
      .download(filePath);

    if (downloadError || !fileBlob) {
      throw new Error(
        downloadError?.message ?? "Could not download uploaded broadsheet."
      );
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    let extractedRows: ParsedStudentRow[];

    if (isSpreadsheetFile(mimeType, filePath)) {
      const workbook = XLSX.read(Buffer.from(arrayBuffer), { type: "buffer" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error("The uploaded spreadsheet does not contain any sheets.");
      }
      const sheet = workbook.Sheets[firstSheetName];
      const directRows = tryParseStandardSpreadsheet(sheet);

      if (directRows) {
        extractedRows = directRows;
      } else {
        const csvText = XLSX.utils.sheet_to_csv(sheet);
        if (!csvText.trim()) {
          throw new Error("The uploaded spreadsheet appears to be empty.");
        }
        extractedRows = await parseWithGemini([
          { text: `${PARSE_PROMPT}\n\nSpreadsheet CSV data:\n${csvText}` },
        ]);
      }
    } else {
      const base64Data = Buffer.from(arrayBuffer).toString("base64");
      const visionMime = resolveVisionMimeType(mimeType, filePath);
      extractedRows = await parseWithGemini([
        { inlineData: { mimeType: visionMime, data: base64Data } },
        { text: PARSE_PROMPT },
      ]);
    }

    const reviewMatricNumbers: string[] = [];
    const rowsToInsert = extractedRows
      .map((row) => {
        const matric = String(row.matric_number ?? "")
          .trim()
          .toUpperCase();
        if (!matric) return null;

        if (row.needs_review) {
          reviewMatricNumbers.push(matric);
        }

        const calc = calculateGradeFromScore(Number(row.score));
        return {
          batch_id: batch.id,
          course_id: courseId,
          matric_number: matric,
          student_name_raw:
            String(row.student_name_raw ?? "").trim() || null,
          score: calc.score,
          grade: calc.grade,
          grade_point: calc.grade_point,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (rowsToInsert.length === 0) {
      throw new Error(
        "No valid student rows could be extracted from this broadsheet."
      );
    }

    const { error: insertError } = await supabase
      .from("course_results")
      .insert(rowsToInsert);

    if (insertError) {
      throw new Error(insertError.message);
    }

    const { error: updateBatchError } = await supabase
      .from("result_batches")
      .update({ status: "review" })
      .eq("id", batch.id);

    if (updateBatchError) {
      throw new Error(updateBatchError.message);
    }

    return NextResponse.json({
      batchId: batch.id,
      count: rowsToInsert.length,
      reviewMatricNumbers,
    });
  } catch (err) {
    if (createdBatchId && cleanupClient) {
      await cleanupClient
        .from("result_batches")
        .delete()
        .eq("id", createdBatchId);
    }

    const message =
      err instanceof Error
        ? err.message
        : "Failed to parse broadsheet. Please check the file and try again.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

