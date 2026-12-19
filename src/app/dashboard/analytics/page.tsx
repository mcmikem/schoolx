"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import MaterialIcon from "@/components/MaterialIcon";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { Card, CardBody } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { TabPanel, Tabs } from "@/components/ui/Tabs";
import { useAuth } from "@/lib/auth-context";
import { DEMO_SUMMARY } from "@/lib/demo-summary";
import { useAnalytics } from "@/lib/hooks";

// recharts is ~390KB parsed. Keep it out of this route's initial chunk and
// load it on demand — it matters on low-memory Android devices.
const PieChart = dynamic(() => import("recharts").then((m) => m.PieChart), { ssr: false });
const Pie = dynamic(() => import("recharts").then((m) => m.Pie), { ssr: false });
const Cell = dynamic(() => import("recharts").then((m) => m.Cell), { ssr: false });
const ResponsiveContainer = dynamic(() => import("recharts").then((m) => m.ResponsiveContainer), { ssr: false });
const BarChart = dynamic(() => import("recharts").then((m) => m.BarChart), { ssr: false });
const Bar = dynamic(() => import("recharts").then((m) => m.Bar), { ssr: false });
const XAxis = dynamic(() => import("recharts").then((m) => m.XAxis), { ssr: false });
const YAxis = dynamic(() => import("recharts").then((m) => m.YAxis), { ssr: false });
const Tooltip = dynamic(() => import("recharts").then((m) => m.Tooltip), { ssr: false });
const CartesianGrid = dynamic(() => import("recharts").then((m) => m.CartesianGrid), { ssr: false });

