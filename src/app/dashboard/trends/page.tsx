"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { formatCompactCurrency } from "@/lib/currency";
import { useAcademic } from "@/lib/academic-context";
import { useAllStudents } from "@/lib/hooks";
import { useToast } from "@/components/Toast";
import { supabase } from "@/lib/supabase";
import dynamic from "next/dynamic";
import { logger } from "@/lib/logger";

// recharts is ~390KB parsed. These are admin analytics routes, so keep it out
// of the route's initial chunk and load it on demand — it matters on the
// low-memory Android devices most of our users hold.
const LineChart = dynamic(() => import("recharts").then((m) => m.LineChart), { ssr: false });
const Line = dynamic(() => import("recharts").then((m) => m.Line), { ssr: false });
const XAxis = dynamic(() => import("recharts").then((m) => m.XAxis), { ssr: false });
const YAxis = dynamic(() => import("recharts").then((m) => m.YAxis), { ssr: false });
const CartesianGrid = dynamic(() => import("recharts").then((m) => m.CartesianGrid), { ssr: false });
const Tooltip = dynamic(() => import("recharts").then((m) => m.Tooltip), { ssr: false });
const BarChart = dynamic(() => import("recharts").then((m) => m.BarChart), { ssr: false });
const Bar = dynamic(() => import("recharts").then((m) => m.Bar), { ssr: false });

import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { Select } from "@/components/ui/index";

interface TrendData {
  term: string;
  students: number;
  attendance: number | null;
  collected: number;
}

