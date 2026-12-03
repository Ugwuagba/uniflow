"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { createCourse } from "@/app/actions/courses";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DEPARTMENTS, LEVELS } from "@/lib/constants/academics";

/**
 * Lecturer modal trigger and form for creating a new course.
 */
export function CreateCourseModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [courseCode, setCourseCode] = useState("");
  const [title, setTitle] = useState("");
  const [departmentSelect, setDepartmentSelect] = useState<string>(DEPARTMENTS[0]);
  const [customDepartment, setCustomDepartment] = useState("");
  const [level, setLevel] = useState<string>(LEVELS[0]);
  const [creditUnits, setCreditUnits] = useState("3");
  const [semester, setSemester] = useState<"First Semester" | "Second Semester">(
    "First Semester"
  );
  const [session, setSession] = useState("2025/2026");

  const resolvedDepartment = (
    departmentSelect === "Other" ? customDepartment : departmentSelect
  ).trim();

  function resetAndClose() {
    setOpen(false);
    setError(null);
    setLoading(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!resolvedDepartment) {
      setError("Please select or enter a department.");
      return;
    }

    setLoading(true);

    const formData = new FormData();
    formData.set("course_code", courseCode);
    formData.set("title", title);
    formData.set("department", resolvedDepartment);
    formData.set("level", level);
    formData.set("credit_units", creditUnits);
    formData.set("semester", semester);
    formData.set("session", session);

    try {
      const result = await createCourse(formData);
      if (!result.ok) {
        setError(result.error ?? "Unable to create course.");
        return;
      }

      setCourseCode("");
      setTitle("");
      setCreditUnits("3");
      resetAndClose();
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unexpected error while creating course."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="primary" size="md" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Create Course
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-course-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={resetAndClose}
            className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="create-course-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Create a New Course
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  A unique 6-character join code will be generated automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Course Code"
                  name="course_code"
                  placeholder="CEE 451"
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                />

                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="course-credit-units"
                    className="block text-sm font-medium text-foreground"
                  >
                    Credit Units
                  </label>
                  <select
                    id="course-credit-units"
                    name="credit_units"
                    value={creditUnits}
                    onChange={(e) => setCreditUnits(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    {[1, 2, 3, 4, 5, 6].map((unit) => (
                      <option key={unit} value={unit}>
                        {unit} {unit === 1 ? "Unit" : "Units"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Input
                label="Course Title"
                name="title"
                placeholder="Structural Analysis II"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="course-department"
                    className="block text-sm font-medium text-foreground"
                  >
                    Department
                  </label>
                  <select
                    id="course-department"
                    name="department"
                    value={departmentSelect}
                    onChange={(e) => setDepartmentSelect(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="course-level"
                    className="block text-sm font-medium text-foreground"
                  >
                    Level
                  </label>
                  <select
                    id="course-level"
                    name="level"
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {departmentSelect === "Other" ? (
                <Input
                  label="Custom Department"
                  name="custom_department"
                  placeholder="Enter department name"
                  required
                  value={customDepartment}
                  onChange={(e) => setCustomDepartment(e.target.value)}
                />
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="course-semester"
                    className="block text-sm font-medium text-foreground"
                  >
                    Semester
                  </label>
                  <select
                    id="course-semester"
                    name="semester"
                    value={semester}
                    onChange={(e) =>
                      setSemester(
                        e.target.value as "First Semester" | "Second Semester"
                      )
                    }
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    <option value="First Semester">First Semester</option>
                    <option value="Second Semester">Second Semester</option>
                  </select>
                </div>

                <Input
                  label="Academic Session"
                  name="session"
                  placeholder="2025/2026"
                  required
                  value={session}
                  onChange={(e) => setSession(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetAndClose}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Course"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}

