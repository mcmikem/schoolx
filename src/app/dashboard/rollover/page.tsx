"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import YearPromotion from "@/components/promotion/YearPromotion";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/index";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { useClasses, useStudentTotal } from "@/lib/hooks";
import { newSchoolYear } from "@/lib/rollover";

export default function RolloverPage() {
  const router = useRouter();
  const { school, isDemo } = useAuth();
  const { academicYear, currentTerm, setAcademicYear, setCurrentTerm } = useAcademic();
  const toast = useToast();
  const { classes: allSchoolClasses } = useClasses(school?.id);

  const activeStudents = useStudentTotal(school?.id);
  const newAcademicYear = newSchoolYear(new Date());
  const [promoting, setPromoting] = useState(false);
  const [rolloverType, setRolloverType] = useState<"term" | "year">("term");

  const handleTermRollover = async () => {
    if (!school?.id) return;

    try {
      setPromoting(true);

      if (isDemo) {
        await new Promise((r) => setTimeout(r, 1000));
        if (currentTerm < 3) {
          setCurrentTerm((currentTerm + 1) as 1 | 2 | 3);
          toast.success(`Term ${currentTerm + 1} started`);
        } else {
          setAcademicYear(newAcademicYear);
          setCurrentTerm(1);
          toast.success(`New academic year ${newAcademicYear} started`);
        }
        router.push("/dashboard");
        return;
      }

      if (currentTerm < 3) {
        await setCurrentTerm((currentTerm + 1) as 1 | 2 | 3);
        toast.success(`Term ${currentTerm + 1} started`);
      } else {
        await setAcademicYear(newAcademicYear);
        await setCurrentTerm(1);
        toast.success(`New academic year ${newAcademicYear} started`);
      }

      router.push("/dashboard");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to rollover");
    } finally {
      setPromoting(false);
    }
  };

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[var(--primary-900)]">Academic Rollover</h1>
          <p className="text-[var(--t3)] mt-1">End of term or year transition</p>
        </div>

        {/* Current Status */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 mb-6 max-w-2xl">
          <h2 className="font-semibold text-[var(--primary-900)] mb-4">Current Status</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-[var(--t3)]">Academic Year</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">{academicYear}</div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Current Term</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">Term {currentTerm}</div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Active Students</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">{activeStudents}</div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Classes</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">{allSchoolClasses.length}</div>
            </div>
          </div>
        </div>

        {/* Rollover Options */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 max-w-2xl">
          <h2 className="font-semibold text-[var(--primary-900)] mb-4">Rollover Options</h2>

          <div className="space-y-4">
            {/* Term Rollover */}
            <div
              onClick={() => setRolloverType("term")}
              className={`p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                rolloverType === "term" ? "border-blue-500 bg-blue-50" : "border-[var(--border)]"
              }`}
            >
              <div className="font-medium text-[var(--primary-900)]">
                {currentTerm < 3 ? `Move to Term ${currentTerm + 1}` : "Start New Academic Year"}
              </div>
              <div className="text-sm text-[var(--t3)] mt-1">
                {currentTerm < 3
                  ? `Continue to next term within ${academicYear}`
                  : `Start fresh for ${Number(academicYear) + 1}`}
              </div>
            </div>

            {/* Year Rollover */}
            <div
              onClick={() => setRolloverType("year")}
              className={`p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                rolloverType === "year" ? "border-blue-500 bg-blue-50" : "border-[var(--border)]"
              }`}
            >
              <div className="font-medium text-[var(--primary-900)]">Full Year Rollover</div>
              <div className="text-sm text-[var(--t3)] mt-1">
                Move pupils up a class and mark P.7 and S.6 as leaving
              </div>
            </div>

            {rolloverType === "year" ? (
              <div className="pt-4">
                <YearPromotion onDone={() => router.push("/dashboard")} />
              </div>
            ) : (
              <div className="pt-4">
                <Button onClick={handleTermRollover} disabled={promoting} loading={promoting} className="w-full">
                  Start Next Term
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Warning */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 mt-6 max-w-2xl bg-yellow-50">
          <h2 className="font-semibold text-yellow-800 mb-2">Important</h2>
          <ul className="text-sm text-yellow-700 space-y-1">
            <li>Make sure all grades are entered before rollover</li>
            <li>Print report cards before starting new term</li>
            <li>Do the year rollover once, after Term 3 marks are in</li>
          </ul>
        </div>
      </div>
    </PageErrorBoundary>
  );
}
