"use client";
import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import SmartAdvisor from "@/components/dashboard/SmartAdvisor";
import { EmptyState } from "@/components/EmptyState";
import MaterialIcon from "@/components/MaterialIcon";
import { OwlyTrigger } from "@/components/owly/OwlyTrigger";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import {
  groupTeachingAssignments,
  normalizeTeachingAssignments,
  type TeachingAssignment,
  TeachingAssignmentsEditor,
  validateTeachingAssignments,
} from "@/components/staff/TeachingAssignmentsEditor";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/index";
import { PageHeader } from "@/components/ui/PageHeader";
import SearchField from "@/components/ui/SearchField";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { TabPanel } from "@/components/ui/Tabs";
import { useAuth } from "@/lib/auth-context";
import { DEMO_CLASSES, DEMO_SCHOOL_ID, DEMO_STAFF } from "@/lib/demo-data";
import { useDashboardStats, useStaff, useStaffReviews } from "@/lib/hooks";
import { isMissingTableColumnError, withTimeout } from "@/lib/hooks/utils";
import { logger } from "@/lib/logger";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  passwordMeetsPolicy,
} from "@/lib/password-policy";
import { writePrintDocument } from "@/lib/print-window";
import {
  compressedPhotoExtension,
  compressStudentPhoto,
  IMAGE_CACHE_CONTROL,
  validateStudentPhoto,
  withCacheBust,
} from "@/lib/student-photos";
import { supabase } from "@/lib/supabase";
import { getErrorMessage } from "@/lib/validation";
import { School, StaffReview } from "@/types";

interface StaffMember {
  id: string;
  full_name: string;
  phone: string;
  email?: string;
  role: string;
  /** Every hat this person wears, primary first. One hat is the norm; a
   *  headmaster who also teaches wears two. */
  roles?: string[];
  /** The screen they want to land on, when they wear more than one hat. */
  preferred_dashboard?: string | null;
  subject?: string;
  avatar_url?: string | null;
  is_active: boolean;
  hire_date?: string;
  salary?: number;
}

/**
 * The hats a person can wear, in the order they are offered.
 *
 * A school in peri-urban or rural Uganda does not have one job per person:
 * the headmaster teaches, the director of studies teaches, the bursar is
 * also a parent. The page used to offer a single role, which meant the
 * headmaster who taught a class could not enter marks for it -- the app
 * believed he was only a headmaster.
 */
const STAFF_ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "teacher", label: "Teacher" },
  { value: "headmaster", label: "Headmaster" },
  { value: "dean_of_studies", label: "Director of Studies" },
  { value: "bursar", label: "Bursar" },
  { value: "secretary", label: "Secretary" },
  { value: "dorm_master", label: "Dorm Master/Mistress" },
  { value: "school_admin", label: "Administrator" },
];

/** The screens a person can choose to land on. Only the ones they hold. */
const DASHBOARD_FOR_ROLE: Record<string, string> = {
  teacher: "teacher",
  headmaster: "headmaster",
  dean_of_studies: "dean_of_studies",
  bursar: "bursar",
  secretary: "secretary",
  dorm_master: "dorm_master",
  school_admin: "headmaster",
};

const ROLE_LABEL: Record<string, string> = Object.fromEntries(
  STAFF_ROLE_OPTIONS.map((option) => [option.value, option.label]),
);