export default function TrendAnalyticsPage() {
  const { school } = useAuth();
  const toast = useToast();
  const { academicYear } = useAcademic();
  // Counting rows caps the trend at `useStudents`' first page (and at
  // PostgREST's 1000-row ceiling); the roster hook pages the whole school.
  const { students } = useAllStudents(school?.id);
  const [historicalData, setHistoricalData] = useState<TrendData[]>([]);
  const [loading, setLoading] = useState(true);
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState(academicYear);
  const studentsCount = students.length;

  const fetchAcademicYears = useCallback(async () => {
    if (!school?.id) return;
    try {
      const { data } = await supabase
        .from("academic_years")
        .select("year")
        .eq("school_id", school?.id)
        .order("year", { ascending: false })
        .limit(5);

      if (data) {
        setAcademicYears(data.map((d) => d.year));
      }
    } catch (err) {
      logger.error("Error:", err);
      toast.error("Failed to load trend data");
    }
  }, [school?.id, toast]);

  const fetchHistoricalData = useCallback(async () => {
    if (!school?.id) return;

    setLoading(true);
    try {
      const terms = await supabase
        .from("academic_terms")
        .select("term_number, academic_year, start_date")
        .eq("school_id", school.id)
        .order("start_date", { ascending: true });

      if (terms.error) throw new Error(terms.error.message);

      // Every figure comes from records dated in the term or the holiday that
      // follows it. Terms not yet started are left out; no records, no figure.
      const today = new Date().toLocaleDateString("en-CA");
      const data: TrendData[] = [];

      const started = (terms.data || []).filter((t) => t.start_date && t.start_date <= today);
      const severalYears = new Set(started.map((t) => t.academic_year)).size > 1;

      for (const [index, term] of started.entries()) {
        const nextStart = started[index + 1]?.start_date || "9999-12-31";

        const registers = () =>
          supabase
            .from("attendance")
            .select("id, students!inner(school_id)", { count: "exact", head: true })
            .eq("students.school_id", school.id)
            .gte("date", term.start_date)
            .lt("date", nextStart);
        const [marked, attended, payments] = await Promise.all([
          registers(),
          registers().in("status", ["present", "late"]),
          supabase
            .from("fee_payments")
            .select("amount_paid, students!inner(school_id)")
            .eq("students.school_id", school.id)
            .is("deleted_at", null)
            .gte("payment_date", term.start_date)
            .lt("payment_date", nextStart),
        ]);
        const failed = marked.error || attended.error || payments.error;
        if (failed) throw new Error(failed.message);

        data.push({
          term: severalYears ? `T${term.term_number} ${term.academic_year}` : `Term ${term.term_number}`,
          students: studentsCount,
          attendance: marked.count ? Math.round(((attended.count || 0) / marked.count) * 100) : null,
          collected: (payments.data || []).reduce((sum, p) => sum + Number(p.amount_paid || 0), 0),
        });
      }

      setHistoricalData(data);
    } catch (err) {
      logger.error("Error:", err);
      setHistoricalData([]);
      toast.error("Failed to load trend data");
    } finally {
      setLoading(false);
    }
  }, [school?.id, studentsCount, toast]);

  useEffect(() => {
    if (school?.id) {
      fetchHistoricalData();
      fetchAcademicYears();
    }
  }, [school?.id, fetchHistoricalData, fetchAcademicYears]);

  const stats = useMemo(() => {
    if (historicalData.length === 0) return null;

    const totalStudents = historicalData.reduce((s, d) => s + d.students, 0) / historicalData.length;
    const recorded = historicalData.flatMap((d) => (d.attendance === null ? [] : [d.attendance]));
    const avgAttendance = recorded.length ? recorded.reduce((s, v) => s + v, 0) / recorded.length : null;
    const totalCollected = historicalData.reduce((s, d) => s + d.collected, 0);

    // A change is only shown when there are two real figures to compare.
    const change = (first: number, last: number) =>
      historicalData.length > 1 && first > 0 ? (((last - first) / first) * 100).toFixed(1) : null;
    const first = historicalData[0];
    const last = historicalData[historicalData.length - 1];
    const studentTrend = change(first.students, last.students);
    const collectionTrend = change(first.collected, last.collected);
    const attendanceTrend = recorded.length > 1 ? (recorded[recorded.length - 1] - recorded[0]).toFixed(1) : null;

    return {
      totalStudents,
      avgAttendance,
      totalCollected,
      studentTrend,
      attendanceTrend,
      collectionTrend,
    };
  }, [historicalData]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader title="Trend Analytics" subtitle="Multi-term performance trends" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-[var(--surface-container)] rounded-xl"></div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader title="Trend Analytics" subtitle="Multi-term performance trends">
          {academicYears.length > 1 && (
            <Select
              aria-label="Select academic year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              options={academicYears.map((y) => ({ value: y, label: y }))}
              className="w-40"
            />
          )}
        </PageHeader>

        {stats && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-4 text-center">
                <div className="text-2xl font-bold text-[var(--t1)]">{Math.round(stats.totalStudents)}</div>
                <div className="text-sm text-[var(--t3)] mt-1">Avg Students</div>
                {stats.studentTrend !== null && (
                  <div
                    className={`text-xs mt-1 ${Number(stats.studentTrend) >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"}`}
                  >
                    {Number(stats.studentTrend) >= 0 ? "↑" : "↓"} {stats.studentTrend}%
                  </div>
                )}
              </Card>
              <Card className="p-4 text-center">
                <div className="text-2xl font-bold text-[var(--t1)]">
                  {stats.avgAttendance === null ? "No data" : `${stats.avgAttendance.toFixed(1)}%`}
                </div>
                <div className="text-sm text-[var(--t3)] mt-1">Avg Attendance</div>
                {stats.attendanceTrend !== null && (
                  <div
                    className={`text-xs mt-1 ${Number(stats.attendanceTrend) >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"}`}
                  >
                    {Number(stats.attendanceTrend) >= 0 ? "↑" : "↓"} {stats.attendanceTrend}%
                  </div>
                )}
              </Card>
              <Card className="p-4 text-center">
                <div className="text-2xl font-bold text-[var(--t1)]">
                  {formatCompactCurrency(stats.totalCollected, true)}
                </div>
                <div className="text-sm text-[var(--t3)] mt-1">Collected, all terms</div>
                {stats.collectionTrend !== null && (
                  <div
                    className={`text-xs mt-1 ${Number(stats.collectionTrend) >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"}`}
                  >
                    {Number(stats.collectionTrend) >= 0 ? "↑" : "↓"} {stats.collectionTrend}%
                  </div>
                )}
              </Card>
              <Card className="p-4 text-center">
                <div className="text-2xl font-bold text-[var(--green)]">
                  {formatCompactCurrency(historicalData[historicalData.length - 1]?.collected || 0, true)}
                </div>
                <div className="text-sm text-[var(--t3)] mt-1">Latest Collected</div>
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardBody>
                  <h2 className="font-semibold text-[var(--t1)] mb-4">Enrollment Over Time</h2>
                  <div className="h-64 overflow-x-auto">
                    <LineChart width={700} height={240} data={historicalData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="term" stroke="var(--t3)" />
                      <YAxis stroke="var(--t3)" />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="students"
                        stroke="var(--secondary)"
                        strokeWidth={2}
                        name="Students"
                      />
                    </LineChart>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardBody>
                  <h2 className="font-semibold text-[var(--t1)] mb-4">Fee Collection Over Time</h2>
                  <div className="h-64 overflow-x-auto">
                    <BarChart width={700} height={240} data={historicalData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="term" stroke="var(--t3)" />
                      <YAxis stroke="var(--t3)" />
                      <Tooltip formatter={(value) => formatCompactCurrency(Number(value), true)} />
                      <Bar dataKey="collected" fill="var(--green)" name="Collected" />
                    </BarChart>
                  </div>
                </CardBody>
              </Card>
            </div>

            <Card>
              <CardBody>
                <h2 className="font-semibold text-[var(--t1)] mb-4">Attendance Over Time</h2>
                <div className="h-64 overflow-x-auto">
                  <LineChart width={700} height={240} data={historicalData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="term" stroke="var(--t3)" />
                    <YAxis domain={[0, 100]} stroke="var(--t3)" />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="attendance"
                      stroke="var(--amber)"
                      strokeWidth={2}
                      name="Attendance %"
                    />
                  </LineChart>
                </div>
              </CardBody>
            </Card>
          </>
        )}
      </div>
    </PageErrorBoundary>
  );
}
