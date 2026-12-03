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
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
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

interface NormalizedRowCandidate {
  matric_number: string;
  student_name_raw: string | null;
  score: number;
  grade: string;
  grade_point: number;
  needs_review: boolean;
  hasValidScore: boolean;
}

function shouldPreferIncomingRow(
  existing: {
    score: number | null;
    student_name_raw: string | null;
    needs_review?: boolean;
  },
  incoming: NormalizedRowCandidate
): boolean {
  const existingScoreMissing = existing.score === null || existing.score === undefined;
  if (existingScoreMissing && incoming.hasValidScore) {
    return true;
  }

  const existingWasFlagged = existing.needs_review === true;
  if (existingWasFlagged && !incoming.needs_review && incoming.hasValidScore) {
    return true;
  }

  if (
    (existing.score === 0 || existingScoreMissing) &&
    incoming.score > 0 &&
    !incoming.needs_review
  ) {
    return true;
  }

  return false;
}

export async function POST(request: Request) {
  let createdBatchId: string | null = null;
  let cleanupClient: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    const body = (await request.json().catch(() => null)) as {
      courseId?: string;
      filePath?: string;
      mimeType?: string;
      batchId?: string;
    } | null;

    const courseId = body?.courseId?.trim();
    const filePath = body?.filePath?.trim();
    const mimeType = body?.mimeType?.trim() || "";
    const existingBatchId = body?.batchId?.trim() || null;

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

    let targetBatchId: string;

    if (existingBatchId) {
      const { data: existingBatch, error: existingBatchError } = await supabase
        .from("result_batches")
        .select("id, status")
        .eq("id", existingBatchId)
        .eq("course_id", courseId)
        .maybeSingle();

      if (existingBatchError || !existingBatch) {
        return NextResponse.json(
          { error: "Target result batch was not found for this course." },
          { status: 404 }
        );
      }

      if (existingBatch.status === "published") {
        return NextResponse.json(
          { error: "Cannot append pages to an already published result batch." },
          { status: 400 }
        );
      }

      targetBatchId = existingBatch.id;
    } else {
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
      targetBatchId = batch.id;
    }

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

    // Deduplicate within the current page by normalized matric number, keeping the higher-confidence/non-empty row.
    const pageMap = new Map<string, NormalizedRowCandidate>();
    for (const row of extractedRows) {
      const matric = String(row.matric_number ?? "")
        .trim()
        .toUpperCase();
      if (!matric) continue;

      const rawNumeric = Number(row.score);
      const hasValidScore =
        row.score !== null &&
        row.score !== undefined &&
        String(row.score).trim() !== "" &&
        Number.isFinite(rawNumeric) &&
        rawNumeric >= 0 &&
        rawNumeric <= 100;

      const calc = calculateGradeFromScore(hasValidScore ? rawNumeric : 0);
      const candidate: NormalizedRowCandidate = {
        matric_number: matric,
        student_name_raw: String(row.student_name_raw ?? "").trim() || null,
        score: calc.score,
        grade: calc.grade,
        grade_point: calc.grade_point,
        needs_review: Boolean(row.needs_review) || !hasValidScore,
        hasValidScore,
      };

      const existing = pageMap.get(matric);
      if (!existing) {
        pageMap.set(matric, candidate);
      } else if (shouldPreferIncomingRow(existing, candidate)) {
        pageMap.set(matric, {
          ...candidate,
          student_name_raw:
            candidate.student_name_raw ?? existing.student_name_raw,
        });
      } else if (!existing.student_name_raw && candidate.student_name_raw) {
        pageMap.set(matric, {
          ...existing,
          student_name_raw: candidate.student_name_raw,
        });
      }
    }

    const candidates = Array.from(pageMap.values());

    if (candidates.length === 0) {
      if (createdBatchId) {
        throw new Error(
          "No valid student rows could be extracted from this broadsheet."
        );
      }

      return NextResponse.json({
        batchId: targetBatchId,
        count: 0,
        insertedCount: 0,
        updatedCount: 0,
        deduplicatedCount: 0,
        reviewMatricNumbers: [],
        resolvedMatricNumbers: [],
      });
    }

    const { data: existingBatchRows, error: existingRowsError } = await supabase
      .from("course_results")
      .select("id, matric_number, student_name_raw, score")
      .eq("batch_id", targetBatchId);

    if (existingRowsError) {
      throw new Error(existingRowsError.message);
    }

    const existingByMatric = new Map<
      string,
      { id: string; matric_number: string; student_name_raw: string | null; score: number | null }
    >();
    (existingBatchRows ?? []).forEach((row) => {
      existingByMatric.set(row.matric_number.trim().toUpperCase(), row);
    });

    const rowsToInsert: Array<{
      batch_id: string;
      course_id: string;
      matric_number: string;
      student_name_raw: string | null;
      score: number;
      grade: string;
      grade_point: number;
    }> = [];
    const rowsToUpdate: Array<{
      id: string;
      student_name_raw: string | null;
      score: number;
      grade: string;
      grade_point: number;
    }> = [];

    const reviewMatricNumbers: string[] = [];
    const resolvedMatricNumbers: string[] = [];
    let deduplicatedCount = 0;

    for (const candidate of candidates) {
      const existing = existingByMatric.get(candidate.matric_number);
      if (!existing) {
        rowsToInsert.push({
          batch_id: targetBatchId,
          course_id: courseId,
          matric_number: candidate.matric_number,
          student_name_raw: candidate.student_name_raw,
          score: candidate.score,
          grade: candidate.grade,
          grade_point: candidate.grade_point,
        });
        if (candidate.needs_review) {
          reviewMatricNumbers.push(candidate.matric_number);
        }
        continue;
      }

      deduplicatedCount += 1;
      if (shouldPreferIncomingRow(existing, candidate)) {
        rowsToUpdate.push({
          id: existing.id,
          student_name_raw:
            candidate.student_name_raw ?? existing.student_name_raw,
          score: candidate.score,
          grade: candidate.grade,
          grade_point: candidate.grade_point,
        });
        if (candidate.needs_review) {
          reviewMatricNumbers.push(candidate.matric_number);
        } else {
          resolvedMatricNumbers.push(candidate.matric_number);
        }
      } else if (candidate.needs_review && (existing.score === null || existing.score === 0)) {
        reviewMatricNumbers.push(candidate.matric_number);
      }
    }

    if (rowsToInsert.length > 0) {
      const { error: insertError } = await supabase
        .from("course_results")
        .insert(rowsToInsert);

      if (insertError) {
        throw new Error(insertError.message);
      }
    }

    for (const updateRow of rowsToUpdate) {
      const { error: updateRowError } = await supabase
        .from("course_results")
        .update({
          student_name_raw: updateRow.student_name_raw,
          score: updateRow.score,
          grade: updateRow.grade,
          grade_point: updateRow.grade_point,
        })
        .eq("id", updateRow.id)
        .eq("batch_id", targetBatchId);

      if (updateRowError) {
        throw new Error(updateRowError.message);
      }
    }

    const { error: updateBatchError } = await supabase
      .from("result_batches")
      .update({ status: "review" })
      .eq("id", targetBatchId);

    if (updateBatchError) {
      throw new Error(updateBatchError.message);
    }

    return NextResponse.json({
      batchId: targetBatchId,
      count: rowsToInsert.length + rowsToUpdate.length,
      insertedCount: rowsToInsert.length,
      updatedCount: rowsToUpdate.length,
      deduplicatedCount,
      reviewMatricNumbers,
      resolvedMatricNumbers,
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

