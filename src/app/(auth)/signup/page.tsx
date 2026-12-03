"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Loader2,
  MailCheck,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonVariants } from "@/components/ui/Button";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { getDashboardPathForRole } from "@/lib/auth/roles";
import {
  DEPARTMENTS,
  LEVELS,
  REP_RANKS,
  formatRepRankLabel,
  type RepRank,
} from "@/lib/constants/academics";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type OnboardingRole = "student" | "lecturer" | "course_rep";

const ROLE_OPTIONS: {
  value: OnboardingRole;
  label: string;
  caption: string;
  icon: typeof GraduationCap;
}[] = [
  {
    value: "student",
    label: "Student",
    caption: "Submit & track CGPA",
    icon: GraduationCap,
  },
  {
    value: "lecturer",
    label: "Lecturer",
    caption: "Host & publish results",
    icon: Presentation,
  },
  {
    value: "course_rep",
    label: "Course Rep",
    caption: "Ledgers & broadcasts",
    icon: ClipboardCheck,
  },
];

interface RepSlotState {
  main: { taken: boolean };
  assistant: { taken: boolean };
}

function mapSignupError(message: string): string {
  const lower = message.toLowerCase();

  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered") ||
    lower.includes("users_email_key")
  ) {
    return "An account with this email address already exists. Try logging in instead.";
  }

  if (lower.includes("idx_users_dept_level_rep_rank")) {
    return "That Course Rep slot for your department and level is already taken. Select the other position or sign up as a Student.";
  }

  if (
    lower.includes("matric_number") ||
    lower.includes("users_matric_number_key") ||
    lower.includes("duplicate key") ||
    lower.includes("database error saving new user")
  ) {
    return "This email or matriculation number is already registered on UniFlow. Double-check your details or log in.";
  }

  if (lower.includes("password")) {
    return "Password must be at least 8 characters long.";
  }

  return message;
}

