"use client";

import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useRef, useCallback, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import StudentIDCard from "@/components/students/StudentIDCard";
import MaterialIcon from "@/components/MaterialIcon";
import { Button } from "@/components/ui/index";
import { PageHeader } from "@/components/ui/PageHeader";
import { useSearchParams } from "next/navigation";
import { DEMO_STUDENTS } from "@/lib/demo-data";
import { logger } from "@/lib/logger";
import { matchesStudent, withStudentSearch } from "@/lib/students/name-search";

export default function IDCardGenerator() {
  const { school: authSchool, isDemo, refreshSchoolFromAPI } = useAuth();
  const searchParams = useSearchParams();
  const studentId = searchParams?.get("studentId") || null;

  const [loading, setLoading] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searched, setSearched] = useState(false);
  const [cardStyle, setCardStyle] = useState<"classic" | "modern" | "minimal">("classic");
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    refreshSchoolFromAPI?.().catch((err) => logger.warn("[id-cards] refreshSchoolFromAPI failed", err));
  }, [refreshSchoolFromAPI]);

  const loadSingleStudent = useCallback(
    async (id: string) => {
      setLoading(true);
      if (isDemo) {
        const demoS = DEMO_STUDENTS.find((s) => s.id === id) || DEMO_STUDENTS[0];
        setStudents([{ ...demoS, classes: { name: "P.5", stream: "North" } }]);
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from("students").select("*, classes(name, stream)").eq("id", id).single();

      if (data) setStudents([data]);
      setLoading(false);
    },
    [isDemo],
  );

  useEffect(() => {
    if (studentId) {
      loadSingleStudent(studentId);
    }
  }, [studentId, loadSingleStudent]);

  const handlePrint = () => {
    const printWindow = window.open("", "_blank", "width=800,height=600");
    if (!printWindow) {
      logger.warn("Popup blocked");
      return;
    }

    const content = printRef.current;
    if (!content) {
      logger.warn("No content to print");
      return;
    }

    const origin = window.location.origin;
    const bodyHtml = content.innerHTML.replace(/(src|href)=(["'])\//g, (match, attr, quote) => {
      return `${attr}=${quote}${origin}/`;
    });

    const styleTags = Array.from(document.querySelectorAll("link[rel=stylesheet], style"))
      .map((el) => el.outerHTML)
      .join("");

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>${styleTags}</head>
        <body>${bodyHtml}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  const [searchError, setSearchError] = useState(false);

  // Search as the person types. A reply for an older spelling is ignored.
  useEffect(() => {
    const term = search.trim();
    let stale = false;
    setSearched(false);
    setSearchError(false);
    if (term.length < 2) {
      setSearchResults([]);
      setLoading(false);
      return;
    }
    const timer = setTimeout(async () => {
      if (isDemo) {
        const found = DEMO_STUDENTS.filter((s) => matchesStudent(s, term));
        setSearchResults(found.map((s) => ({ ...s, classes: { name: "P.5", stream: "North" } })));
        setSearched(true);
        return;
      }
      if (!authSchool?.id) return;
      setLoading(true);
      const { data, error } = await withStudentSearch(
        supabase.from("students").select("*, classes(name, stream)").eq("school_id", authSchool.id),
        term,
      ).limit(20);
      if (stale) return;
      if (error) logger.error("ID card search failed", error);
      setSearchResults(data || []);
      setSearchError(Boolean(error));
      setSearched(true);
      setLoading(false);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [search, isDemo, authSchool?.id]);

  const addStudent = (student: any) => {
    if (students.find((s) => s.id === student.id)) return;
    setStudents((prev) => [...prev, student]);
    setSearch("");
  };

  const removeStudent = (id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <PageErrorBoundary>
      <div className="p-6 max-w-7xl mx-auto space-y-8">
        <PageHeader
          title="Identity Center"
          subtitle="Generate professional student ID cards"
          actions={
            <Button onClick={handlePrint} disabled={students.length === 0} icon={<MaterialIcon icon="print" />}>
              Print {students.length} Cards
            </Button>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Search Panel */}
          <div className="lg:col-span-1 space-y-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h3 className="font-bold text-[var(--t1)] mb-4 flex items-center gap-2">
                <MaterialIcon icon="person_search" className="text-primary-700" />
                Add Students
              </h3>
              <div className="relative mb-4">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or ID..."
                  className="w-full pl-10 pr-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-xl text-sm focus:ring-2 focus:ring-primary-100 transition-all outline-none"
                />
                <MaterialIcon icon="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--t3)]" />
              </div>

              {/* Search results */}
              {searchResults.length > 0 && (
                <div className="mb-4 space-y-1 max-h-[200px] overflow-y-auto rounded-xl border border-[var(--border)] bg-white p-1">
                  {searchResults.map((s) => {
                    const alreadyAdded = students.some((sel) => sel.id === s.id);
                    return (
                      <button
                        key={s.id}
                        onClick={() => addStudent(s)}
                        disabled={alreadyAdded}
                        className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-[var(--surface-container-low)] transition-colors text-left disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-[var(--t1)] truncate">
                            {s.first_name} {s.last_name}
                          </p>
                          <p className="text-xs text-[var(--t3)] uppercase tracking-wider">{s.student_number}</p>
                        </div>
                        <MaterialIcon
                          icon={alreadyAdded ? "check_circle" : "add_circle"}
                          className={alreadyAdded ? "text-green-500" : "text-primary-700"}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {searched && searchResults.length === 0 && !loading && (
                <p className="text-xs text-[var(--t3)] text-center py-2 mb-4">
                  {searchError ? "Search failed. Check the connection and try again." : "No students found."}
                </p>
              )}

              {/* Selected students */}
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-2 custom-scrollbar">
                {students.length > 0 ? (
                  students.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-primary-50 border border-primary-100 group"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-[var(--t1)] truncate">
                          {s.first_name} {s.last_name}
                        </p>
                        <p className="text-xs text-[var(--t3)] font-black uppercase tracking-wider">
                          {s.student_number}
                        </p>
                      </div>
                      <button
                        onClick={() => removeStudent(s.id)}
                        className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 transition-all"
                      >
                        <MaterialIcon icon="close" style={{ fontSize: 16 }} />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-xs text-[var(--t3)] py-10">Search and tap a student to add them.</p>
                )}
              </div>
            </div>
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 min-h-[600px] bg-[var(--surface-container)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold uppercase tracking-widest text-xs text-[var(--t3)]">Identity Preview</h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--t3)]">Style:</span>
                  {(["classic", "modern", "minimal"] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setCardStyle(s)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                        cardStyle === s
                          ? "bg-[var(--primary)] text-white"
                          : "bg-[var(--surface-container)] text-[var(--t2)] hover:bg-[var(--surface-container-high)]"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div
                ref={printRef}
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-2 gap-y-10 gap-x-6 justify-items-center print:block print:p-0"
              >
                {students.length > 0 ? (
                  students.map((s, i) => (
                    <div key={s.id} className="print:mb-[10mm] print:break-inside-avoid">
                      <StudentIDCard
                        student={s}
                        school={authSchool || { name: "SkoolMate Official School" }}
                        style={cardStyle}
                      />
                    </div>
                  ))
                ) : (
                  <div className="col-span-full py-20 text-center space-y-4">
                    <div className="w-20 h-20 bg-white rounded-[24px] shadow-sm flex items-center justify-center mx-auto text-[var(--t4)]">
                      <MaterialIcon icon="id_card" style={{ fontSize: 40 }} />
                    </div>
                    <p className="text-[var(--t3)] font-medium">No cards to preview.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageErrorBoundary>
  );
}
