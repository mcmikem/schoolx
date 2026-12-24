"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useClasses } from "@/lib/hooks";
import MaterialIcon from "@/components/MaterialIcon";
import { canAccess, type UserRole } from "@/lib/roles";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { EmptyState, ErrorState } from "@/components/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { logger } from "@/lib/logger";

export default function AttendanceHistoryPage() {
  const { school, user } = useAuth();
  // Same "export" permission as the daily register: taking records out of the
  // app is a head-office job, not a teacher's.
  const canExport = canAccess((user?.role as UserRole) || "teacher", "export");
  const { classes } = useClasses(school?.id);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(() => {
    return new Date().toISOString().split("T")[0];
  });
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState<any[]>([]);
  const [dayDate, setDayDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [dayRecords, setDayRecords] = useState<any[]>([]);
  const [dayLoading, setDayLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summary, setSummary] = useState({
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
    total: 0,
  });

  const fetchHistory = useCallback(async () => {
    if (!school?.id) return;
    try {
      setLoading(true);
      setLoadError(null);
      const params = new URLSearchParams({
        school_id: school.id,
        date_from: startDate,
        date_to: endDate,
      });
      if (selectedClass) params.set("class_id", selectedClass);

      const res = await fetch(`/api/attendance/report/?${params.toString()}`);
      const json = await res.json();

      if (!json.success) {
        throw new Error(
          json.error?.startsWith("class_id is required")
            ? "Choose one of your classes to see its attendance."
            : json.error || "Failed to fetch history",
        );
      }

      let recordsData: any[] = [];
      if (selectedClass || search.trim()) {
        const allStudents = json.data.students || [];
        const studentMap = new Map(allStudents.map((s: any) => [s.student_id, s]));
        recordsData = Object.entries(studentMap).map(([sid, s]: [string, any]) => ({
          date: "",
          students: {
            id: sid,
            first_name: s.first_name,
            last_name: s.last_name,
            student_number: s.student_number,
            classes: { name: "" },
          },
          status: "",
          present: s.present,
          absent: s.absent,
          late: s.late,
          excused: s.excused,
          total: s.total,
          rate: s.rate,
        }));
      } else {
        recordsData = json.data.students || [];
      }

      let filtered = recordsData;
      if (search.trim()) {
        const q = search.toLowerCase();
        filtered = filtered.filter(
          (r: any) =>
            r.first_name?.toLowerCase().includes(q) ||
            r.last_name?.toLowerCase().includes(q) ||
            r.student_number?.toLowerCase().includes(q) ||
            r.students?.first_name?.toLowerCase().includes(q) ||
            r.students?.last_name?.toLowerCase().includes(q) ||
            r.students?.student_number?.toLowerCase().includes(q),
        );
      }

      setRecords(filtered);
      setSummary({
        present: json.data.summary.present,
        absent: json.data.summary.absent,
        late: json.data.summary.late,
        excused: json.data.summary.excused,
        total: json.data.summary.total,
      });
    } catch (err) {
      // Swallowed this used to leave records as [], so a failed fetch rendered
      // "No attendance records found -- try adjusting your date range", sending
      // the headmaster to debug filters when the real cause was a dead
      // connection, with the stat cards above silently reading zero all term.
      logger.error("Error fetching attendance history:", err);
      setRecords([]);
      setSummary({ present: 0, absent: 0, late: 0, excused: 0, total: 0 });
      setLoadError("Could not load attendance history. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [school?.id, startDate, endDate, selectedClass, search]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const exportCsv = () => {
    if (records.length === 0) return;
    const headers = [
      "Student Number",
      "First Name",
      "Last Name",
      "Present",
      "Absent",
      "Late",
      "Excused",
      "Total",
      "Rate%",
    ];
    const rows = records.map((r: any) => [
      r.student_number || r.students?.student_number || "",
      r.first_name || r.students?.first_name || "",
      r.last_name || r.students?.last_name || "",
      r.present ?? 0,
      r.absent ?? 0,
      r.late ?? 0,
      r.excused ?? 0,
      r.total ?? 0,
      r.rate ?? 0,
    ]);
    const csvContent = [
      `Attendance History Summary - ${startDate} to ${endDate}`,
      "",
      headers.join(","),
      ...rows.map((row: string[]) => row.map((cell: string) => `"${cell}"`).join(",")),
    ].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-history-${startDate}-to-${endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const copyForSheets = async () => {
    if (records.length === 0) return;
    const headers = [
      "Student Number",
      "First Name",
      "Last Name",
      "Present",
      "Absent",
      "Late",
      "Excused",
      "Total",
      "Rate%",
    ];
    const rows = records.map((r: any) => [
      r.student_number || r.students?.student_number || "",
      r.first_name || r.students?.first_name || "",
      r.last_name || r.students?.last_name || "",
      r.present ?? 0,
      r.absent ?? 0,
      r.late ?? 0,
      r.excused ?? 0,
      r.total ?? 0,
      r.rate ?? 0,
    ]);
    // Tab-separated values paste cleanly into Google Sheets as columns.
    const tsv = [headers.join("\t"), ...rows.map((row: any[]) => row.join("\t"))].join("\n");
    try {
      await navigator.clipboard.writeText(tsv);
      alert("Copied! Open Google Sheets and paste (Ctrl/Cmd+V) to create your record.");
    } catch {
      // Fallback: trigger CSV download
      exportCsv();
    }
  };

  const fetchDayRegister = useCallback(async () => {
    if (!school?.id) return;
    try {
      setDayLoading(true);
      const params = new URLSearchParams({
        school_id: school.id,
        date_from: dayDate,
        date_to: dayDate,
      });
      if (selectedClass) params.set("class_id", selectedClass);
      const res = await fetch(`/api/attendance/report/?${params.toString()}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "Failed to load day register");
      setDayRecords(json.data?.students || []);
    } catch (err) {
      logger.error("Error fetching day register:", err);
      setDayRecords([]);
    } finally {
      setDayLoading(false);
    }
  }, [school?.id, dayDate, selectedClass]);

  const totalRate = summary.total > 0 ? ((summary.present / summary.total) * 100).toFixed(1) : "0.0";

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 space-y-6">
        <PageHeader
          title="Attendance History"
          subtitle="View and export attendance records"
          actions={
            canExport ? (
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={exportCsv}
                  disabled={records.length === 0}
                  icon={<MaterialIcon icon="download" />}
                >
                  Export CSV
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={copyForSheets}
                  disabled={records.length === 0}
                  icon={<MaterialIcon icon="content_copy" />}
                >
                  Copy for Google Sheets
                </Button>
              </div>
            ) : null
          }
        />

        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="start-date">
                Start Date
              </label>
              <input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] text-base"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="end-date">
                End Date
              </label>
              <input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] text-base"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="class">
                Class
              </label>
              <select
                id="class"
                value={selectedClass || ""}
                onChange={(e) => setSelectedClass(e.target.value || null)}
                className="w-full px-3 py-2 min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] text-base"
              >
                <option value="">All Classes</option>
                {classes.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="search-student">
                Search Student
              </label>
              <input
                id="search-student"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or student number..."
                className="w-full px-3 py-2 min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface)] text-base"
              />
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-[var(--primary)]">{summary.total}</div>
            <div className="text-xs text-[var(--t3)]">Total Records</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-green-600">{summary.present}</div>
            <div className="text-xs text-[var(--t3)]">Present</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-red-600">{summary.absent}</div>
            <div className="text-xs text-[var(--t3)]">Absent</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-yellow-600">{summary.late}</div>
            <div className="text-xs text-[var(--t3)]">Late</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-purple-600">{summary.excused}</div>
            <div className="text-xs text-[var(--t3)]">Excused</div>
          </Card>
        </div>

        <Card className="p-3">
          <div className="flex items-center gap-4 text-sm">
            <span className="font-medium text-[var(--t1)]">Attendance Rate:</span>
            <span className="text-lg font-bold text-green-600">{totalRate}%</span>
            <div className="flex-1 h-3 bg-[var(--surface-container)] rounded-full overflow-hidden">
              <div
                className="h-full bg-green-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, parseFloat(totalRate))}%` }}
              />
            </div>
          </div>
        </Card>

        {loading ? (
          <TableSkeleton rows={8} />
        ) : loadError ? (
          <ErrorState onRetry={fetchHistory} message={loadError} />
        ) : records.length === 0 ? (
          <EmptyState
            icon="history"
            title="No attendance records found"
            description="Try adjusting your date range or class filter"
            owlyQuestion="How do I take attendance?"
          />
        ) : (
          <Card>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-[var(--surface-container)]">
                    <th className="p-3 text-left text-xs font-semibold text-[var(--t2)] uppercase">Student</th>
                    <th className="p-3 text-left text-xs font-semibold text-[var(--t2)] uppercase">Number</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Present</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Absent</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Late</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Excused</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Total</th>
                    <th className="p-3 text-center text-xs font-semibold text-[var(--t2)] uppercase">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r: any, i: number) => {
                    const firstName = r.first_name || r.students?.first_name || "";
                    const lastName = r.last_name || r.students?.last_name || "";
                    const studentNumber = r.student_number || r.students?.student_number || "";
                    const rate = r.rate ?? (r.total > 0 ? Math.round((r.present / r.total) * 1000) / 10 : 0);
                    return (
                      <tr
                        key={r.student_id || i}
                        className="border-t border-[var(--border)] hover:bg-[var(--surface-container)]"
                      >
                        <td className="p-3 text-sm font-medium text-[var(--t1)]">
                          {firstName} {lastName}
                        </td>
                        <td className="p-3 text-sm text-[var(--t2)]">{studentNumber}</td>
                        <td className="p-3 text-sm text-center text-green-600 font-medium">{r.present ?? 0}</td>
                        <td className="p-3 text-sm text-center text-red-600 font-medium">{r.absent ?? 0}</td>
                        <td className="p-3 text-sm text-center text-yellow-600 font-medium">{r.late ?? 0}</td>
                        <td className="p-3 text-sm text-center text-purple-600 font-medium">{r.excused ?? 0}</td>
                        <td className="p-3 text-sm text-center text-[var(--t1)]">{r.total ?? 0}</td>
                        <td className="p-3 text-sm text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                              rate >= 90
                                ? "bg-green-100 text-green-800"
                                : rate >= 75
                                  ? "bg-yellow-100 text-yellow-800"
                                  : "bg-red-100 text-red-800"
                            }`}
                          >
                            {rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="md:hidden space-y-3 p-3">
              {records.map((r: any, i: number) => {
                const firstName = r.first_name || r.students?.first_name || "";
                const lastName = r.last_name || r.students?.last_name || "";
                const studentNumber = r.student_number || r.students?.student_number || "";
                const rate = r.rate ?? (r.total > 0 ? Math.round((r.present / r.total) * 1000) / 10 : 0);
                return (
                  <Card key={r.student_id || i}>
                    <CardBody className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface-container)] text-[var(--t2)]">
                            <MaterialIcon icon="person" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[var(--t1)]">
                              {firstName} {lastName}
                            </p>
                            <p className="text-xs text-[var(--t2)]">{studentNumber}</p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex min-h-[44px] shrink-0 items-center px-2 rounded-full text-xs font-medium ${
                            rate >= 90
                              ? "bg-green-100 text-green-800"
                              : rate >= 75
                                ? "bg-yellow-100 text-yellow-800"
                                : "bg-red-100 text-red-800"
                          }`}
                        >
                          {rate}%
                        </span>
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
                        <div className="rounded-lg bg-[var(--surface-container)] px-2 py-2">
                          <dt className="text-xs uppercase tracking-wide text-[var(--t3)]">Present</dt>
                          <dd className="text-sm font-medium text-green-600">{r.present ?? 0}</dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-container)] px-2 py-2">
                          <dt className="text-xs uppercase tracking-wide text-[var(--t3)]">Absent</dt>
                          <dd className="text-sm font-medium text-red-600">{r.absent ?? 0}</dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-container)] px-2 py-2">
                          <dt className="text-xs uppercase tracking-wide text-[var(--t3)]">Late</dt>
                          <dd className="text-sm font-medium text-yellow-600">{r.late ?? 0}</dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-container)] px-2 py-2">
                          <dt className="text-xs uppercase tracking-wide text-[var(--t3)]">Excused</dt>
                          <dd className="text-sm font-medium text-purple-600">{r.excused ?? 0}</dd>
                        </div>
                        <div className="rounded-lg bg-[var(--surface-container)] px-2 py-2">
                          <dt className="text-xs uppercase tracking-wide text-[var(--t3)]">Total</dt>
                          <dd className="text-sm font-medium text-[var(--t1)]">{r.total ?? 0}</dd>
                        </div>
                      </dl>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
            <div className="p-3 text-center text-xs text-[var(--t3)] border-t border-[var(--border)]">
              {records.length} student(s)
            </div>
          </Card>
        )}
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="text-base font-semibold text-[var(--t1)]">Day register (single day)</h3>
          <div className="flex gap-2 items-center">
            <input
              aria-label="Register date"
              type="date"
              value={dayDate}
              onChange={(e) => setDayDate(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            />
            <Button size="sm" onClick={fetchDayRegister} disabled={dayLoading} icon={<MaterialIcon icon="event" />}>
              {dayLoading ? "Loading..." : "Load register"}
            </Button>
          </div>
        </div>
        {dayRecords.length > 0 && (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[var(--t3)]">
                    <th className="py-2">Student</th>
                    <th className="py-2">Number</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dayRecords.map((r: any) => {
                    const status =
                      r.present > 0
                        ? "Present"
                        : r.absent > 0
                          ? "Absent"
                          : r.late > 0
                            ? "Late"
                            : r.excused > 0
                              ? "Excused"
                              : "—";
                    return (
                      <tr key={r.student_id} className="border-t border-[var(--border)]">
                        <td className="py-2">
                          {r.first_name} {r.last_name}
                        </td>
                        <td className="py-2">{r.student_number}</td>
                        <td className="py-2">{status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <div className="md:hidden space-y-2">
              {dayRecords.map((r: any) => {
                const status =
                  r.present > 0
                    ? "Present"
                    : r.absent > 0
                      ? "Absent"
                      : r.late > 0
                        ? "Late"
                        : r.excused > 0
                          ? "Excused"
                          : "—";
                return (
                  <div
                    key={r.student_id}
                    className="flex items-center justify-between p-3 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                  >
                    <div>
                      <div className="font-medium">
                        {r.first_name} {r.last_name}
                      </div>
                      <div className="text-xs text-[var(--t3)]">{r.student_number}</div>
                    </div>
                    <span className="text-sm font-semibold">{status}</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>
    </PageErrorBoundary>
  );
}