export default function SignupPage() {
  const router = useRouter();

  const [role, setRole] = useState<OnboardingRole>("student");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneWhatsapp, setPhoneWhatsapp] = useState("");
  const [departmentSelect, setDepartmentSelect] = useState<string>(DEPARTMENTS[0]);
  const [customDepartment, setCustomDepartment] = useState("");
  const [matricNumber, setMatricNumber] = useState("");
  const [level, setLevel] = useState<string>(LEVELS[0]);
  const [repRank, setRepRank] = useState<RepRank>("main");
  const [repSlots, setRepSlots] = useState<RepSlotState | null>(null);
  const [checkingSlots, setCheckingSlots] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<
    string | null
  >(null);

  const needsAcademicIdentity = role === "student" || role === "course_rep";
  const resolvedDepartment = (
    departmentSelect === "Other" ? customDepartment : departmentSelect
  ).trim();

  useEffect(() => {
    if (role !== "course_rep" || !resolvedDepartment || !level) {
      setRepSlots(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadRepSlots() {
      setCheckingSlots(true);
      try {
        const params = new URLSearchParams({
          department: resolvedDepartment,
          level,
        });
        const response = await fetch(
          `/api/auth/rep-slots?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!response.ok) return;
        const payload = (await response.json().catch(() => null)) as {
          slots?: RepSlotState;
        } | null;

        if (!cancelled && payload?.slots) {
          setRepSlots(payload.slots);
          if (
            payload.slots.main.taken &&
            !payload.slots.assistant.taken
          ) {
            setRepRank("assistant");
          } else if (
            !payload.slots.main.taken &&
            payload.slots.assistant.taken
          ) {
            setRepRank("main");
          }
        }
      } catch {
        // Ignore abort / transient lookup errors while typing
      } finally {
        if (!cancelled) {
          setCheckingSlots(false);
        }
      }
    }

    const timer = window.setTimeout(() => {
      void loadRepSlots();
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [role, resolvedDepartment, level]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedWhatsapp = phoneWhatsapp.trim();
    const trimmedDepartment = resolvedDepartment;
    const normalizedMatric = matricNumber.trim().toUpperCase();

    if (!trimmedName || !trimmedEmail || !trimmedWhatsapp || !trimmedDepartment) {
      setErrorMessage("Please fill in all required profile fields.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }

    if (needsAcademicIdentity && (!normalizedMatric || !level)) {
      setErrorMessage(
        "Matriculation number and level are required for students and course reps."
      );
      return;
    }

    setLoading(true);
    try {
      if (role === "course_rep") {
        const params = new URLSearchParams({
          department: trimmedDepartment,
          level,
        });
        const slotRes = await fetch(`/api/auth/rep-slots?${params.toString()}`);
        const slotPayload = (await slotRes.json().catch(() => null)) as {
          slots?: RepSlotState;
        } | null;

        if (slotRes.ok && slotPayload?.slots) {
          setRepSlots(slotPayload.slots);
          const selectedTaken = slotPayload.slots[repRank].taken;
          if (selectedTaken) {
            const otherRank: RepRank =
              repRank === "main" ? "assistant" : "main";
            const bothTaken =
              slotPayload.slots.main.taken &&
              slotPayload.slots.assistant.taken;

            setErrorMessage(
              bothTaken
                ? `Both Main Course Rep and Assistant Course Rep slots for ${trimmedDepartment} ${level} are already taken. Please sign up as a Student.`
                : `The ${formatRepRankLabel(
                    repRank
                  )} slot for ${trimmedDepartment} ${level} is already taken. Select ${formatRepRankLabel(
                    otherRank
                  )} or sign up as a Student.`
            );
            return;
          }
        }
      }

      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            full_name: trimmedName,
            role,
            rep_rank: role === "course_rep" ? repRank : null,
            phone_whatsapp: trimmedWhatsapp,
            department: trimmedDepartment,
            matric_number: needsAcademicIdentity ? normalizedMatric : null,
            level: needsAcademicIdentity ? level : null,
          },
        },
      });

      if (error) {
        setErrorMessage(mapSignupError(error.message));
        return;
      }

      // Supabase returns an empty identities array when signing up with an existing unconfirmed/confirmed email.
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setErrorMessage(
          "An account with this email address already exists. Please log in instead."
        );
        return;
      }

      if (data.session) {
        router.push(getDashboardPathForRole(role));
        router.refresh();
        return;
      }

      setPendingVerificationEmail(trimmedEmail);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to create your account right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  if (pendingVerificationEmail) {
    return (
      <>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
            <MailCheck className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">
            Check your email to verify your account
          </CardTitle>
          <CardDescription>
            We sent a confirmation link to{" "}
            <span className="font-semibold text-foreground">
              {pendingVerificationEmail}
            </span>
            . Click the link in your inbox to activate your UniFlow workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-success-border bg-success-bg/60 p-3 text-xs text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Once verified, you&apos;ll be signed straight into your{" "}
              <strong className="font-semibold">
                {ROLE_OPTIONS.find((r) => r.value === role)?.label}
              </strong>{" "}
              dashboard.
            </span>
          </div>
          <Link
            href="/login"
            className={buttonVariants({
              variant: "secondary",
              size: "md",
              className: "w-full",
            })}
          >
            Back to Log In
          </Link>
        </CardContent>
      </>
    );
  }

  return (
    <>
      <CardHeader className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="maroon">Role Onboarding</Badge>
          <span className="text-xs text-muted">Free campus account</span>
        </div>
        <CardTitle className="pt-1 text-xl">Create your UniFlow account</CardTitle>
        <CardDescription>
          Pick your campus role and set up your workspace in under a minute.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {/* Interactive Role Selector */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              I am joining as a
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = role === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setRole(option.value);
                      setErrorMessage(null);
                    }}
                    aria-pressed={active}
                    className={cn(
                      "flex flex-col items-center rounded-xl border px-2.5 py-3 text-center transition-all cursor-pointer",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon",
                      active
                        ? "border-brand-maroon bg-brand-tint text-brand-maroon shadow-xs"
                        : "border-border bg-background text-muted hover:bg-surface hover:text-foreground"
                    )}
                  >
                    <Icon className="mb-1.5 h-4 w-4" />
                    <span className="text-xs font-semibold">{option.label}</span>
                    <span className="mt-0.5 text-[10px] leading-tight opacity-80">
                      {option.caption}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <Input
            label="Full Name"
            name="fullName"
            placeholder="Adaeze Okafor"
            autoComplete="name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />

          <Input
            label="Email Address"
            name="email"
            type="email"
            placeholder="adaeze.okafor@university.edu"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <PasswordInput
            label="Password"
            name="password"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint="Minimum 8 characters."
          />

          <Input
            label="WhatsApp Number"
            name="phoneWhatsapp"
            type="tel"
            placeholder="+234 803 123 4567"
            autoComplete="tel"
            required
            value={phoneWhatsapp}
            onChange={(e) => setPhoneWhatsapp(e.target.value)}
            hint="Used for urgent class broadcasts"
          />

          <div className="w-full space-y-1.5">
            <label
              htmlFor="signup-department"
              className="block text-sm font-medium text-foreground"
            >
              Department
            </label>
            <select
              id="signup-department"
              name="department"
              required
              value={departmentSelect}
              onChange={(e) => setDepartmentSelect(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          {departmentSelect === "Other" ? (
            <Input
              label="Specify Department"
              name="customDepartment"
              placeholder="Enter your department name"
              required
              value={customDepartment}
              onChange={(e) => setCustomDepartment(e.target.value)}
            />
          ) : null}

          {needsAcademicIdentity ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Matric Number"
                name="matricNumber"
                placeholder="CEG/2022/0142"
                required
                value={matricNumber}
                onChange={(e) => setMatricNumber(e.target.value.toUpperCase())}
              />

              <div className="w-full space-y-1.5">
                <label
                  htmlFor="signup-level"
                  className="block text-sm font-medium text-foreground"
                >
                  Level
                </label>
                <select
                  id="signup-level"
                  name="level"
                  required
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                >
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {role === "course_rep" ? (
            <fieldset className="space-y-2 rounded-xl border border-border bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Course Rep Position
                </legend>
                {checkingSlots ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Checking slots...
                  </span>
                ) : resolvedDepartment ? (
                  <span className="text-[11px] text-muted">
                    {resolvedDepartment} &bull; {level}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {REP_RANKS.map((rank) => {
                  const taken = Boolean(repSlots?.[rank]?.taken);
                  const active = repRank === rank;
                  return (
                    <button
                      key={rank}
                      type="button"
                      disabled={taken}
                      onClick={() => {
                        setRepRank(rank);
                        setErrorMessage(null);
                      }}
                      aria-pressed={active}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        taken
                          ? "cursor-not-allowed border-border bg-surface/60 opacity-60"
                          : active
                          ? "cursor-pointer border-brand-maroon bg-brand-tint text-brand-maroon"
                          : "cursor-pointer border-border bg-background text-foreground hover:border-brand-border"
                      )}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        {formatRepRankLabel(rank)}
                      </span>
                      <Badge
                        variant={taken ? "danger" : "success"}
                        className="text-[10px]"
                      >
                        {taken ? "Taken" : "Available"}
                      </Badge>
                    </button>
                  );
                })}
              </div>

              {repSlots?.main.taken && repSlots?.assistant.taken ? (
                <p className="text-[11px] font-medium text-danger">
                  Both Course Rep slots for {resolvedDepartment} {level} are
                  taken. Please sign up as a Student instead.
                </p>
              ) : null}
            </fieldset>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={loading}
            className="w-full"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account...
              </>
            ) : (
              "Create Free Account"
            )}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-muted">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-brand-maroon hover:underline"
          >
            Log in
          </Link>
        </p>
      </CardContent>
    </>
  );
}