export default function AnalyticsPage() {
  const { school, isDemo } = useAuth();
  const { data, loading: analyticsLoading } = useAnalytics(school?.id);
  const [activeTab, setActiveTab] = useState("overview");
  const [localLoading, setLocalLoading] = useState(true);

  // Fallback: ensure loading becomes false after timeout
  useEffect(() => {
    if (analyticsLoading) {
      const timeout = setTimeout(() => setLocalLoading(false), 8000);
      return () => clearTimeout(timeout);
    } else {
      setLocalLoading(false);
    }
  }, [analyticsLoading]);

  const loading = localLoading || analyticsLoading;

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "students", label: "Students" },
    { id: "finance", label: "Finance" },
  ];

  // Fallback data when loading or no data
  const displayData =
    loading || !data?.stats?.totalStudents
      ? {
          stats: {
            totalStudents: isDemo ? DEMO_SUMMARY.students : 0,
            avgAttendance: isDemo ? 92 : 0,
            avgGrade: isDemo ? 74 : 0,
            feeCollectionRate: isDemo ? DEMO_SUMMARY.collectionRate : 0,
            projectedRevenue: isDemo ? DEMO_SUMMARY.feesExpected : 0,
            healthScore: isDemo ? 82 : 0,
          },
          genderDistribution: isDemo
            ? [
                { name: "Boys", value: DEMO_SUMMARY.boys, color: "#3b82f6" },
                { name: "Girls", value: DEMO_SUMMARY.girls, color: "#ec4899" },
              ]
            : [],
          attendanceTrends: isDemo
            ? [
                { name: "Week 1", value: 94 },
                { name: "Week 2", value: 92 },
                { name: "Week 3", value: 89 },
                { name: "Week 4", value: 91 },
              ]
            : [],
          atRiskStudents: [],
          classPerformance: [],
          revenueProjections: [],
        }
      : data;

  if (loading && !isDemo) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <PageHeader title="Analytics" subtitle="Loading school insights..." />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] p-4 animate-pulse space-y-2"
            >
              <div className="h-3 w-16 bg-[var(--surface-container)] rounded" />
              <div className="h-7 w-24 bg-[var(--surface-container)] rounded" />
              <div className="h-3 w-20 bg-[var(--surface-container)] rounded" />
            </div>
          ))}
        </div>
        <TableSkeleton rows={4} />
      </div>
    );
  }

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <PageHeader
          title="Analytics"
          subtitle="Strategic insights for school management"
          actions={
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <div className="px-4 py-2 bg-green-500/10 border border-green-500/20 rounded-xl min-w-[120px]">
                <p className="text-xs text-green font-bold uppercase tracking-wider">Health Score</p>
                <p className="text-xl font-bold text-[var(--on-surface)]" aria-live="polite">
                  {displayData.stats.healthScore ?? "—"}
                  {displayData.stats.healthScore != null ? "%" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                aria-label="Refresh analytics"
                title="Refresh analytics"
                className="w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--t2)] hover:bg-[var(--surface-container-low)] active:scale-95 transition-all touch-manipulation"
              >
                <MaterialIcon icon="refresh" style={{ fontSize: 20 }} />
              </button>
              <a
                href="/dashboard/settings"
                aria-label="Analytics settings"
                title="Analytics settings"
                className="w-11 h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--t2)] hover:bg-[var(--surface-container-low)] active:scale-95 transition-all touch-manipulation"
              >
                <MaterialIcon icon="settings" style={{ fontSize: 20 }} />
              </a>
            </div>
          }
        />

        <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

        <TabPanel activeTab={activeTab} tabId="overview">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-6 mb-8">
            <Card className="!bg-surface-container-low/40">
              <CardBody className="space-y-2">
                <p className="text-xs text-[var(--on-surface-variant)] font-bold uppercase tracking-widest">
                  Total Students
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[var(--on-surface)]" aria-live="polite">
                  {Number(displayData.stats.totalStudents || 0).toLocaleString()}
                </p>
                {/* The previous label was a green "vs last term" arrow with no
                    comparison behind it — this number is a single point-in-time
                    roster count, so it says what it actually is. */}
                <div className="flex items-center gap-1 text-[var(--on-surface-variant)] text-xs font-bold">
                  <MaterialIcon icon="groups" className="text-sm" />
                  <span>Whole roster, all statuses</span>
                </div>
              </CardBody>
            </Card>
            <Card className="!bg-surface-container-low/40">
              <CardBody className="space-y-2">
                <p className="text-xs text-[var(--on-surface-variant)] font-bold uppercase tracking-widest">
                  Fee Collection
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[var(--on-surface)]">
                  {Math.round(Number(displayData.stats.feeCollectionRate || 0))}%
                </p>
                <div
                  className="h-1.5 w-full bg-[var(--surface-container-highest)] rounded-full overflow-hidden mt-2"
                  role="progressbar"
                  aria-valuenow={Math.round(Number(displayData.stats.feeCollectionRate || 0))}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Fee collection rate"
                >
                  <div
                    className="h-full bg-[var(--primary)]"
                    style={{
                      width: `${Math.min(100, Math.max(0, Number(displayData.stats.feeCollectionRate || 0)))}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-[var(--on-surface-variant)]">
                  Collected ÷ billed across every fee structure — not one term
                </p>
              </CardBody>
            </Card>
            <Card className="!bg-surface-container-low/40">
              <CardBody className="space-y-2">
                <p className="text-xs text-[var(--on-surface-variant)] font-bold uppercase tracking-widest">
                  Avg. Grade
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[var(--on-surface)]">
                  {Math.round(Number(displayData.stats.avgGrade || 0))}%
                </p>
                <p className="text-xs text-[var(--on-surface-variant)] italic">Every grade recorded, all terms</p>
              </CardBody>
            </Card>
            <Card className="!bg-surface-container-low/40">
              <CardBody className="space-y-2">
                <p className="text-xs text-[var(--on-surface-variant)] font-bold uppercase tracking-widest">
                  Avg. Attendance
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[var(--on-surface)]">
                  {Math.round(Number(displayData.stats.avgAttendance || 0))}%
                </p>
                <p className="text-xs text-[var(--on-surface-variant)] italic">Latest 2,000 register entries</p>
              </CardBody>
            </Card>
            <Card className="!bg-surface-container-low/40 col-span-2 md:col-span-1">
              <CardBody className="space-y-2">
                <p className="text-xs text-[var(--on-surface-variant)] font-bold uppercase tracking-widest">
                  Projected Revenue
                </p>
                <p
                  className="text-xl font-bold text-[var(--on-surface)] truncate"
                  title={`UGX ${Number(displayData.stats.projectedRevenue || 0).toLocaleString()}`}
                >
                  UGX {Number(displayData.stats.projectedRevenue || 0).toLocaleString()}
                </p>
                <p className="text-xs text-[var(--primary)] font-bold uppercase">All fee structures billed</p>
              </CardBody>
            </Card>
          </div>

          {/*
            Every headline above is an all-time figure computed over the whole
            school, but they sat under a page called "Strategic insights" with
            no period stated, so a bursar read them as this term. The scope is
            spelled out once, here, rather than guessed at per card.
          */}
          <details className="mb-8 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold text-[var(--t1)]">What these numbers count</summary>
            <ul className="mt-3 space-y-1.5 text-[var(--t3)] leading-relaxed">
              <li>
                <strong className="text-[var(--t2)]">Total Students</strong> — every row on the roster, including
                inactive and graduated pupils.
              </li>
              <li>
                <strong className="text-[var(--t2)]">Fee Collection</strong> — all payments ever recorded against all of
                this school&apos;s fee structures, divided by the sum of those structures. Switch to the Fees page for a
                term-by-term position.
              </li>
              <li>
                <strong className="text-[var(--t2)]">Avg. Grade</strong> — mean of every grade mark on file, with no
                date or term filter.
              </li>
              <li>
                <strong className="text-[var(--t2)]">Avg. Attendance</strong> — mean per-pupil attendance over the most
                recent 2,000 register entries, so on a large school it covers fewer days than a month.
              </li>
              <li>
                <strong className="text-[var(--t2)]">Projected Revenue</strong> — the total billed by the fee structure,
                whatever has been collected so far.
              </li>
            </ul>
          </details>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
            <Card className="!bg-surface-container-low/40">
              <CardBody>
                <h2 className="text-lg font-bold text-[var(--on-surface)] mb-1 flex items-center gap-2">
                  <div className="w-1.5 h-6 bg-[var(--primary)] rounded-full" />
                  Revenue vs. Outstanding
                </h2>
                <p className="mb-6 text-xs text-[var(--t4)]">Across all fee structures, all terms</p>
                {(() => {
                  const projections = Array.isArray(displayData.revenueProjections)
                    ? displayData.revenueProjections
                    : [];
                  const collected = Number(projections.find((p: any) => p?.name === "Collected")?.value || 0);
                  const outstanding = Number(projections.find((p: any) => p?.name === "Outstanding")?.value || 0);
                  const donutTotal = collected + outstanding;
                  const donutData =
                    donutTotal > 0
                      ? [
                          { name: "Collected", value: collected },
                          { name: "Outstanding", value: Math.max(0, outstanding) },
                        ]
                      : [];
                  const donutColors = ["var(--primary)", "var(--outline-variant)"];
                  if (donutData.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                        <MaterialIcon icon="pie_chart" className="text-4xl text-[var(--t4)]" />
                        <p className="text-sm font-semibold text-[var(--t2)]">No revenue data yet</p>
                        <p className="text-xs text-[var(--t4)] max-w-[240px] leading-relaxed">
                          Set up fee terms and record payments to see collected vs outstanding here.
                        </p>
                      </div>
                    );
                  }
                  return (
                    <>
                      <div
                        className="min-w-0"
                        role="img"
                        aria-label={`Collected UGX ${collected.toLocaleString()}, outstanding UGX ${outstanding.toLocaleString()}`}
                      >
                        <ResponsiveContainer width="100%" aspect={2.4} minWidth={280}>
                          <PieChart>
                            <Pie
                              data={donutData}
                              innerRadius={60}
                              outerRadius={80}
                              paddingAngle={donutData.length > 1 && outstanding > 0 ? 5 : 0}
                              dataKey="value"
                              nameKey="name"
                              stroke="none"
                            >
                              {donutData.map((entry, index) => (
                                <Cell
                                  key={entry.name}
                                  fill={donutColors[index % donutColors.length]}
                                  opacity={entry.name === "Outstanding" ? 0.35 : 1}
                                />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{
                                background: "var(--surface-container-highest)",
                                border: "none",
                                borderRadius: "12px",
                                fontSize: "12px",
                              }}
                              itemStyle={{ color: "var(--on-surface)" }}
                              formatter={(value) => [`UGX ${Number(value || 0).toLocaleString()}`, ""]}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="flex justify-center gap-6 sm:gap-8 mt-4 flex-wrap">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-[var(--primary)]" aria-hidden="true" />
                          <p className="text-xs text-[var(--on-surface-variant)] font-medium">
                            Collected · UGX {collected.toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div
                            className="w-3 h-3 rounded-full bg-[var(--outline-variant)] opacity-40"
                            aria-hidden="true"
                          />
                          <p className="text-xs text-[var(--on-surface-variant)] font-medium">
                            Outstanding · UGX {outstanding.toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </CardBody>
            </Card>

            <Card className="!bg-surface-container-low/40">
              <CardBody>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-lg font-bold text-[var(--on-surface)] flex items-center gap-2">
                    <div className="w-1.5 h-6 bg-[var(--red)] rounded-full" />
                    At-Risk Students
                  </h2>
                  <span className="px-2 py-1 bg-red-500/10 text-red text-xs font-bold rounded uppercase tracking-wider">
                    High Priority
                  </span>
                </div>
                <div className="space-y-4 max-h-64 overflow-y-auto pr-2 no-scrollbar">
                  {displayData.atRiskStudents?.map((s: any) => (
                    <div
                      key={s.student_id}
                      className="flex items-center justify-between p-3 rounded-xl bg-[var(--surface-container)] border border-[var(--outline-variant)]/10 hover:bg-[var(--surface-bright)] transition-all"
                    >
                      <div>
                        <p className="text-sm font-bold text-[var(--on-surface)]">{s.full_name}</p>
                        <p className="text-xs text-[var(--on-surface-variant)] uppercase tracking-wide">
                          {s.class_name} · {s.risk_reason.replace("_", " ")}
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-xs font-bold ${s.attendance_rate < 75 ? "text-red" : "text-[var(--on-surface-variant)]"}`}
                        >
                          Att: {Math.round(s.attendance_rate)}%
                        </p>
                        <p
                          className={`text-xs font-medium ${s.avg_score < 50 ? "text-red" : "text-[var(--on-surface-variant)]"}`}
                        >
                          Avg: {Math.round(s.avg_score)}%
                        </p>
                      </div>
                    </div>
                  ))}
                  {displayData.atRiskStudents?.length === 0 && (
                    <EmptyState icon="check_circle" title="All students are meeting thresholds" />
                  )}
                </div>
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <Card className="lg:col-span-2 !bg-surface-container-low/40">
              <CardBody>
                <h2 className="text-lg font-bold text-[var(--on-surface)] mb-6 flex items-center gap-2">
                  <div className="w-1.5 h-6 bg-[var(--primary)] rounded-full" />
                  Gender Distribution
                </h2>
                <div className="min-w-0">
                  <ResponsiveContainer width="100%" aspect={2.4} minWidth={280}>
                    <BarChart data={displayData.genderDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--outline-variant)" opacity={0.1} />
                      <XAxis
                        dataKey="name"
                        stroke="var(--on-surface-variant)"
                        fontSize={11}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis stroke="var(--on-surface-variant)" fontSize={11} axisLine={false} tickLine={false} />
                      <Tooltip
                        cursor={{
                          fill: "var(--surface-container-highest)",
                          opacity: 0.1,
                        }}
                        contentStyle={{
                          background: "var(--surface-container-highest)",
                          border: "none",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="value" fill="var(--secondary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardBody>
            </Card>

            <Card className="!bg-surface-container-low/40">
              <CardBody>
                <h2 className="text-lg font-bold text-[var(--on-surface)] mb-6 flex items-center gap-2">
                  <div className="w-1.5 h-6 bg-amber rounded-full" />
                  Attendance Trends
                </h2>
                {displayData.attendanceTrends?.length > 0 ? (
                  <div className="min-w-0">
                    <ResponsiveContainer width="100%" aspect={2.4} minWidth={280}>
                      <BarChart data={displayData.attendanceTrends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--outline-variant)" opacity={0.1} />
                        <XAxis
                          dataKey="name"
                          stroke="var(--on-surface-variant)"
                          fontSize={11}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          stroke="var(--on-surface-variant)"
                          fontSize={11}
                          axisLine={false}
                          tickLine={false}
                          unit="%"
                        />
                        <Tooltip
                          cursor={{ fill: "var(--surface-container-highest)", opacity: 0.1 }}
                          contentStyle={{
                            background: "var(--surface-container-highest)",
                            border: "none",
                            borderRadius: "12px",
                            fontSize: "12px",
                          }}
                          itemStyle={{ color: "var(--on-surface)" }}
                          formatter={(v) => [`${String(v)}%`, "Attendance"]}
                        />
                        <Bar dataKey="value" fill="var(--amber)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                    <MaterialIcon icon="trending_up" className="text-4xl text-[var(--t4)]" />
                    <p className="text-sm font-semibold text-[var(--t2)]">No attendance data yet</p>
                    <p className="text-xs text-[var(--t4)] max-w-[200px] leading-relaxed">
                      Record attendance to see weekly trends here.
                    </p>
                  </div>
                )}
              </CardBody>
            </Card>
          </div>

          {displayData.classPerformance?.length > 0 && (
            <Card className="!bg-surface-container-low/40 mt-8">
              <CardBody>
                <h2 className="text-lg font-bold text-[var(--on-surface)] mb-6 flex items-center gap-2">
                  <div className="w-1.5 h-6 bg-[var(--primary)] rounded-full" />
                  Class Performance (Avg Grade %)
                </h2>
                <div className="min-w-0">
                  <ResponsiveContainer width="100%" aspect={2.4} minWidth={280}>
                    <BarChart data={displayData.classPerformance}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--outline-variant)" opacity={0.1} />
                      <XAxis
                        dataKey="name"
                        stroke="var(--on-surface-variant)"
                        fontSize={11}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        stroke="var(--on-surface-variant)"
                        fontSize={11}
                        axisLine={false}
                        tickLine={false}
                        unit="%"
                      />
                      <Tooltip
                        cursor={{ fill: "var(--surface-container-highest)", opacity: 0.1 }}
                        contentStyle={{
                          background: "var(--surface-container-highest)",
                          border: "none",
                          borderRadius: "12px",
                          fontSize: "12px",
                        }}
                        itemStyle={{ color: "var(--on-surface)" }}
                        formatter={(v) => [`${String(v)}%`, "Avg Grade"]}
                      />
                      <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardBody>
            </Card>
          )}
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="students">
          <Card>
            <CardBody>
              <h2 className="text-lg font-bold text-[var(--on-surface)] mb-4">Student Analytics</h2>
              {displayData.stats.totalStudents === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                  <MaterialIcon icon="group" className="text-5xl text-[var(--t4)]" />
                  <p className="text-sm font-semibold text-[var(--t2)]">No student data yet</p>
                  <p className="text-xs text-[var(--t4)] max-w-[240px] leading-relaxed">
                    Add students and record attendance to see analytics here.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-[var(--surface-container-low)] text-center">
                      <p className="text-2xl font-bold text-[var(--on-surface)]">{displayData.stats.totalStudents}</p>
                      <p className="text-xs text-[var(--t4)] mt-1">Total Students</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--surface-container-low)] text-center">
                      <p className="text-2xl font-bold text-[var(--on-surface)]">{displayData.stats.avgAttendance}%</p>
                      <p className="text-xs text-[var(--t4)] mt-1">Avg Attendance</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--surface-container-low)] text-center">
                      <p className="text-2xl font-bold text-[var(--on-surface)]">{displayData.stats.avgGrade}%</p>
                      <p className="text-xs text-[var(--t4)] mt-1">Avg Grade</p>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--surface-container-low)] text-center">
                      <p className="text-2xl font-bold text-[var(--on-surface)]">{displayData.stats.healthScore}%</p>
                      <p className="text-xs text-[var(--t4)] mt-1">Health Score</p>
                    </div>
                  </div>
                  {displayData.genderDistribution?.length > 0 && (
                    <div className="min-w-0">
                      <ResponsiveContainer width="100%" aspect={2.4} minWidth={220}>
                        <BarChart data={displayData.genderDistribution}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                          <XAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--t3)" }} />
                          <YAxis tick={{ fontSize: 12, fill: "var(--t3)" }} />
                          <Tooltip />
                          <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="finance">
          <Card>
            <CardBody>
              <h2 className="text-lg font-bold text-[var(--on-surface)] mb-1">Financial Analytics</h2>
              <p className="mb-4 text-xs text-[var(--t4)]">
                Every figure here covers the school&apos;s whole billing history — switch to Fees for a single term.
              </p>
              {displayData.stats.projectedRevenue === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                  <MaterialIcon icon="payments" className="text-5xl text-[var(--t4)]" />
                  <p className="text-sm font-semibold text-[var(--t2)]">No fee data yet</p>
                  <p className="text-xs text-[var(--t4)] max-w-[240px] leading-relaxed">
                    Set up fee terms and record payments to see financial analytics here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[var(--surface-container-low)]">
                    <p className="text-xs text-[var(--t4)] mb-1">Collection Rate</p>
                    <p className="text-2xl font-bold text-[var(--on-surface)]">
                      {Math.round(displayData.stats.feeCollectionRate)}%
                    </p>
                    <div className="h-1.5 w-full bg-[var(--border)] rounded-full mt-2">
                      <div
                        className="h-full bg-[var(--primary)] rounded-full"
                        style={{ width: `${displayData.stats.feeCollectionRate}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-[var(--t4)] leading-snug">
                      All fee structures and all payments, not this term alone.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-[var(--surface-container-low)]">
                    <p className="text-xs text-[var(--t4)] mb-1">Projected Revenue</p>
                    <p className="text-lg font-bold text-[var(--on-surface)]">
                      UGX {displayData.stats.projectedRevenue.toLocaleString()}
                    </p>
                    <p className="mt-2 text-xs text-[var(--t4)] leading-snug">
                      Total billed by the fee structure, before any collection.
                    </p>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </TabPanel>
      </div>
    </PageErrorBoundary>
  );
}
