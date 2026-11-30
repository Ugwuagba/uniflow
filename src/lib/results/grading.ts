export type LetterGrade = "A" | "B" | "C" | "D" | "E" | "F";

export interface GradeCalculation {
  score: number;
  grade: LetterGrade;
  grade_point: number;
}

const GRADE_TO_POINT: Record<LetterGrade, number> = {
  A: 5.0,
  B: 4.0,
  C: 3.0,
  D: 2.0,
  E: 1.0,
  F: 0.0,
};

/**
 * Converts a letter grade (A-F) to its 5.0-scale grade point, or null if invalid.
 */
export function gradeToGradePoint(rawGrade: string): number | null {
  const normalized = rawGrade.trim().toUpperCase() as LetterGrade;
  if (normalized in GRADE_TO_POINT) {
    return GRADE_TO_POINT[normalized];
  }
  return null;
}

/**
 * Maps a 5.0-scale numeric grade point back to its letter grade label.
 */
export function gradePointToLetter(gradePoint: number): LetterGrade {
  if (gradePoint >= 4.5) return "A";
  if (gradePoint >= 3.5) return "B";
  if (gradePoint >= 2.5) return "C";
  if (gradePoint >= 1.5) return "D";
  if (gradePoint >= 0.5) return "E";
  return "F";
}

/**
 * Computes letter grade and 5.0-scale grade point from a numeric score (0-100).
 */
export function calculateGradeFromScore(rawScore: number): GradeCalculation {
  const safe = Number.isFinite(rawScore) ? rawScore : 0;
  const clamped = Math.min(100, Math.max(0, safe));
  const score = Math.round(clamped);

  if (score >= 70) {
    return { score, grade: "A", grade_point: 5.0 };
  }
  if (score >= 60) {
    return { score, grade: "B", grade_point: 4.0 };
  }
  if (score >= 50) {
    return { score, grade: "C", grade_point: 3.0 };
  }
  if (score >= 45) {
    return { score, grade: "D", grade_point: 2.0 };
  }
  if (score >= 40) {
    return { score, grade: "E", grade_point: 1.0 };
  }
  return { score, grade: "F", grade_point: 0.0 };
}