interface ClassOption {
  id: string;
  name: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

interface LeaveRequest {
  id: string;
  staff_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: string;
  substitute_suggestion: string | null;
  created_at: string;
  users?: { full_name: string };
}

const ROLE_DESCRIPTIONS: Record<string, { desc: string; icon: string }> = {
  teacher: {
    desc: "Teach classes, enter grades, take attendance",
    icon: "menu_book",
  },
  dean_of_studies: {
    desc: "Manage academics, exams, timetables, reports",
    icon: "school",
  },
  bursar: {
    desc: "Collect fees, manage payments, financial reports",
    icon: "payments",
  },
  secretary: {
    desc: "Manage office, visitors, messages, notices",
    icon: "admin_panel_settings",
  },
  dorm_master: {
    desc: "Manage dormitories, night checks, student welfare",
    icon: "bed",
  },
  school_admin: {
    desc: "Full access to all school management features",
    icon: "admin_panel_settings",
  },
  headmaster: {
    desc: "Complete school management with all privileges",
    icon: "verified",
  },
};

// Everything that is not a staff member lives in the same `users` table
// (`role` is a single column: there is no separate parents table), so every
// read of "staff" has to say so explicitly or parents land in the directory.
const NON_STAFF_ROLES = '("parent","student")';

// Probed lazily: users.subject does not exist on current deployments (the
// update fails 42703/PGRST204), but some older migrations added it, so the
// first edit per session still offers it. Remember the miss so repeat saves
// skip the field instead of paying a doomed cross-region round-trip each time.
let usersSubjectColumnMissing = false;

type StaffScope = "staff" | "parents";
type TabCountKey = "active" | "inactive" | "parents";
type TabCounts = Record<TabCountKey, number | null>;

/**
 * PostgREST parses `,`, `(` and `)` out of `?or=(...)` expressions, so a name
 * like "O'Brien, Jr" or a stray `%` would either break the filter or silently
 * widen it. Strip them before the term reaches the query string.
 */
function sanitizeStaffSearch(raw: string): string {
  return raw
    .replace(/[\\'"%(),]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

const LEAVE_TYPES = [
  { value: "sick", label: "Sick Leave" },
  { value: "personal", label: "Personal" },
  { value: "bereavement", label: "Bereavement" },
  { value: "maternity", label: "Maternity" },
  { value: "study", label: "Study Leave" },
  { value: "other", label: "Other" },
];

interface StaffTabItem {
  id: string;
  label: string;
  count?: number;
  icon?: string;
}

function StaffTabRail({
  tabs,
  activeTab,
  onChange,
  className = "",
}: {
  tabs: StaffTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Tab navigation"
      className={`flex overflow-x-auto no-scrollbar border-b border-[var(--border)] ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm transition-colors ${
              active
                ? "border-[var(--primary)] font-bold text-[var(--primary)]"
                : "border-transparent font-medium text-[var(--t2)] hover:text-[var(--t1)]"
            }`}
          >
            {tab.icon && <MaterialIcon icon={tab.icon} size={16} />}
            {tab.label}
            {tab.count !== undefined && (
              <span className={`text-xs tabular-nums ${active ? "text-[var(--primary)]" : "text-[var(--t3)]"}`}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function StaffHubPage() {
  const { school, user, isDemo } = useAuth();
  const toast = useToast();
  const { stats } = useDashboardStats(school?.id);
  const [activeMainTab, setActiveMainTab] = useState("directory");
  // Attendance is marked for enrolled students only, so the rate divides by the
  // active head count — `totalStudents` now counts the whole roster.
  const attendanceBase = stats?.activeStudents ? stats.activeStudents : stats?.totalStudents || 0;
  const attendanceRate =
    stats?.presentToday > 0 && attendanceBase > 0 ? Math.round((stats.presentToday / attendanceBase) * 100) : 0;

  const mainTabs = [
    { id: "directory", label: "Directory", icon: "groups" },
    { id: "reviews", label: "Reviews", icon: "rate_review" },
    { id: "leave", label: "Leave", icon: "event_busy" },
  ];

  return (
    <PageErrorBoundary>
      <div className="content">
        <PageHeader
          title="Staff Hub"
          subtitle={`${school?.name ?? "Personnel"} • Personnel Management & Academic Supervision`}
          actions={
            <>
              <button
                onClick={() => setActiveMainTab("directory")}
                aria-pressed={activeMainTab === "directory"}
                className={activeMainTab === "directory" ? "btn btn-primary" : "btn btn-ghost"}
              >
                <MaterialIcon icon="groups" style={{ fontSize: "16px" }} />
                <span>Staff Directory</span>
              </button>
              <button
                onClick={() => setActiveMainTab("leave")}
                aria-pressed={activeMainTab === "leave"}
                className={activeMainTab === "leave" ? "btn btn-primary" : "btn btn-ghost"}
              >
                <MaterialIcon icon="event_busy" style={{ fontSize: "16px" }} />
                <span>Leave Requests</span>
              </button>
            </>
          }
        />

        <SmartAdvisor stats={stats || {}} collectionRate={0} attendanceRate={attendanceRate} role="dean" />

        <StaffTabRail tabs={mainTabs} activeTab={activeMainTab} onChange={setActiveMainTab} className="mb-6" />

        <TabPanel activeTab={activeMainTab} tabId="directory">
          <DirectoryTab school={school} isDemo={isDemo} toast={toast} />
        </TabPanel>
        <TabPanel activeTab={activeMainTab} tabId="reviews">
          <ReviewsTab school={school} user={user} toast={toast} />
        </TabPanel>
        <TabPanel activeTab={activeMainTab} tabId="leave">
          <LeaveTab school={school} user={user} toast={toast} />
        </TabPanel>
      </div>
    </PageErrorBoundary>
  );
}

function DirectoryTab({
  school,
  isDemo,
  toast,
}: {
  school: School | null | undefined;
  isDemo: boolean;
  toast: ReturnType<typeof useToast>;
}) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  // Which row's ⋯ menu is open. One menu at a time: five buttons per row was
  // noisy and put Delete one tap away from everything else.
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [newAvatarFile, setNewAvatarFile] = useState<File | null>(null);
  const [idCardPreviewStaff, setIdCardPreviewStaff] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    role: "teacher",
    // Every hat this person wears, primary first. One entry is the norm.
    roles: ["teacher"] as string[],
    preferred_dashboard: "",
    subject: "",
    avatar_url: "",
    class_teacher_for: "",
  });
  const [editAssignments, setEditAssignments] = useState<TeachingAssignment[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  // prompt() throws in this runtime ("prompt() is not supported"), so the
  // password reset collects its input in a modal instead.
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [newStaff, setNewStaff] = useState({
    full_name: "",
    phone: "",
    email: "",
    role: "teacher",
    password: "",
    subject: "",
    avatar_url: "",
    class_teacher_for: "",
  });
  // Per-class teaching rows (class × subjects). Most teachers are not class
  // teachers and teach different subjects in different classes, so this —
  // not one class plus a flat subject list — is the source of truth.
  const [newAssignments, setNewAssignments] = useState<TeachingAssignment[]>([{ class_id: "", subject_ids: [] }]);
  const [activeTab, setActiveTab] = useState("all");
  const [staffSearch, setStaffSearch] = useState("");
  // Server-side search runs on the debounced copy: filtering happens in the
  // database now (it used to run inside the 20-row page, so a search never
  // found anyone past page 1), and one request per keystroke would be wasteful.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Read by the post-create refresh: a slow create can overlap an auth
  // re-initialisation (getUser() timing out leaves `school` briefly null), and
  // fetchStaff() returns early when school is missing.
  const schoolRef = useRef(school);
  schoolRef.current = school;
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;
  // Counts per tab, under the current search. `null` means "the count query
  // failed" — never render it as 0, which reads as "this school has no staff".
  const [tabCounts, setTabCounts] = useState<TabCounts>({ active: null, inactive: null, parents: null });
  // Pagination survives a failed count by asking for one row beyond the page.
  const [hasMore, setHasMore] = useState(false);
  const offset = (currentPage - 1) * itemsPerPage;
  // Switching tab resets the page, which can leave two fetches in flight for
  // the same list. The last one to *arrive* must not be the older one.
  const fetchSeqRef = useRef(0);

  const fetchStaff = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (isDemo) {
      const demoRows = DEMO_STAFF.map((s) => ({ ...s, is_active: s.status === "active" })) as unknown as StaffMember[];
      setStaff(demoRows);
      setTabCounts({
        active: demoRows.filter((s) => s.is_active && s.role !== "parent").length,
        inactive: demoRows.filter((s) => !s.is_active && s.role !== "parent").length,
        parents: demoRows.filter((s) => s.role === "parent").length,
      });
      setHasMore(false);
      setLoading(false);
      return;
    }
    if (!school?.id) return;

    const term = debouncedSearch;
    const orFilter = term
      ? `full_name.ilike.*${term}*,email.ilike.*${term}*,phone.ilike.*${term}*,role.ilike.*${term}*`
      : null;

    const countQuery = (scope: StaffScope, active?: boolean) => {
      let query = supabase.from("users").select("id", { count: "exact", head: true }).eq("school_id", school.id);
      query = scope === "parents" ? query.eq("role", "parent") : query.not("role", "in", NON_STAFF_ROLES);
      if (active === true) query = query.eq("is_active", true);
      if (active === false) query = query.neq("is_active", true);
      if (orFilter) query = query.or(orFilter);
      return withTimeout<{ count: number | null } | null>(query, 5000, null);
    };

    try {
      setLoading(true);
      let dataQuery = supabase.from("users").select("*").eq("school_id", school.id);
      dataQuery =
        activeTab === "parents" ? dataQuery.eq("role", "parent") : dataQuery.not("role", "in", NON_STAFF_ROLES);
      if (activeTab === "active") dataQuery = dataQuery.eq("is_active", true);
      if (activeTab === "inactive") dataQuery = dataQuery.neq("is_active", true);
      if (orFilter) dataQuery = dataQuery.or(orFilter);

      // One extra row beyond the page: it proves whether a next page exists even
      // when every count query fails, so pagination can never dead-end on page 1.
      // The hats each person wears. One extra query for the whole page, and
      // it is what makes "headmaster who also teaches" visible in the list
      // rather than a secret in the database.
      const rolesPromise = withTimeout<Array<{ user_id: string; role: string }> | null>(
        supabase
          .from("user_roles")
          .select("user_id, role")
          .then((result) => {
            if (result.error) throw result.error;
            return (result.data || []) as Array<{ user_id: string; role: string }>;
          }),
        8000,
        null,
      );

      const [activeCount, inactiveCount, parentCount, rows, roleRows] = await Promise.all([
        countQuery("staff", true),
        countQuery("staff", false),
        countQuery("parents"),
        withTimeout<StaffMember[] | null>(
          dataQuery
            .order("full_name")
            .range(offset, offset + itemsPerPage)
            .then((result) => {
              if (result.error) throw result.error;
              return (result.data || []) as unknown as StaffMember[];
            }),
          8000,
          null,
        ),
        rolesPromise,
      ]);

      const pageRows = rows || [];
      if (seq !== fetchSeqRef.current) return;
      setHasMore(pageRows.length > itemsPerPage);

      // Attach the hats to each person, so a headmaster who also teaches is
      // shown as both, here and in the editor.
      const hatsByUser = new Map<string, string[]>();
      for (const row of roleRows || []) {
        const list = hatsByUser.get(row.user_id) || [];
        list.push(row.role);
        hatsByUser.set(row.user_id, list);
      }
      const withHats = pageRows.slice(0, itemsPerPage).map((member) => ({
        ...member,
        roles: hatsByUser.get(member.id)?.length ? hatsByUser.get(member.id) : [member.role],
      }));
      setStaff(withHats);
      setTabCounts((prev) => ({
        active: typeof activeCount?.count === "number" ? activeCount.count : prev.active,
        inactive: typeof inactiveCount?.count === "number" ? inactiveCount.count : prev.inactive,
        parents: typeof parentCount?.count === "number" ? parentCount.count : prev.parents,
      }));
    } catch (err) {
      if (seq === fetchSeqRef.current) logger.error("Error:", err);
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [school?.id, isDemo, offset, itemsPerPage, activeTab, debouncedSearch]);

  /**
   * Refresh the list after a create.
   *
   * fetchStaff() returns immediately when `school` is not yet available, which
   * silently leaves a stale list on screen and makes a successful add look like
   * it failed. Retrying for a few seconds covers the window where the auth
   * session is being re-established.
   */
  const refreshStaff = useCallback(async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await fetchStaff();
      if (schoolRef.current?.id) {
        // One more pass after a short beat, so a refresh that raced the auth
        // re-initialisation is not the one that is left on screen.
        if (attempt > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 1500));
      } else {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
  }, [fetchStaff]);

  /**
   * Keep the tab badges honest after a local add/delete instead of leaving the
   * stale server count on screen until the next full fetch.
   */
  const bumpTabCounts = useCallback((member: StaffMember, delta: number) => {
    setTabCounts((prev) => {
      const key: TabCountKey = member.role === "parent" ? "parents" : member.is_active ? "active" : "inactive";
      const current = prev[key];
      if (current === null) return prev;
      return { ...prev, [key]: Math.max(0, current + delta) };
    });
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearch(sanitizeStaffSearch(staffSearch)), 300);
    return () => clearTimeout(handle);
  }, [staffSearch]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  // A search applied on top of page 3 of the previous result set would land on
  // an empty page of the new one.
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  useEffect(() => {
    async function fetchClassSubjectOptions() {
      if (isDemo) {
        setClasses(
          DEMO_CLASSES.map((cls) => ({
            id: cls.id,
            name: cls.name,
          })),
        );
        setSubjects([
          { id: "eng", name: "English" },
          { id: "math", name: "Mathematics" },
          { id: "sci", name: "Science" },
          { id: "sst", name: "Social Studies" },
          { id: "re", name: "Religious Education" },
          { id: "art", name: "Creative Arts" },
          { id: "pe", name: "Physical Education" },
        ]);
        return;
      }

      if (!school?.id) return;

      try {
        const [classesRes, subjectsRes] = await Promise.all([
          supabase.from("classes").select("id, name").eq("school_id", school.id).order("name"),
          supabase.from("subjects").select("id, name").eq("school_id", school.id).order("name"),
        ]);

        if (classesRes.data) {
          setClasses(classesRes.data);
        }
        if (subjectsRes.data) {
          setSubjects(subjectsRes.data);
        }
      } catch (err) {
        logger.error("Failed to load class/subject options:", err);
      }
    }

    fetchClassSubjectOptions();
  }, [school?.id, isDemo]);

  const uploadStaffAvatar = useCallback(
    async (file: File, staffId: string) => {
      if (isDemo) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Failed to read image"));
          reader.readAsDataURL(file);
        });
      }

      if (!school?.id) {
        throw new Error("School context missing. Reload and try again.");
      }

      validateStudentPhoto(file);
      const compressed = await compressStudentPhoto(file);
      const extension = compressedPhotoExtension(compressed.type);
      const filePath = `${school.id}/staff/${staffId}.${extension}`;

      let uploadResult = await supabase.storage.from("student-photos").upload(filePath, compressed, {
        upsert: true,
        contentType: compressed.type,
        cacheControl: IMAGE_CACHE_CONTROL,
      });

      if (uploadResult.error && uploadResult.error.message.includes("bucket")) {
        await supabase.storage.createBucket("student-photos", {
          public: true,
          fileSizeLimit: 5 * 1024 * 1024,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
        });

        uploadResult = await supabase.storage.from("student-photos").upload(filePath, compressed, {
          upsert: true,
          contentType: compressed.type,
          cacheControl: IMAGE_CACHE_CONTROL,
        });
      }

      if (uploadResult.error) {
        throw uploadResult.error;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("student-photos").getPublicUrl(filePath);

      return withCacheBust(publicUrl);
    },
    [school?.id, isDemo],
  );

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isDemo) {
      const newId = `demo-staff-${Date.now()}`;
      const newMember = {
        id: newId,
        school_id: DEMO_SCHOOL_ID,
        full_name: newStaff.full_name,
        phone: newStaff.phone.replace(/[^0-9]/g, ""),
        email: newStaff.email || `${newStaff.full_name.toLowerCase().replace(/\s/g, ".")}@stmarys.edu.ug`,
        role: newStaff.role,
        subject: newStaff.subject || "General",
        gender: "M",
        status: "active",
        hire_date: new Date().toISOString().split("T")[0],
        salary: 500000,
        is_active: true,
      };
      setStaff((prev) => [newMember as unknown as StaffMember, ...prev]);
      bumpTabCounts(newMember as unknown as StaffMember, 1);
      toast.success("Staff member added (Demo Mode)");
      setShowAddModal(false);
      setNewStaff({
        full_name: "",
        phone: "",
        email: "",
        role: "teacher",
        password: "",
        subject: "",
        avatar_url: "",
        class_teacher_for: "",
      });
      setNewAssignments([{ class_id: "", subject_ids: [] }]);
      return;
    }

    if (!school?.id) {
      // Returning silently here made the button look dead: on a slow connection
      // the auth session can still be re-establishing when the form is submitted.
      toast.error("Your session is still loading. Please try again in a moment.");
      return;
    }

    // Validate before API call
    if (!newStaff.full_name.trim() || newStaff.full_name.trim().length < 2) {
      toast.error("Full name must be at least 2 characters");
      return;
    }
    if (!newStaff.phone || newStaff.phone.replace(/[^0-9]/g, "").length < 9) {
      toast.error("Please enter a valid phone number");
      return;
    }
    if (!passwordMeetsPolicy(newStaff.password)) {
      toast.error(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (newStaff.role === "teacher") {
      // Class-teacher is optional — most teachers aren't one. Teaching rows
      // are the requirement: at least one class with its subjects.
      const assignmentsError = validateTeachingAssignments(
        newAssignments,
        (classId) => classes.find((c) => c.id === classId)?.name ?? "",
      );
      if (assignmentsError) {
        toast.error(assignmentsError);
        return;
      }
    }

    try {
      setSaving(true);

      const normalizedPhone = newStaff.phone.replace(/[^0-9]/g, "");

      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolId: school.id,
          fullName: newStaff.full_name,
          phone: normalizedPhone,
          password: newStaff.password,
          role: newStaff.role,
          email: newStaff.email || null,
        }),
      });

      const result = await response.json();
      if (!result.success) {
        throw new Error(result.error || "Failed to add staff");
      }

      const createdUserId = result.data?.userId || result.userId;
      if (!createdUserId) {
        throw new Error("Staff account was created but user ID was not returned");
      }

      let avatarUrl = newStaff.avatar_url;
      if (newAvatarFile) {
        avatarUrl = await uploadStaffAvatar(newAvatarFile, createdUserId);
      }

      if (avatarUrl) {
        const { error: avatarError } = await supabase
          .from("users")
          .update({ avatar_url: avatarUrl })
          .eq("id", createdUserId);
        if (avatarError && (avatarError as { code?: string }).code !== "42501") {
          logger.warn("Failed to save avatar URL (non-fatal):", avatarError);
        }
      }

      // The account exists from this point on. Anything below is a follow-up
      // assignment, so it must not be able to throw: previously a failure here
      // skipped the success toast AND fetchStaff(), which left the staff list
      // showing the old contents and made a successful add look like it failed.
      const warnings: string[] = [];

      if (newStaff.role === "teacher") {
        // Class-teacher is optional: only write it when chosen, so a teacher
        // who just teaches can be added without hijacking someone's class.
        if (newStaff.class_teacher_for) {
          const { error: classAssignError } = await supabase
            .from("classes")
            .update({ class_teacher_id: createdUserId })
            .eq("id", newStaff.class_teacher_for);

          if (classAssignError) warnings.push(`class assignment failed: ${classAssignError.message}`);
        }

        // Each row carries its own class — Math in P.4 and English in P.5 no
        // longer collapse into a single class_teacher_for.
        const teacherSubjectsPayload = normalizeTeachingAssignments(newAssignments).map((row) => ({
          teacher_id: createdUserId,
          class_id: row.class_id,
          subject_id: row.subject_id,
        }));

        if (teacherSubjectsPayload.length > 0) {
          const { error: subjectAssignError } = await supabase.from("teacher_subjects").insert(teacherSubjectsPayload);

          if (subjectAssignError) warnings.push(`subject assignment failed: ${subjectAssignError.message}`);
        }
      }

      if (warnings.length > 0) {
        logger.warn("Staff added with follow-up warnings", warnings);
        toast.success("Staff member added, but some assignments need attention");
      } else {
        toast.success("Staff member added");
      }
      setShowAddModal(false);
      void refreshStaff();
      setNewAvatarFile(null);
      setNewStaff({
        full_name: "",
        phone: "",
        email: "",
        role: "teacher",
        password: "",
        subject: "",
        avatar_url: "",
        class_teacher_for: "",
      });
      setNewAssignments([{ class_id: "", subject_ids: [] }]);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to add staff";
      toast.error(errorMessage);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    try {
      const { error } = await supabase.from("users").update({ is_active: !currentStatus }).eq("id", id);
      if (error) throw error;
      setStaff(staff.map((s) => (s.id === id ? { ...s, is_active: !currentStatus } : s)));
      toast.success(currentStatus ? "Staff deactivated" : "Staff activated");
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Failed to update";
      toast.error(errorMessage);
    }
  };

