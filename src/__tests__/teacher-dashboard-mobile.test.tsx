import { render, screen, within } from "@testing-library/react";
import { TeacherDashboardContent } from "@/app/dashboard/dashboards/TeacherDashboard";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

jest.mock("@/components/brand/OwlMascot", () => () => <div data-testid="owl" />);
jest.mock("@/components/dashboard/SchoolCalendar", () => () => <div>School calendar</div>);
jest.mock("@/components/dashboard/SchoolHero", () => () => <div>School hero</div>);
jest.mock("@/components/dashboard/SchoolReadinessGuide", () => ({
  TeacherQuickGuide: () => <div>Teacher quick guide</div>,
}));
jest.mock("@/components/dashboard/UpcomingEvents", () => () => <div>Coming up</div>);
jest.mock("@/lib/offline", () => ({
  useOnlineStatus: () => true,
  offlineDB: { getAllFromCache: () => Promise.resolve([]), cacheFromServer: () => Promise.resolve() },
}));
jest.mock("@/components/dashboard/TaskManager", () => () => <div>Task manager</div>);
jest.mock("@/components/ErrorBoundary", () => ({ children }: { children: React.ReactNode }) => <>{children}</>);
jest.mock("@/components/MaterialIcon", () => ({ icon }: { icon: string }) => <span>{icon}</span>);
jest.mock("@/components/Toast", () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), warning: jest.fn() }),
}));
jest.mock("@/components/ui/CollapsibleSection", () => ({ children }: { children: React.ReactNode }) => (
  <div>{children}</div>
));
jest.mock("@/components/ui/Skeleton", () => ({
  TopLoadingBar: () => <div>Loading bar</div>,
  StuckLoadingOverlay: () => <div>Stuck loading</div>,
}));

jest.mock("@/lib/academic-context", () => ({
  useAcademic: () => ({ academicYear: "2026", currentTerm: "Term 1" }),
}));

jest.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    school: { id: "school-1", name: "King's Academy", feature_stage: "full" },
    user: { id: "user-1", full_name: "Jane Teacher", role: "teacher" },
    isDemo: false,
  }),
}));

jest.mock("@/lib/curriculum", () => ({
  getDefaultSubjects: jest.fn(),
}));

jest.mock("@/lib/hooks", () => ({
  useAllStudents: () => ({ students: [{ id: "s1", class_id: "c1" }], ready: true }),
  useClasses: () => ({
    // c2 has no pupils: there is no register to take for it.
    classes: [
      { id: "c1", name: "Primary 3" },
      { id: "c2", name: "Primary 4" },
    ],
    loading: false,
  }),
  useDashboardStats: () => ({ stats: { totalStudents: 1, activeStudents: 1, presentToday: 1 }, loading: false }),
  useSubjects: () => ({ subjects: [{ id: "sub1", name: "Mathematics" }], loading: false }),
}));

jest.mock("@/lib/hooks/utils", () => ({
  withTimeout: jest.fn(),
  timeoutFallback: jest.fn(),
  notifyDashboardStatsChanged: jest.fn(),
  getLocalDateString: jest.fn(),
}));

jest.mock("@/lib/roles", () => ({
  isClassScopedRole: () => true,
}));

jest.mock("@/lib/school-setup", () => ({
  buildDefaultClasses: jest.fn(),
  buildDefaultTimetableSlots: jest.fn(),
}));

jest.mock("@/lib/supabase", () => {
  const chainable: Record<string, unknown> = {};
  chainable.select = () => chainable;
  chainable.eq = () => chainable;
  chainable.order = () => chainable;
  chainable.then = (resolve: unknown, reject: unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve as never, reject as never);
  return { supabase: { from: () => chainable } };
});

jest.mock("@/lib/school-day", () => ({ isWeekend: () => false }));

jest.mock("@/lib/utils", () => ({
  greetingFor: () => "Good morning",
  todayLabelFor: () => "Monday, 10 October",
}));

describe("Teacher dashboard mobile UX", () => {
  it("leads with one attendance button, then lessons, tasks and classes", () => {
    render(<TeacherDashboardContent />);

    expect(screen.getAllByRole("link", { name: /take attendance/i })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: /today's schedule/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /waiting on you/i })).toBeInTheDocument();
    const classes = screen.getByRole("region", { name: /my classes/i });
    expect(within(classes).getByText("Primary 3")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /quick actions/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Teacher quick guide")).not.toBeInTheDocument();
  });

  it("counts registers only for classes that have pupils", async () => {
    const { withTimeout } = jest.requireMock("@/lib/hooks/utils");
    withTimeout.mockResolvedValue([{ class_id: "c1" }]);
    render(<TeacherDashboardContent />);

    expect(await screen.findByText(/all registers are done for today/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /take attendance/i })).not.toBeInTheDocument();
    withTimeout.mockReset();
  });
});