  const openEditModal = async (member: StaffMember) => {
    setEditingStaff(member);
    setLoadingAssignments(true);

    let classTeacherFor = "";
    let loadedAssignments: TeachingAssignment[] = [];

    if (!isDemo && school?.id && member.role === "teacher") {
      try {
        const [classRes, subjectsRes] = await Promise.all([
          supabase
            .from("classes")
            .select("id")
            .eq("school_id", school.id)
            .eq("class_teacher_id", member.id)
            .maybeSingle(),
          supabase.from("teacher_subjects").select("subject_id, class_id").eq("teacher_id", member.id),
        ]);

        classTeacherFor = classRes.data?.id || "";
        // Preserve per-class rows: grouping keeps Math-in-P.4 separate from
        // English-in-P.5 instead of collapsing to one flat subject list.
        loadedAssignments = groupTeachingAssignments(
          (subjectsRes.data || []) as { class_id: string | null; subject_id: string }[],
        );
      } catch (err) {
        logger.error("Failed to load teacher assignment data:", err);
      }
    }

    if (isDemo && member.role === "teacher") {
      const fallbackSubject = member.subject || "";
      const matchedIds = subjects
        .filter((subject) =>
          fallbackSubject
            .toLowerCase()
            .split(",")
            .map((value) => value.trim())
            .includes(subject.name.toLowerCase()),
        )
        .map((subject) => subject.id);
      if (matchedIds.length > 0) loadedAssignments = [{ class_id: "", subject_ids: matchedIds }];
    }

    setEditForm({
      full_name: member.full_name || "",
      phone: member.phone || "",
      email: member.email || "",
      role: member.role || "teacher",
      roles: member.roles?.length ? [...member.roles] : [member.role || "teacher"],
      preferred_dashboard: member.preferred_dashboard || "",
      subject: member.subject || "",
      avatar_url: member.avatar_url || "",
      class_teacher_for: classTeacherFor,
    });
    setEditAssignments(loadedAssignments);
    setLoadingAssignments(false);
    setShowEditModal(true);
  };

  const handleUpdateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    try {
      setSaving(true);
      // Denormalized display names across ALL assignment rows (not one
      // class's list) — teacher_subjects rows below stay the source of truth.
      const assignedSubjectNames = (subjects || [])
        .filter((subject) => normalizeTeachingAssignments(editAssignments).some((row) => row.subject_id === subject.id))
        .map((subject) => subject.name);
      // The first hat is the main job: it labels the person, names their
      // receipts and decides the screen they land on.
      const primaryRole = editForm.roles[0] || editForm.role;
      const updatePayload = {
        full_name: editForm.full_name,
        phone: editForm.phone.replace(/[^0-9]/g, ""),
        role: primaryRole,
        email: editForm.email || null,
        avatar_url: editForm.avatar_url || null,
        // Only attempt the denormalized subject column when the schema is
        // known to have it; the teacher_subjects rows below are the real
        // source of truth either way.
        ...(usersSubjectColumnMissing
          ? {}
          : {
              subject: assignedSubjectNames.length > 0 ? assignedSubjectNames.join(", ") : editForm.subject || null,
            }),
      };

      // Deadlined: on a saturated database an unbounded save hangs until the
      // 30s client abort and surfaces as a bare "fetch is aborted". Failing
      // fast names the real problem (timeout vs rejection) instead.
      let { error } = await withTimeout(supabase.from("users").update(updatePayload).eq("id", editingStaff.id), 20000, {
        error: {
          message: "Saving timed out — the database is slow right now. Wait a moment and try again.",
        },
      } as unknown as { error: { message: string } | null });

      if (isMissingTableColumnError(error, "users", "subject")) {
        usersSubjectColumnMissing = true;
        const { subject: _ignored, ...fallbackPayload } = updatePayload;
        const retry = await withTimeout(
          supabase.from("users").update(fallbackPayload).eq("id", editingStaff.id),
          20000,
          {
            error: {
              message: "Saving timed out — the database is slow right now. Wait a moment and try again.",
            },
          } as unknown as { error: { message: string } | null },
        );
        error = retry.error;
      }

      if (error) throw error;

      // The hats. The profile update above only carries the main job, because
      // `users.role` is a single column that everything else still reads.
      // The full set of hats lives in `user_roles`, and one route writes both
      // together -- a half-applied change would leave the person with the old
      // permissions on one screen and the new ones on another.
      if (!isDemo) {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          const token = session?.access_token;
          const response = await fetch("/api/staff/roles/", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token || ""}`,
            },
            body: JSON.stringify({
              user_id: editingStaff.id,
              roles: editForm.roles,
              preferred_dashboard: editForm.preferred_dashboard || null,
            }),
          });
          if (!response.ok) {
            const data = await response.json().catch(() => null);
            throw new Error(data?.error || "Could not save the roles");
          }
        } catch (rolesError) {
          logger.error("Error saving staff roles:", rolesError);
          throw rolesError instanceof Error ? rolesError : new Error("Could not save the roles");
        }
      }

      if (!isDemo && school?.id) {
        const saveTimeout = (what: string) =>
          ({
            error: {
              message: `${what} timed out — the database is slow right now. The staff record itself was saved; wait a moment and re-open to retry the assignment.`,
            },
          }) as unknown as { error: { message: string } | null };

        const { error: clearClassError } = await withTimeout(
          supabase
            .from("classes")
            .update({ class_teacher_id: null })
            .eq("school_id", school.id)
            .eq("class_teacher_id", editingStaff.id),
          15000,
          saveTimeout("Clearing the previous class assignment"),
        );

        if (clearClassError) throw clearClassError;

        const { error: clearSubjectsError } = await withTimeout(
          supabase.from("teacher_subjects").delete().eq("teacher_id", editingStaff.id),
          15000,
          saveTimeout("Clearing the previous subject assignments"),
        );

        if (clearSubjectsError) throw clearSubjectsError;

        // The teaching assignments belong to the teaching hat. A headmaster
        // who also teaches must still be able to enter marks for his class,
        // so this follows the hat and not the main job.
        if (editForm.roles.includes("teacher")) {
          if (editForm.class_teacher_for) {
            const { error: assignClassError } = await withTimeout(
              supabase
                .from("classes")
                .update({ class_teacher_id: editingStaff.id })
                .eq("id", editForm.class_teacher_for)
                .eq("school_id", school.id),
              15000,
              saveTimeout("Assigning the class"),
            );
            if (assignClassError) throw assignClassError;
          }

          // Subjects persist whenever rows exist — no longer gated on also
          // being class teacher (that gate silently dropped every subject
          // edit for teachers heading no class).
          if (editForm.roles.includes("teacher")) {
            const payload = normalizeTeachingAssignments(editAssignments).map((row) => ({
              teacher_id: editingStaff.id,
              class_id: row.class_id,
              subject_id: row.subject_id,
            }));

            if (payload.length > 0) {
              const { error: assignSubjectsError } = await withTimeout(
                supabase.from("teacher_subjects").insert(payload),
                15000,
                saveTimeout("Assigning subjects"),
              );
              if (assignSubjectsError) throw assignSubjectsError;
            }
          }
        }
      }

      setStaff(
        staff.map((s) =>
          s.id === editingStaff.id
            ? {
                ...s,
                ...editForm,
                roles: editForm.roles,
                role: primaryRole,
                preferred_dashboard: editForm.preferred_dashboard || null,
                subject: assignedSubjectNames.length > 0 ? assignedSubjectNames.join(", ") : editForm.subject,
              }
            : s,
        ),
      );
      toast.success(
        editForm.roles.length > 1 ? `Staff member updated — ${editForm.roles.length} roles` : "Staff member updated",
      );
      setShowEditModal(false);
      setEditingStaff(null);
    } catch (err: unknown) {
      // Supabase errors are plain objects, not Error instances — reading
      // `.message` off them is what turns "Failed to update staff" into the
      // actual reason (timeout, rejected write, …). Also logged so the
      // browser console carries the full shape for support.
      logger.error("Failed to update staff:", err);
      toast.error(getErrorMessage(err, "Failed to update staff"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaff = async (id: string) => {
    setPendingAction(() => async () => {
      try {
        if (isDemo) {
          const removed = staff.find((s) => s.id === id);
          setStaff(staff.filter((s) => s.id !== id));
          if (removed) bumpTabCounts(removed, -1);
          toast.success("Staff member deleted (Demo Mode)");
          return;
        }

        // Deletion runs server-side: RLS plus a dozen foreign keys that still
        // point at the account (attendance.recorded_by, grades.recorded_by, …)
        // made the raw client-side delete fail silently in production.
        const result = await withTimeout(
          fetch("/api/admin/delete-staff/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: id }),
          }).then(async (response) => ({
            status: response.status,
            body: (await response.json().catch(() => null)) as {
              success?: boolean;
              error?: string;
              message?: string;
            } | null,
          })),
          45000,
          null,
        );

        if (!result || !result.body) throw new Error("Deleting timed out. Please try again.");
        if (!result.body.success) throw new Error(result.body.error || "Failed to delete staff");

        const removed = staff.find((s) => s.id === id);
        setStaff(staff.filter((s) => s.id !== id));
        if (removed) bumpTabCounts(removed, -1);
        toast.success(result.body.message || "Staff member deleted");
      } catch (err: unknown) {
        logger.error("Failed to delete staff:", err);
        toast.error(getErrorMessage(err, "Failed to delete staff"));
      }
    });
    setConfirmOpen(true);
  };

  const handleResetPassword = async (id: string, pass: string): Promise<boolean> => {
    if (!passwordMeetsPolicy(pass)) {
      toast.error(PASSWORD_POLICY_MESSAGE);
      return false;
    }
    if (isDemo) {
      toast.success("Password reset (Demo Mode)");
      return true;
    }
    try {
      setSaving(true);
      const response = await fetch("/api/admin/reset-password/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: id,
          password: pass,
        }),
      });
      const result = await response.json();
      if (!result.success) throw new Error(result.error || "Failed to reset password");
      toast.success("Temporary password set. They must choose a new password when they sign in.");
      return true;
    } catch (err: unknown) {
      logger.error("Failed to reset password:", err);
      toast.error(getErrorMessage(err, "Failed to reset password"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const closeResetModal = () => {
    setResetTarget(null);
    setResetPasswordValue("");
  };

  const formatRoleLabel = (role: string) =>
    role
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

  const parseHexColor = (hex: string) => {
    const normalized = (hex || "var(--secondary)").replace("#", "");
    if (normalized.length === 3) {
      const expanded = normalized
        .split("")
        .map((char) => `${char}${char}`)
        .join("");
      return {
        r: parseInt(expanded.slice(0, 2), 16),
        g: parseInt(expanded.slice(2, 4), 16),
        b: parseInt(expanded.slice(4, 6), 16),
      };
    }
    if (normalized.length === 6) {
      return {
        r: parseInt(normalized.slice(0, 2), 16),
        g: parseInt(normalized.slice(2, 4), 16),
        b: parseInt(normalized.slice(4, 6), 16),
      };
    }
    return { r: 30, g: 64, b: 175 };
  };

  const buildStaffIdCardHtml = (member: StaffMember) => {
    const schoolName = school?.name || "School";
    const schoolColor = school?.primary_color || "var(--secondary)";
    const schoolAccent = school?.accent_color || "var(--primary)";
    const primaryRgb = parseHexColor(schoolColor);
    const accentRgb = parseHexColor(schoolAccent);
    const schoolLogo = school?.logo_url || "";
    const escapeHtml = (value: string) =>
      String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const initials =
      member.full_name
        ?.split(" ")
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || "")
        .join("") || "S";
    const roleLabel = formatRoleLabel(member.role);
    const cardId = `SM-${member.id.slice(0, 8).toUpperCase()}`;
    const issuedOn = new Date().toLocaleDateString();
    const verificationPayload = `SKOOLMATE_STAFF|school:${school?.id || "unknown"}|staff:${member.id}|card:${cardId}|status:${member.is_active ? "active" : "inactive"}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=0&data=${encodeURIComponent(verificationPayload)}`;

    const avatarHtml = member.avatar_url
      ? `<img src="${escapeHtml(member.avatar_url)}" alt="${escapeHtml(member.full_name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />`
      : escapeHtml(initials);

    const logoHtml = schoolLogo
      ? `<img src="${escapeHtml(schoolLogo)}" alt="${escapeHtml(schoolName)} logo" class="school-logo" />`
      : `<div class="school-logo-fallback">${escapeHtml((schoolName || "S").charAt(0).toUpperCase())}</div>`;

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Staff ID Card - ${escapeHtml(member.full_name)}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: "Segoe UI", Arial, sans-serif;
            background: #eef2ff;
            padding: 24px;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .id-card {
            width: 360px;
            height: 228px;
            background: var(--surface);
            border-radius: 18px;
            overflow: hidden;
            box-shadow: 0 14px 34px rgba(15, 23, 42, 0.18);
            border: 1px solid var(--primary-soft, var(--surface-container-low));
            display: grid;
            grid-template-columns: 108px 1fr;
            position: relative;
          }
          .id-card::after {
            content: "";
            position: absolute;
            right: -42px;
            bottom: -48px;
            width: 165px;
            height: 165px;
            border-radius: 999px;
            background: transparent;
          }
          .left-section {
            background: ${schoolColor};
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: space-between;
            padding: 14px 11px;
            color: #fff;
          }
          .school-logo {
            width: 28px;
            height: 28px;
            object-fit: contain;
            border-radius: 8px;
            background: rgba(255,255,255,0.2);
            padding: 2px;
          }
          .school-logo-fallback {
            width: 28px;
            height: 28px;
            border-radius: 8px;
            background: rgba(255,255,255,0.2);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 800;
            font-size: 13px;
          }
          .avatar {
            width: 72px;
            height: 72px;
            border-radius: 50%;
            background: white;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 22px;
            font-weight: bold;
            color: ${schoolColor};
            border: 3px solid white;
          }
          .school-name-small {
            color: white;
            font-size: 9px;
            line-height: 1.2;
            text-align: center;
            font-weight: 600;
          }
          .right-section {
            padding: 14px 16px;
            display: flex;
            flex-direction: column;
            position: relative;
            z-index: 1;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 10px;
          }
          .school-name {
            font-size: 12px;
            font-weight: 800;
            color: var(--secondary, #0f172a);
            text-transform: uppercase;
            letter-spacing: .04em;
          }
          .card-type {
            font-size: 9px;
            color: ${schoolColor};
            background: rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.2);
            padding: 3px 8px;
            border-radius: 999px;
            font-weight: 700;
          }
          .staff-name {
            font-size: 16px;
            font-weight: 800;
            color: var(--secondary, #0f172a);
            margin-bottom: 6px;
          }
          .staff-role {
            display: inline-flex;
            align-items: center;
            width: fit-content;
            background: rgba(${accentRgb.r},${accentRgb.g},${accentRgb.b},0.12);
            color: ${schoolColor};
            border: 1px solid rgba(${primaryRgb.r},${primaryRgb.g},${primaryRgb.b},0.25);
            border-radius: 999px;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: .02em;
            padding: 3px 8px;
            margin-bottom: 8px;
            text-transform: uppercase;
          }
          .staff-info {
            font-size: 10px;
            color: #334155;
            margin-bottom: 4px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .footer {
            margin-top: auto;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            border-top: 1px dashed #cbd5e1;
            padding-top: 8px;
            font-size: 9px;
            color: var(--slate-ink);
            text-transform: uppercase;
            letter-spacing: .04em;
          }
          .qr-block {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 2px;
          }
          .qr-block img {
            width: 54px;
            height: 54px;
            border-radius: 6px;
            border: 1px solid #cbd5e1;
            background: #fff;
          }
          .qr-label {
            font-size: 8px;
            color: var(--t3, #475569);
            font-weight: 700;
            letter-spacing: .03em;
            text-transform: uppercase;
          }
          @media print {
            body {
              margin: 0;
              padding: 0;
              background: white;
            }
            .id-card {
              box-shadow: none;
            }
          }
        </style>
      </head>
      <body>
        <div class="id-card">
          <div class="left-section">
            ${logoHtml}
            <div class="school-name-small">${escapeHtml(schoolName)}</div>
            <div class="avatar">${avatarHtml}</div>
            <div class="school-name-small">${escapeHtml(cardId)}</div>
          </div>
          <div class="right-section">
            <div class="header">
              <span class="school-name">${escapeHtml(schoolName)}</span>
              <span class="card-type">STAFF</span>
            </div>
            <div class="staff-name">${escapeHtml(member.full_name)}</div>
            <div class="staff-role">${escapeHtml(roleLabel)}</div>
            <div class="staff-info">Phone: ${escapeHtml(member.phone)}</div>
            <div class="staff-info">Status: ${member.is_active ? "Active" : "Inactive"}</div>
            ${member.email ? `<div class="staff-info">Email: ${escapeHtml(member.email)}</div>` : ""}
            ${member.subject ? `<div class="staff-info">Subjects: ${escapeHtml(member.subject)}</div>` : ""}
            <div class="footer">
              <div>
                <div>Issued ${escapeHtml(issuedOn)}</div>
                <div>${escapeHtml(cardId)}</div>
              </div>
              <div class="qr-block">
                <img src="${escapeHtml(qrUrl)}" alt="Verification QR" />
                <span class="qr-label">Verify</span>
              </div>
            </div>
          </div>
        </div>
      </body>
      </html>
    `;
  };

  const printStaffIDCard = (member: StaffMember) => {
    const printWindow = window.open("", "_blank", "width=420,height=320,noopener,noreferrer");

    if (!printWindow) {
      toast.error("Unable to open print window. Please allow pop-ups and try again.");
      return;
    }

    const fullHtml = buildStaffIdCardHtml(member);
    const bodyMatch = fullHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    const headStyles = fullHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
    const bodyContent = bodyMatch ? bodyMatch[1].trim() : fullHtml;

    // document.open() left document.body null, so the next line threw and the
    // popup stayed blank -- an empty tab and no staff card.
    writePrintDocument(printWindow, "Staff ID Card", bodyContent, {
      styles: headStyles.join(""),
      page: "A4",
    });

    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      setTimeout(() => {
        printWindow.close();
      }, 300);
    }, 250);
  };

  const getRoleBadge = (role: string) => {
    const roles: Record<string, { bg: string; text: string }> = {
      teacher: { bg: "bg-green-100", text: "text-green-700" },
      school_admin: { bg: "bg-blue-100", text: "text-blue-700" },
      dos: { bg: "bg-orange-100", text: "text-orange-700" },
      bursar: { bg: "bg-red-100", text: "text-red-700" },
      parent: { bg: "bg-purple-100", text: "text-purple-700" },
      student: { bg: "bg-[var(--surface-container-high)]", text: "text-[var(--t2)]" },
    };
    const style = roles[role] || roles.teacher;
    return (
      <span className={`px-2 py-1 rounded-lg text-xs font-medium ${style.bg} ${style.text}`}>
        {role === "dos"
          ? "Director of Studies"
          : role === "school_admin"
            ? "Administrator"
            : role.charAt(0).toUpperCase() + role.slice(1)}
      </span>
    );
  };

  // The query already scoped the rows to this tab and search; these are the
  // same predicates re-applied locally so demo mode (which has no server) and
  // the rendered list can never disagree with the badges above.
  const filteredStaff = staff.filter((s) => {
    if (activeTab === "parents") {
      if (s.role !== "parent") return false;
    } else if (s.role === "parent" || s.role === "student") {
      return false;
    }
    if (activeTab === "active" && !s.is_active) return false;
    if (activeTab === "inactive" && s.is_active) return false;
    const term = debouncedSearch.toLowerCase();
    if (!term) return true;
    return (
      (s.full_name?.toLowerCase() ?? "").includes(term) ||
      (s.role?.toLowerCase() ?? "").includes(term) ||
      (s.email?.toLowerCase() ?? "").includes(term) ||
      (s.phone?.toLowerCase() ?? "").includes(term)
    );
  });

  const staffCardPrimary = school?.primary_color || "var(--secondary)";
  const staffCardAccent = school?.accent_color || "var(--primary)";

  // null = the count query failed. Shown as "N+" rather than a wrong total.
  const staffTotal =
    tabCounts.active !== null && tabCounts.inactive !== null ? tabCounts.active + tabCounts.inactive : null;
  const totalCount =
    activeTab === "parents"
      ? tabCounts.parents
      : activeTab === "active"
        ? tabCounts.active
        : activeTab === "inactive"
          ? tabCounts.inactive
          : staffTotal;
  const knownPages = totalCount === null ? null : Math.max(1, Math.ceil(totalCount / itemsPerPage));
  const fallbackTotal = offset + (hasMore ? itemsPerPage : filteredStaff.length);

  const tabs = [
    { id: "all", label: "All Staff", count: staffTotal ?? undefined },
    { id: "active", label: "Active", count: tabCounts.active ?? undefined },
    { id: "inactive", label: "Inactive", count: tabCounts.inactive ?? undefined },
    { id: "parents", label: "Parents", count: tabCounts.parents ?? undefined },
  ];

  function renderContent() {
    if (loading) {
      return <TableSkeleton rows={5} />;
    }

    if (filteredStaff.length === 0) {
      if (activeTab === "parents") {
        return (
          <EmptyState
            icon="family_restroom"
            title="No parent accounts"
            description="Parent logins are created from a student's profile — open the student and add a parent from there."
            owlyQuestion="How do I add staff and parent accounts?"
          />
        );
      }
      return (
        <EmptyState
          icon="groups"
          title="No staff members"
          description="Add teachers and other staff to your school"
          action={{ label: "Add Staff", onClick: () => setShowAddModal(true) }}
        />
      );
    }

    return (
      <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
        {filteredStaff.map((member) => {
          const menuOpen = menuOpenId === member.id;
          const closeMenu = () => setMenuOpenId(null);
          return (
            <div key={member.id} className="flex items-center justify-between gap-3 p-3 sm:px-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 shrink-0 bg-[var(--surface-container-low)] rounded-full flex items-center justify-center overflow-hidden">
                  {member.avatar_url ? (
                    <Image
                      src={member.avatar_url}
                      alt={member.full_name}
                      width={40}
                      height={40}
                      className="rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-[var(--t2)] font-semibold">{member.full_name?.charAt(0) || "U"}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--t1)]">{member.full_name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    {getRoleBadge(member.role)}
                    {/* The other hats. A headmaster who also teaches is both,
                        and the list should say so rather than making the
                        reader guess from the marks they can enter. */}
                    {(member.roles || [])
                      .filter((role) => role !== member.role)
                      .map((role) => (
                        <span
                          key={role}
                          className="px-2 py-1 rounded-lg text-xs font-medium bg-[var(--surface-container-high)] text-[var(--t2)]"
                        >
                          {ROLE_LABEL[role] || role}
                        </span>
                      ))}
                    <span
                      className={`px-2 py-1 rounded-lg text-xs font-medium ${member.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}
                    >
                      {member.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="truncate text-xs text-[var(--t3)] mt-1">
                    {member.phone}
                    {member.subject && <span className="ml-2">• {member.subject}</span>}
                  </div>
                </div>
              </div>
              <div className="relative shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Actions for ${member.full_name}`}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpenId(menuOpen ? null : member.id)}
                >
                  <span className="text-sm">More</span>
                  <MaterialIcon icon="expand_more" className="text-base" />
                </Button>
                {menuOpen && (
                  <>
                    <button aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={closeMenu} />
                    <div className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
                      <button
                        className="flex w-full items-center gap-2 px-4 py-2 text-sm text-[var(--t1)] hover:bg-[var(--surface-container-low)]"
                        onClick={() => {
                          closeMenu();
                          openEditModal(member);
                        }}
                      >
                        <MaterialIcon icon="edit" className="text-sm" />
                        Edit
                      </button>
                      <button
                        className="flex w-full items-center gap-2 px-4 py-2 text-sm text-[var(--t1)] hover:bg-[var(--surface-container-low)]"
                        onClick={() => {
                          closeMenu();
                          setIdCardPreviewStaff(member);
                        }}
                      >
                        <MaterialIcon icon="badge" className="text-sm" />
                        ID Card
                      </button>
                      <button
                        className="flex w-full items-center gap-2 px-4 py-2 text-sm text-[var(--t1)] hover:bg-[var(--surface-container-low)]"
                        onClick={() => {
                          closeMenu();
                          setResetPasswordValue("");
                          setResetTarget(member);
                        }}
                      >
                        <MaterialIcon icon="lock_reset" className="text-sm" />
                        Reset password
                      </button>
                      <button
                        className="flex w-full items-center gap-2 px-4 py-2 text-sm text-[var(--t1)] hover:bg-[var(--surface-container-low)]"
                        onClick={() => {
                          closeMenu();
                          toggleStatus(member.id, member.is_active);
                        }}
                      >
                        <MaterialIcon icon={member.is_active ? "pause_circle" : "play_circle"} className="text-sm" />
                        {member.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <div className="my-1 border-t border-[var(--border)]" />
                      <button
                        className="flex w-full items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                        onClick={() => {
                          closeMenu();
                          handleDeleteStaff(member.id);
                        }}
                      >
                        <MaterialIcon icon="delete" className="text-sm" />
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--t1)]">
            {activeTab === "parents" ? "Parent Accounts" : "Staff Directory"}
          </h2>
          <p className="text-sm text-[var(--t3)]">
            {totalCount === null ? `${fallbackTotal}${hasMore ? "+" : ""}` : totalCount}{" "}
            {activeTab === "parents" ? "parent accounts" : "staff members"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-[var(--t3)]">
            {knownPages === null ? `Page ${currentPage}` : `Page ${currentPage} of ${knownPages}`}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
          >
            <MaterialIcon icon="chevron_left" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCurrentPage((p) => (knownPages === null ? p + 1 : Math.min(knownPages, p + 1)))}
            disabled={knownPages === null ? !hasMore : currentPage >= knownPages}
          >
            <MaterialIcon icon="chevron_right" />
          </Button>
        </div>
        {activeTab !== "parents" && (
          <Button onClick={() => setShowAddModal(true)}>
            <MaterialIcon icon="person_add" className="text-lg" />
            Add Staff
          </Button>
        )}
      </div>

      <OwlyTrigger guideId="staff" label="How do I manage staff?" className="mb-4" />

      <div className="mb-4 max-w-sm">
        <SearchField
          label="Search staff"
          value={staffSearch}
          onChange={setStaffSearch}
          placeholder="Search by name, role, or email…"
        />
      </div>

      <StaffTabRail tabs={tabs} activeTab={activeTab} onChange={setActiveTab} className="mb-6" />

      <TabPanel activeTab={activeTab} tabId="all">
        {renderContent()}
      </TabPanel>
      <TabPanel activeTab={activeTab} tabId="active">
        {renderContent()}
      </TabPanel>
      <TabPanel activeTab={activeTab} tabId="inactive">
        {renderContent()}
      </TabPanel>
      <TabPanel activeTab={activeTab} tabId="parents">
        {renderContent()}
      </TabPanel>

      {showAddModal && (
        <div
          className="fixed inset-0 bg-black/45 z-50 p-3 sm:p-4 flex items-start sm:items-center justify-center overflow-y-auto"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[var(--surface-container-high)]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--t1)]">Add Staff Member</h2>
                <button onClick={() => setShowAddModal(false)} className="p-2 text-[var(--t3)] hover:text-[var(--t1)]">
                  <MaterialIcon icon="close" className="text-xl" />
                </button>
              </div>
            </div>
            <form
              onSubmit={handleAddStaff}
              className="p-6 space-y-4 overflow-y-auto max-h-[calc(100vh-10rem)] sm:max-h-[calc(100vh-11rem)]"
            >
              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block">Profile Photo</label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-[var(--surface-container-low)] overflow-hidden flex items-center justify-center">
                    {newStaff.avatar_url ? (
                      <Image
                        src={newStaff.avatar_url}
                        alt="Staff avatar"
                        width={56}
                        height={56}
                        className="object-cover"
                      />
                    ) : (
                      <MaterialIcon icon="person" className="text-[var(--t3)]" />
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        validateStudentPhoto(file);
                        const preview = await new Promise<string>((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = () => resolve(String(reader.result || ""));
                          reader.onerror = () => reject(new Error("Failed to read image"));
                          reader.readAsDataURL(file);
                        });
                        setNewAvatarFile(file);
                        setNewStaff((prev) => ({ ...prev, avatar_url: preview }));
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Failed to process image");
                      }
                    }}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="full-name">
                  Full Name
                </label>
                <input
                  id="full-name"
                  type="text"
                  value={newStaff.full_name}
                  onChange={(e) => setNewStaff({ ...newStaff, full_name: e.target.value })}
                  className="input"
                  required
                  maxLength={200}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="phone-number">
                  Phone Number
                </label>
                <input
                  id="phone-number"
                  type="tel"
                  inputMode="tel"
                  placeholder="0700000000"
                  value={newStaff.phone}
                  onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                  className="input"
                  required
                  maxLength={15}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="role">
                  Role
                </label>
                <select
                  id="role"
                  value={newStaff.role}
                  onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                  className="input"
                >
                  <option value="teacher">Teacher</option>
                  <option value="dean_of_studies">Director of Studies (DOS)</option>
                  <option value="bursar">Bursar</option>
                  <option value="secretary">Secretary</option>
                  <option value="dorm_master">Dorm Master/Mistress</option>
                  <option value="admin">Administrator</option>
                </select>
                <p className="text-xs text-[var(--t3)] mt-1">{ROLE_DESCRIPTIONS[newStaff.role]?.desc}</p>
              </div>

              {newStaff.role === "teacher" && (
                <>
                  <div>
                    <label
                      className="text-sm font-medium text-[var(--t1)] mb-2 block"
                      htmlFor="class-teacher-of-optional"
                    >
                      Class Teacher Of <span className="font-normal text-[var(--t3)]">(optional)</span>
                    </label>
                    <select
                      id="class-teacher-of-optional"
                      value={newStaff.class_teacher_for}
                      onChange={(e) =>
                        setNewStaff({
                          ...newStaff,
                          class_teacher_for: e.target.value,
                        })
                      }
                      className="input"
                    >
                      <option value="">Not a class teacher</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-[var(--t3)] mt-1">
                      Only the teacher heading a class. Subject teachers skip this.
                    </p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[var(--t1)] mb-2 block">
                      Teaches{newStaff.role === "teacher" ? " (required: a class and its subjects)" : ""}
                    </label>
                    <TeachingAssignmentsEditor
                      classes={classes}
                      subjects={subjects}
                      value={newAssignments}
                      onChange={setNewAssignments}
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="email-optional">
                  Email (optional)
                </label>
                <input
                  id="email-optional"
                  type="email"
                  placeholder="teacher@school.edu.ug"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  className="input"
                  maxLength={254}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="password">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  placeholder="8+ characters, a capital and a number"
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                  className="input"
                  required
                  minLength={8}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setShowAddModal(false)} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={saving} loading={saving} className="flex-1">
                  {saving ? "Adding..." : "Add Staff"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEditModal && editingStaff && (
        <div
          className="fixed inset-0 bg-black/45 z-50 p-3 sm:p-4 flex items-start sm:items-center justify-center overflow-y-auto"
          onClick={() => setShowEditModal(false)}
        >
          <div
            className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[var(--surface-container-high)]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--t1)]">Edit Staff Member</h2>
                <button onClick={() => setShowEditModal(false)} className="p-2 text-[var(--t3)] hover:text-[var(--t1)]">
                  <MaterialIcon icon="close" className="text-xl" />
                </button>
              </div>
            </div>
            <form
              onSubmit={handleUpdateStaff}
              className="p-6 space-y-4 overflow-y-auto max-h-[calc(100vh-10rem)] sm:max-h-[calc(100vh-11rem)]"
            >
              {loadingAssignments ? (
                <div className="text-sm text-[var(--t3)]">Loading teacher assignments...</div>
              ) : null}

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block">Profile Photo</label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-[var(--surface-container-low)] overflow-hidden flex items-center justify-center">
                    {editForm.avatar_url ? (
                      <Image
                        src={editForm.avatar_url}
                        alt="Staff avatar"
                        width={56}
                        height={56}
                        className="object-cover"
                      />
                    ) : (
                      <MaterialIcon icon="person" className="text-[var(--t3)]" />
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !editingStaff) return;
                      try {
                        const uploadedUrl = await uploadStaffAvatar(file, editingStaff.id);
                        setEditForm((prev) => ({
                          ...prev,
                          avatar_url: uploadedUrl,
                        }));
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Failed to upload image");
                      }
                    }}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="full-name-2">
                  Full Name
                </label>
                <input
                  id="full-name-2"
                  type="text"
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  className="input"
                  required
                  maxLength={200}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="phone-number-2">
                  Phone Number
                </label>
                <input
                  id="phone-number-2"
                  type="tel"
                  inputMode="tel"
                  placeholder="0700000000"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="input"
                  required
                  maxLength={15}
                />
              </div>

              <div>
                <label className="text-sm font-medium text-[var(--t1)] mb-1 block">Roles</label>
                <p className="text-xs text-[var(--t3)] mb-2">
                  One person can wear more than one hat. The first one is their main job.
                </p>
                <div className="flex flex-wrap gap-2">
                  {STAFF_ROLE_OPTIONS.map((option) => {
                    const index = editForm.roles.indexOf(option.value);
                    const on = index >= 0;
                    const isPrimary = on && index === 0;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          if (on) {
                            // The main job cannot be taken off without another
                            // one taking its place.
                            if (isPrimary && editForm.roles.length === 1) return;
                            const next = editForm.roles.filter((r) => r !== option.value);
                            setEditForm({ ...editForm, roles: next, role: next[0] });
                          } else {
                            const next = [...editForm.roles, option.value];
                            setEditForm({ ...editForm, roles: next, role: next[0] });
                          }
                        }}
                        className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                          isPrimary
                            ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                            : on
                              ? "border-[var(--primary)] bg-[var(--primary-50)] text-[var(--primary-700)]"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--t2)]"
                        }`}
                      >
                        {option.label}
                        {isPrimary ? <span className="ml-1.5 text-[10px] font-black uppercase">Main</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {editForm.roles.length > 1 && (
                <div>
                  <label
                    className="text-sm font-medium text-[var(--t1)] mb-1 block"
                    htmlFor="which-screen-do-they-open"
                  >
                    Which screen do they open?
                  </label>
                  <p className="text-xs text-[var(--t3)] mb-2">
                    With more than one hat, this is the screen they land on.
                  </p>
                  <select
                    id="which-screen-do-they-open"
                    value={editForm.preferred_dashboard}
                    onChange={(e) => setEditForm({ ...editForm, preferred_dashboard: e.target.value })}
                    className="input"
                  >
                    <option value="">Their main job</option>
                    {editForm.roles
                      .filter((role) => DASHBOARD_FOR_ROLE[role])
                      .map((role) => (
                        <option key={role} value={DASHBOARD_FOR_ROLE[role]}>
                          {ROLE_LABEL[role] || role}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {editForm.roles.includes("teacher") && (
                <>
                  <div>
                    <label
                      className="text-sm font-medium text-[var(--t1)] mb-2 block"
                      htmlFor="class-teacher-of-optional-2"
                    >
                      Class Teacher Of <span className="font-normal text-[var(--t3)]">(optional)</span>
                    </label>
                    <select
                      id="class-teacher-of-optional-2"
                      value={editForm.class_teacher_for}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          class_teacher_for: e.target.value,
                        })
                      }
                      className="input"
                    >
                      <option value="">Not a class teacher</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-[var(--t1)] mb-2 block">Teaches</label>
                    {loadingAssignments ? (
                      <p className="text-sm text-[var(--t3)]">Loading assignments…</p>
                    ) : (
                      <TeachingAssignmentsEditor
                        classes={classes}
                        subjects={subjects}
                        value={editAssignments}
                        onChange={setEditAssignments}
                      />
                    )}
                  </div>
                </>
              )}

              <div className="flex gap-3 pt-4">
                <Button type="button" variant="secondary" onClick={() => setShowEditModal(false)} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={saving} loading={saving} className="flex-1">
                  {saving ? "Updating..." : "Update Staff"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {idCardPreviewStaff && (
        <div
          className="fixed inset-0 bg-black/45 z-50 p-3 sm:p-4 flex items-start sm:items-center justify-center overflow-y-auto"
          onClick={() => setIdCardPreviewStaff(null)}
        >
          <div
            className="bg-[var(--surface)] rounded-2xl w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[var(--surface-container-high)]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--t1)]">Staff ID Card Preview</h2>
                <button
                  onClick={() => setIdCardPreviewStaff(null)}
                  className="p-2 text-[var(--t3)] hover:text-[var(--t1)]"
                >
                  <MaterialIcon icon="close" className="text-xl" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto max-h-[calc(100vh-10rem)] sm:max-h-[calc(100vh-11rem)]">
              <div className="mx-auto w-full max-w-[430px] rounded-[22px] overflow-hidden border border-[var(--primary-soft, var(--surface-container-low))] shadow-[0_16px_30px_rgba(15,23,42,0.16)] bg-[#ffffff] grid grid-cols-[110px_1fr] relative">
                <div
                  className="absolute -bottom-10 -right-10 w-40 h-40 rounded-full"
                  style={{
                    background: "transparent",
                  }}
                />
                <div
                  className="p-3 text-white flex flex-col items-center justify-between relative z-10"
                  style={{
                    background: `${staffCardPrimary}`,
                  }}
                >
                  {school?.logo_url ? (
                    <Image
                      src={school.logo_url}
                      alt={`${school?.name || "School"} logo`}
                      width={28}
                      height={28}
                      className="rounded-lg bg-[var(--surface)]/20 p-0.5 object-contain"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-[var(--surface)]/20 flex items-center justify-center font-extrabold text-xs">
                      {(school?.name || "S").charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="text-xs leading-tight text-center font-semibold break-words">
                    {school?.name || "School"}
                  </div>
                  <div
                    className="w-[74px] h-[74px] rounded-full bg-[var(--surface)] border-[3px] border-white overflow-hidden flex items-center justify-center font-bold text-xl"
                    style={{ color: staffCardPrimary }}
                  >
                    {idCardPreviewStaff.avatar_url ? (
                      <Image
                        src={idCardPreviewStaff.avatar_url}
                        alt={idCardPreviewStaff.full_name}
                        width={74}
                        height={74}
                        className="object-cover"
                      />
                    ) : (
                      idCardPreviewStaff.full_name
                        ?.split(" ")
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() || "")
                        .join("") || "S"
                    )}
                  </div>
                  <div className="text-xs tracking-[0.06em] font-semibold">
                    {`SM-${idCardPreviewStaff.id.slice(0, 8).toUpperCase()}`}
                  </div>
                </div>
                <div className="p-4 flex flex-col relative z-10">
                  <div className="flex items-center justify-between mb-2.5 gap-2">
                    <span className="text-[12px] font-extrabold text-[var(--t1)] uppercase tracking-[0.04em] truncate">
                      {school?.name || "School"}
                    </span>
                    <span
                      className="text-xs px-2 py-1 rounded-full font-bold shrink-0"
                      style={{
                        backgroundColor: `${staffCardAccent}33`,
                        color: staffCardPrimary,
                      }}
                    >
                      STAFF
                    </span>
                  </div>
                  <div className="text-[16px] font-extrabold text-[var(--t1)] mb-1.5">
                    {idCardPreviewStaff.full_name}
                  </div>
                  <div
                    className="inline-flex w-fit text-xs uppercase tracking-[0.03em] font-bold rounded-full px-2 py-1 border mb-2"
                    style={{
                      backgroundColor: `${staffCardAccent}22`,
                      color: staffCardPrimary,
                      borderColor: `${staffCardPrimary}40`,
                    }}
                  >
                    {formatRoleLabel(idCardPreviewStaff.role)}
                  </div>
                  <div className="text-xs text-[var(--t2)] truncate">Phone: {idCardPreviewStaff.phone}</div>
                  <div className="text-xs text-[var(--t2)]">
                    Status: {idCardPreviewStaff.is_active ? "Active" : "Inactive"}
                  </div>
                  {idCardPreviewStaff.email ? (
                    <div className="text-xs text-[var(--t2)] truncate">Email: {idCardPreviewStaff.email}</div>
                  ) : null}
                  {idCardPreviewStaff.subject ? (
                    <div className="text-xs text-[var(--t2)] truncate">Subjects: {idCardPreviewStaff.subject}</div>
                  ) : null}
                  <div className="mt-auto pt-2.5 border-t border-dashed border-[var(--border2)] flex items-end justify-between text-xs text-[var(--slate-ink)] uppercase tracking-[0.04em] gap-2">
                    <div>
                      <div>Issued {new Date().toLocaleDateString()}</div>
                      <div>{`SM-${idCardPreviewStaff.id.slice(0, 8).toUpperCase()}`}</div>
                    </div>
                    <div className="flex flex-col items-center gap-0.5">
                      <div className="p-1 bg-[var(--surface)] rounded-md border border-[var(--border2)]">
                        <QRCodeSVG
                          value={`SKOOLMATE_STAFF|school:${school?.id || "unknown"}|staff:${idCardPreviewStaff.id}|card:SM-${idCardPreviewStaff.id.slice(0, 8).toUpperCase()}|status:${idCardPreviewStaff.is_active ? "active" : "inactive"}`}
                          size={50}
                          level="M"
                          includeMargin={false}
                        />
                      </div>
                      <span className="text-[8px] text-[var(--t3)] font-bold tracking-[0.03em] uppercase">Verify</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex gap-3 pt-5">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setIdCardPreviewStaff(null)}
                >
                  Close
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  className="flex-1"
                  onClick={() => printStaffIDCard(idCardPreviewStaff)}
                >
                  <MaterialIcon icon="print" className="text-sm" />
                  Print ID Card
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {resetTarget && (
        <div
          className="fixed inset-0 bg-black/45 z-50 p-3 sm:p-4 flex items-start sm:items-center justify-center overflow-y-auto"
          onClick={closeResetModal}
        >
          <div
            className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[var(--surface-container-high)]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--t1)]">Reset password</h2>
                <button
                  onClick={closeResetModal}
                  className="p-2 text-[var(--t3)] hover:text-[var(--t1)]"
                  aria-label="Close"
                >
                  <MaterialIcon icon="close" className="text-xl" />
                </button>
              </div>
              <p className="text-sm text-[var(--t2)] mt-1">
                {resetTarget.full_name} · {formatRoleLabel(resetTarget.role)}
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await handleResetPassword(resetTarget.id, resetPasswordValue);
                if (ok) {
                  setResetTarget(null);
                  setResetPasswordValue("");
                }
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label htmlFor="temporary-staff-password" className="text-sm font-medium text-[var(--t1)] mb-2 block">
                  Temporary password
                </label>
                <input
                  id="temporary-staff-password"
                  type="password"
                  autoFocus
                  placeholder="8+ characters, uppercase and number"
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="input"
                  required
                  minLength={PASSWORD_MIN_LENGTH}
                  maxLength={PASSWORD_MAX_LENGTH}
                />
                <p className="mt-1 text-xs text-[var(--t3)]">{PASSWORD_POLICY_MESSAGE}</p>
              </div>
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={closeResetModal} className="flex-1">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving || !passwordMeetsPolicy(resetPasswordValue)}
                  loading={saving}
                  className="flex-1"
                >
                  {saving ? "Saving..." : "Reset password"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          pendingAction?.();
        }}
        title="Delete Staff Member"
        message="Are you sure you want to delete this staff member?"
        variant="danger"
      />
    </div>
  );
}

function ReviewsTab({
  school,
  user,
  toast,
}: {
  school: { id: string } | null | undefined;
  user: { id: string } | null | undefined;
  toast: ReturnType<typeof useToast>;
}) {
  const { reviews, loading, submitReview } = useStaffReviews(school?.id);
  const { staff } = useStaff(school?.id);
  const hasStaff = staff.length > 0;
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState("");

  const handleReviewSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!hasStaff) {
      toast.error("No staff available for review yet. Add staff members first.");
      return;
    }
    const formData = new FormData(e.currentTarget);

    const reviewData = {
      school_id: school!.id,
      staff_id: selectedStaffId,
      reviewer_id: user!.id,
      rating: Number(formData.get("rating")),
      strengths: formData.get("strengths") as string,
      areas_for_improvement: formData.get("areas_for_improvement") as string,
      goals: formData.get("goals") as string,
      comments: formData.get("comments") as string,
      status: "shared" as const,
      review_date: new Date().toISOString().split("T")[0],
    };

    const result = await submitReview(reviewData);
    if (result.success) {
      toast.success("Performance review submitted");
      setShowReviewModal(false);
      setSelectedStaffId("");
    } else {
      toast.error(result.error || "Failed to submit review");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--primary)]"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--t1)]">Staff Performance</h2>
          <p className="text-sm text-[var(--t3)]">Conduct and manage staff performance reviews</p>
        </div>
        <Button
          onClick={() => setShowReviewModal(true)}
          disabled={!hasStaff}
          title={!hasStaff ? "Add staff members before creating reviews" : undefined}
        >
          <MaterialIcon icon="add_notes" />
          New Review
        </Button>
      </div>

      {reviews.length === 0 ? (
        <div className="border-y border-[var(--border)] px-4 py-12 text-center">
          <MaterialIcon className="mb-2 text-2xl text-[var(--t3)]">rate_review</MaterialIcon>
          <div className="text-sm font-semibold text-[var(--t1)]">No performance reviews</div>
          <p className="mt-1 text-xs text-[var(--t3)]">Start conducting performance reviews for your staff</p>
          <Button className="mt-4" onClick={() => setShowReviewModal(true)}>
            New Review
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {reviews.map((review: StaffReview) => (
            <div key={review.id} className="py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] font-bold text-[var(--primary)]">
                    {review.staff?.full_name?.[0] || "S"}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--t1)]">{review.staff?.full_name || "Demo Staff"}</p>
                    <p className="text-xs text-[var(--t3)]">{review.review_date}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1 text-[var(--amber)]" aria-label={`${review.rating} out of 5`}>
                    {[...Array(5)].map((_, i) => (
                      <MaterialIcon
                        key={i}
                        icon="star"
                        className={`text-base ${i < review.rating ? "fill-current" : "opacity-20"}`}
                      />
                    ))}
                  </div>
                  <span className="rounded-full bg-[var(--green-soft)] px-2 py-1 text-xs font-medium capitalize text-[var(--green-ink)]">
                    {review.status}
                  </span>
                </div>
              </div>
              <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">Strengths</dt>
                  <dd className="mt-1 line-clamp-2 text-[var(--t2)]">{review.strengths}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">Upcoming Goals</dt>
                  <dd className="mt-1 line-clamp-2 text-[var(--t2)]">{review.goals}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}

      {showReviewModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-3 sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />
          <div
            className="relative bg-[var(--surface)] rounded-2xl w-full max-w-2xl animate-in fade-in zoom-in duration-200 overflow-y-auto max-h-[calc(100vh-2rem)] my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-[var(--border)]">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-[var(--on-surface)]">New Performance Review</h2>
                <button
                  onClick={() => setShowReviewModal(false)}
                  className="p-2 text-[var(--t3)] hover:text-[var(--on-surface)]"
                >
                  <MaterialIcon icon="close" className="text-xl" />
                </button>
              </div>
            </div>

            <form onSubmit={handleReviewSubmit} className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--on-surface)]" htmlFor="select-staff-member">
                    Select Staff Member
                  </label>
                  <select
                    id="select-staff-member"
                    required
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    disabled={!hasStaff}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                  >
                    <option value="">Choose staff...</option>
                    {staff.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name} ({member.role || "staff"})
                      </option>
                    ))}
                  </select>
                  {!hasStaff && (
                    <p className="text-xs text-[var(--t3)]">
                      No staff records found. Add staff in Directory first, then create reviews.
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--on-surface)]">Overall Rating (1-5)</label>
                  <div className="flex items-center gap-2 h-[48px]">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          const input = document.getElementById("rating-input") as HTMLInputElement;
                          if (input) input.value = num.toString();
                        }}
                        className="p-1 hover:scale-110 transition-transform"
                      >
                        <MaterialIcon icon="star" className="text-2xl text-[var(--amber)]" />
                      </button>
                    ))}
                    <input type="hidden" name="rating" id="rating-input" defaultValue="5" />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--on-surface)]" htmlFor="key-strengths">
                    Key Strengths
                  </label>
                  <textarea
                    id="key-strengths"
                    name="strengths"
                    required
                    rows={2}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    placeholder="What is this staff member doing exceptionally well?"
                  ></textarea>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--on-surface)]" htmlFor="areas-for-improvement">
                    Areas for Improvement
                  </label>
                  <textarea
                    id="areas-for-improvement"
                    name="areas_for_improvement"
                    rows={2}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    placeholder="Where can they grow?"
                  ></textarea>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-[var(--on-surface)]" htmlFor="development-goals">
                    Development Goals
                  </label>
                  <textarea
                    id="development-goals"
                    name="goals"
                    rows={2}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    placeholder="Objectives for the next period..."
                  ></textarea>
                </div>
              </div>

              <button
                type="submit"
                disabled={!hasStaff}
                className="w-full py-4 bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-white rounded-xl font-bold transition-all shadow-lg shadow-[var(--primary)]/20 mt-4"
              >
                Submit Review
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function LeaveTab({
  school,
  user,
  toast,
}: {
  school: { id: string } | null | undefined;
  user: { id: string; role?: string } | null | undefined;
  toast: ReturnType<typeof useToast>;
}) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [filter, setFilter] = useState<"all" | "needs_approval" | "pending" | "dos_approved" | "approved" | "rejected">(
    "all",
  );
  const [form, setForm] = useState({
    leave_type: "sick",
    start_date: "",
    end_date: "",
    reason: "",
    substitute_suggestion: "",
  });

  const isDOS = user?.role === "dean_of_studies";
  const isHM = user?.role === "headmaster" || user?.role === "school_admin";
  const [processing, setProcessing] = useState<string | null>(null);

  const fetchRequests = useCallback(async () => {
    if (!school?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("leave_requests")
        .select("*")
        .eq("school_id", school.id)
        .order("created_at", { ascending: false });

      if (error) {
        // Table doesn't exist or RLS blocks — show empty gracefully
        if (error.code === "42P01" || error.code === "42501" || error.code === "PGRST116") {
          setRequests([]);
          return;
        }
        throw error;
      }
      setRequests(data || []);
    } catch (err) {
      logger.error("Error fetching leave requests:", err instanceof Error ? err.message : "unknown");
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [school?.id]);

  useEffect(() => {
    if (school?.id) fetchRequests();
  }, [school?.id, fetchRequests]);

  const calcDays = (start: string, end: string) => {
    if (!start || !end) return 0;
    const diff = new Date(end).getTime() - new Date(start).getTime();
    return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)) + 1);
  };

  const leaveValidationError =
    !form.start_date || !form.end_date || !form.reason.trim()
      ? "Add start date, end date, and reason to submit."
      : new Date(form.end_date) < new Date(form.start_date)
        ? "End date must be on or after start date."
        : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school?.id || !user?.id) return;
    if (leaveValidationError) {
      toast.error(leaveValidationError);
      return;
    }

    setSaving(true);
    try {
      const days = calcDays(form.start_date, form.end_date);

      const { data, error } = await supabase
        .from("leave_requests")
        .insert({
          school_id: school.id,
          staff_id: user.id,
          leave_type: form.leave_type,
          start_date: form.start_date,
          end_date: form.end_date,
          days_count: days,
          reason: form.reason,
          substitute_suggestion: form.substitute_suggestion || null,
          status: "pending",
        })
        .select("*, users!staff_id(full_name)")
        .single();

      if (error) throw error;

      setRequests((prev) => [data, ...prev]);
      toast.success("Leave request submitted");
      setShowModal(false);
      setForm({
        leave_type: "sick",
        start_date: "",
        end_date: "",
        reason: "",
        substitute_suggestion: "",
      });
    } catch {
      toast.error("Failed to submit leave request");
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, { bg: string; text: string; label: string }> = {
      pending: {
        bg: "bg-[var(--amber-soft)]",
        text: "text-[var(--amber-ink)]",
        label: "Pending",
      },
      dos_approved: {
        bg: "bg-[var(--navy-soft)]",
        text: "text-[var(--blue-ink)]",
        label: "DOS Approved",
      },
      approved: {
        bg: "bg-[var(--green-soft)]",
        text: "text-[var(--green-ink)]",
        label: "HM Approved",
      },
      rejected: {
        bg: "bg-[var(--red-soft)]",
        text: "text-[var(--red-ink)]",
        label: "Rejected",
      },
    };
    const s = styles[status] || styles.pending;
    return <span className={`px-2 py-1 rounded-lg text-xs font-medium ${s.bg} ${s.text}`}>{s.label}</span>;
  };

  const getLeaveTypeLabel = (type: string) => {
    return LEAVE_TYPES.find((t) => t.value === type)?.label || type;
  };

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const dosApprovedCount = requests.filter((r) => r.status === "dos_approved").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const rejectedCount = requests.filter((r) => r.status === "rejected").length;
  const needsApprovalCount = isHM
    ? requests.filter((r) => r.status === "pending" || r.status === "dos_approved").length
    : isDOS
      ? pendingCount
      : 0;

  const tabs = [
    { id: "all", label: "All", count: requests.length },
    ...(isHM || isDOS
      ? [
          {
            id: "needs_approval",
            label: "Needs Approval",
            count: needsApprovalCount,
          },
        ]
      : []),
    { id: "pending", label: "Pending", count: pendingCount },
    { id: "dos_approved", label: "DOS Approved", count: dosApprovedCount },
    { id: "approved", label: "HM Approved", count: approvedCount },
    { id: "rejected", label: "Rejected", count: rejectedCount },
  ];

  const leaveFilterHints: Record<string, string> = {
    all: "Review every leave request across the current school term.",
    needs_approval: "Prioritize requests waiting for your decision.",
    pending: "Track newly submitted requests awaiting DOS review.",
    dos_approved: "These requests are cleared by DOS and may need HM final action.",
    approved: "Confirmed requests with final headmaster approval.",
    rejected: "Requests declined after review.",
  };

  const filteredRequests =
    filter === "all"
      ? requests
      : filter === "needs_approval"
        ? requests.filter((r) =>
            isHM ? r.status === "pending" || r.status === "dos_approved" : r.status === "pending",
          )
        : requests.filter((r) => r.status === filter);

  const handleApproval = async (requestId: string, action: "approved" | "rejected") => {
    if (!user?.id || !school?.id) return;
    setProcessing(requestId);
    try {
      const request = requests.find((r) => r.id === requestId);
      if (!request) return;

      let newStatus: string;
      if (action === "rejected") {
        newStatus = "rejected";
      } else if (isDOS) {
        if (request.days_count <= 3) {
          newStatus = "approved";
        } else {
          newStatus = "dos_approved";
        }
      } else {
        newStatus = "approved";
      }

      const { error: updateError } = await supabase
        .from("leave_requests")
        .update({
          status: newStatus,
          approved_by: user.id,
          approved_at: new Date().toISOString(),
        })
        .eq("id", requestId);

      if (updateError) throw updateError;

      const { error: approvalError } = await supabase.from("leave_approvals").insert({
        school_id: school.id,
        leave_request_id: requestId,
        approver_id: user.id,
        status: newStatus,
        comments: null,
      });

      if (approvalError) throw approvalError;

      toast.success(`Leave ${action === "approved" ? "approved" : "rejected"}`);
      await fetchRequests();
    } catch {
      toast.error("Failed to process leave request");
    } finally {
      setProcessing(null);
    }
  };

  const canApprove = (req: LeaveRequest) => {
    if (req.status === "approved" || req.status === "rejected") return false;
    if (isHM && (req.status === "pending" || req.status === "dos_approved")) return true;
    if (isDOS && req.status === "pending") return true;
    return false;
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--t1)]">
            {isHM || isDOS ? "Leave Management" : "My Leave Requests"}
          </h2>
          <p className="text-sm text-[var(--t3)]">
            {isHM || isDOS ? "Manage staff leave requests and approvals" : "Submit and track your leave applications"}
          </p>
        </div>
        <Button onClick={() => setShowModal(true)}>
          <MaterialIcon icon="add" />
          Request Leave
        </Button>
      </div>

      <StaffTabRail tabs={tabs} activeTab={filter} onChange={(id) => setFilter(id as typeof filter)} className="mb-6" />
      <p className="-mt-3 mb-6 text-sm text-[var(--t3)]">{leaveFilterHints[filter]}</p>

      {loading ? (
        <div className="border-y border-[var(--border)] py-6">
          <TableSkeleton rows={3} />
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="border-y border-[var(--border)] px-4 py-12 text-center">
          <MaterialIcon className="mb-2 text-2xl text-[var(--t3)]">event_busy</MaterialIcon>
          <div className="text-sm font-semibold text-[var(--t1)]">No leave requests</div>
          <p className="mt-1 text-xs text-[var(--t3)]">Submit a request when you need time off</p>
          <Button className="mt-4" onClick={() => setShowModal(true)}>
            Request Leave
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {filteredRequests.map((req) => (
            <div key={req.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--t1)]">{getLeaveTypeLabel(req.leave_type)}</span>
                    {getStatusBadge(req.status)}
                  </div>
                  <div className="mt-1 text-sm text-[var(--t3)]">
                    {new Date(req.start_date).toLocaleDateString()} – {new Date(req.end_date).toLocaleDateString()} (
                    {req.days_count} day{req.days_count !== 1 ? "s" : ""})
                  </div>
                  {req.reason && <div className="mt-1 text-sm text-[var(--t3)]">{req.reason}</div>}
                  {req.substitute_suggestion && (
                    <div className="mt-1 text-sm text-[var(--t3)]">
                      <MaterialIcon icon="person" className="align-middle text-xs" /> Suggested substitute:{" "}
                      {req.substitute_suggestion}
                    </div>
                  )}
                </div>
                <span className="text-xs text-[var(--t3)]">{new Date(req.created_at).toLocaleDateString()}</span>
              </div>
              {req.status === "pending" && req.days_count > 3 && (
                <div className="mt-2 text-xs text-[var(--t3)]">Requires DOS approval → HM final approval</div>
              )}
              {req.status === "pending" && req.days_count <= 3 && (
                <div className="mt-2 text-xs text-[var(--t3)]">DOS can approve directly (≤ 3 days)</div>
              )}
              {req.status === "dos_approved" && (
                <div className="mt-2 text-xs text-[var(--t3)]">Awaiting Headmaster final approval</div>
              )}
              {canApprove(req) && (
                <div className="mt-3 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleApproval(req.id, "approved")}
                    disabled={processing === req.id}
                    className="bg-[var(--green)] text-white hover:bg-[var(--green)]/90"
                  >
                    <MaterialIcon icon="check" className="text-sm" />
                    {processing === req.id ? "Processing..." : "Approve"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleApproval(req.id, "rejected")}
                    disabled={processing === req.id}
                    className="text-[var(--red-ink)] border-[var(--red)]/30 hover:bg-[var(--red-soft)]"
                  >
                    <MaterialIcon icon="close" className="text-sm" />
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-start sm:items-center justify-center overflow-y-auto z-50 p-3 sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden shadow-xl my-auto"
          >
            <div className="p-6 border-b border-[var(--border)]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--on-surface)]">Request Leave</h2>
                <Button variant="ghost" size="sm" onClick={() => setShowModal(false)}>
                  <MaterialIcon icon="close" className="text-xl" />
                </Button>
              </div>
            </div>
            <form
              onSubmit={handleSubmit}
              className="p-6 space-y-4 overflow-y-auto max-h-[calc(100vh-10rem)] sm:max-h-[calc(100vh-11rem)]"
            >
              <div>
                <label className="text-sm font-medium text-[var(--on-surface)] mb-2 block" htmlFor="leave-type">
                  Leave Type
                </label>
                <select
                  id="leave-type"
                  value={form.leave_type}
                  onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                  required
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-[var(--on-surface)] mb-2 block" htmlFor="start-date">
                    Start Date
                  </label>
                  <input
                    id="start-date"
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    required
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-[var(--on-surface)] mb-2 block" htmlFor="end-date">
                    End Date
                  </label>
                  <input
                    id="end-date"
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    required
                  />
                </div>
              </div>

              {form.start_date && form.end_date && (
                <div className="text-sm text-[var(--t3)] bg-[var(--surface-container)] rounded-lg p-2">
                  {calcDays(form.start_date, form.end_date)} day
                  {calcDays(form.start_date, form.end_date) !== 1 ? "s" : ""}
                  {calcDays(form.start_date, form.end_date) > 3
                    ? " — Requires DOS → HM approval"
                    : " — DOS can approve directly"}
                </div>
              )}

              <div>
                <label className="text-sm font-medium text-[var(--on-surface)] mb-2 block" htmlFor="reason">
                  Reason
                </label>
                <textarea
                  id="reason"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 min-h-[80px]"
                  required
                  placeholder="Brief reason for your leave..."
                />
              </div>

              <div>
                <label
                  className="text-sm font-medium text-[var(--on-surface)] mb-2 block"
                  htmlFor="substitute-suggestion-optional"
                >
                  Substitute Suggestion (Optional)
                </label>
                <input
                  id="substitute-suggestion-optional"
                  type="text"
                  value={form.substitute_suggestion}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      substitute_suggestion: e.target.value,
                    })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                  placeholder="Name of suggested substitute teacher"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => setShowModal(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  loading={saving}
                  disabled={saving || Boolean(leaveValidationError)}
                >
                  {saving ? "Submitting..." : "Submit Request"}
                </Button>
              </div>
              {leaveValidationError && <p className="text-sm text-[var(--t3)]">{leaveValidationError}</p>}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
