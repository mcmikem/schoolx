"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/Toast";
import { useSMSTriggers } from "@/lib/hooks";
import { useStaff } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import { DEMO_CLASSES, DEMO_MESSAGES, DEMO_STUDENTS, DEMO_NOTICES, DEMO_STAFF } from "@/lib/demo-data";
import { logger } from "@/lib/logger";
import { detectConsecutiveAbsenceAlerts, calculateStudentFeePosition } from "@/lib/operations";
import type { FinancialAdjustmentType } from "@/lib/operations";
import { withTimeout, timeoutFallback } from "@/lib/hooks/utils";
import { isWebPushSupported, subscribeWebPush } from "@/lib/web-push-client";
import MaterialIcon from "@/components/MaterialIcon";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import NotifyParentsModal, { type NotifyParentEntry } from "@/components/students/NotifyParentsModal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/index";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/Card";
import { Tabs, TabPanel } from "@/components/ui/Tabs";
import Image from "next/image";
import { OwlyTrigger } from "@/components/owly/OwlyTrigger";
import { getErrorMessage } from "@/lib/validation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import MessageComposer from "@/components/messages/MessageComposer";
import MessageHistory from "@/components/messages/MessageHistory";
import MessageRecipients from "@/components/messages/MessageRecipients";
import MessageAutomation from "@/components/messages/MessageAutomation";
import MessageTemplates from "@/components/messages/MessageTemplates";
import { isWhatsAppConfigured } from "@/lib/whatsapp";
import { createRecord, updateRecord, deleteRecord, upsertRecord, CrudWriteError } from "@/lib/crud-service";
import { IMAGE_CACHE_CONTROL } from "@/lib/student-photos";
import { filterBulkRecipients } from "@/lib/bulk-recipients";
import { baseSmsVars, hasSmsTokens, renderSmsTemplate, unresolvedSmsTokens } from "@/lib/sms-template";

const baseCommunicationTabs = [
  { id: "messages", label: "Messages" },
  { id: "parent-inbox", label: "Parent Inbox" },
  { id: "bulk-sms", label: "Bulk SMS" },
  { id: "automation", label: "Automation" },
  { id: "templates", label: "Templates" },
  { id: "notices", label: "Notices" },
];

const communicationTabHints: Record<string, string> = {
  messages: "Send one-off messages to parents using Auto, WhatsApp, or SMS.",
  "parent-inbox": "Messages sent by parents to the school.",
  "bulk-sms": "Reach many recipients at once by class, audience, or selected learners.",
  automation: "Configure and run trigger-based communication rules.",
  templates: "Create reusable message templates for faster outreach.",
  notices: "Publish school-wide announcements and optional staff SMS alerts.",
};

const MAX_SMS_BODY_LENGTH = 640;
const MAX_TEMPLATE_BODY_LENGTH = 1000;

interface SMSTemplate {
  id: string;
  name: string;
  category: string;
  message: string;
  is_active: boolean;
}

interface Notice {
  id: string;
  title: string;
  content: string;
  category: string;
  priority: string;
  created_by: string;
  created_at: string;
  expires_at: string | null;
  image_url?: string;
  send_sms?: boolean;
  users?: { full_name: string };
  acknowledged_by?: string[];
}

const DEFAULT_TEMPLATES = [
  {
    name: "Fee Reminder",
    category: "fee_reminder",
    message:
      "Dear parent, this is a reminder that school fees for {{student_name}} are still due. Please contact the school office to arrange payment. Thank you.",
  },
  {
    name: "Fee Payment Received",
    category: "fee_payment",
    message:
      "Dear parent, thank you for the school fees payment for {{student_name}}. The school office has received it. Thank you.",
  },
  {
    name: "Attendance Alert",
    category: "attendance",
    message:
      "Dear parent, {{student_name}} was marked absent at school today. Please contact the office if this was not expected.",
  },
  {
    name: "Exam Notice",
    category: "exam",
    message:
      "Dear parent, {{student_name}} will sit end-of-term examinations soon. Please ensure they are prepared. Thank you.",
  },
  {
    name: "Homework Notice",
    category: "homework",
    message:
      "Dear parent, {{student_name}} has homework this week. Please support them to complete and return it. Thank you.",
  },
  {
    name: "General Notice",
    category: "general",
    message:
      "Dear parent, {{school_name}} has an announcement for you. Please contact the school office for details. Thank you.",
  },
];

const noticeCategories = ["All", "General", "Academic", "Finance", "Sports", "Emergency"];
const templateCategories = [
  { value: "fee_reminder", label: "Fee Reminder" },
  { value: "fee_payment", label: "Fee Payment" },
  { value: "attendance", label: "Attendance" },
  { value: "exam", label: "Exam" },
  { value: "homework", label: "Homework" },
  { value: "general", label: "General" },
];

export default function CommunicationHubPage() {
  const { user, school, isDemo } = useAuth();
  const toast = useToast();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("messages");
  const [parentInboxMessages, setParentInboxMessages] = useState<any[]>([]);
  const [parentInboxLoading, setParentInboxLoading] = useState(false);
  const unreadParentCount = parentInboxMessages.filter((m: any) => m.sender_role === "parent" && !m.is_read).length;
  const communicationTabs = useMemo(
    () =>
      baseCommunicationTabs.map((t) =>
        t.id === "parent-inbox" && unreadParentCount > 0 ? { ...t, label: `Parent Inbox (${unreadParentCount})` } : t,
      ),
    [unreadParentCount],
  );
  const { staff } = useStaff(school?.id, activeTab === "notices");
  const {
    triggers,
    loading: triggersLoading,
    toggleTrigger,
    runTrigger,
    createTrigger,
    updateTrigger,
  } = useSMSTriggers(school?.id, activeTab === "automation");

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    const requestedTab = searchParams?.get("tab");
    if (
      requestedTab === "messages" ||
      requestedTab === "bulk-sms" ||
      requestedTab === "automation" ||
      requestedTab === "templates" ||
      requestedTab === "notices"
    ) {
      setActiveTab(requestedTab);
    }
  }, [searchParams]);

  const [messageType, setMessageType] = useState<"individual" | "class" | "all">("individual");
  const [recentTab, setRecentTab] = useState("all");
  const [message, setMessage] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [messages, setMessages] = useState<
    Array<{ id: string; message: string; recipient_type: string; status: string; created_at: string }>
  >([]);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [messageLoadError, setMessageLoadError] = useState<string | null>(null);
  const [messageLimit, setMessageLimit] = useState(20);
  // "auto" prefers WhatsApp (cheaper) and falls back to SMS when WhatsApp is
  // not configured — matching the automation channel resolver.
  const [deliveryChannel, setDeliveryChannel] = useState<"auto" | "sms" | "whatsapp">("auto");

  const [audience, setAudience] = useState<"all" | "class" | "outstanding_fees" | "custom">("all");
  const [bulkSelectedClass, setBulkSelectedClass] = useState("");
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templates, setTemplates] = useState<SMSTemplate[]>([]);
  const [allStudents, setAllStudents] = useState<
    Array<{
      id: string;
      first_name: string;
      last_name: string;
      parent_phone: string;
      class_id: string;
      opening_balance?: number | null;
      classes?: { name: string };
    }>
  >([]);
  const [bulkSending, setBulkSending] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(true);
  const bulkDataLoadedForSchool = useRef<string | null>(null);
  const noticesLoadedForSchool = useRef<string | null>(null);
  // Pupil ids with an unpaid fee balance. Loaded LAZILY when the
  // outstanding-fees audience is picked — never on page mount. Null means
  // "not loaded": every consumer must treat that as zero recipients, never
  // as "send to everyone".
  const [debtorIds, setDebtorIds] = useState<string[] | null>(null);
  const [debtorsLoading, setDebtorsLoading] = useState(false);
  const [debtorsError, setDebtorsError] = useState<string | null>(null);

  const loadDebtors = useCallback(async () => {
    if (!school?.id || debtorsLoading) return;
    setDebtorsLoading(true);
    setDebtorsError(null);
    try {
      const sid = school.id;
      // deleted_at is filtered client-side (not in the query) so schools on
      // older schemas without the column still work — a missing column reads
      // as undefined, which is kept.
      const keepLive = <T extends { deleted_at?: string | null }>(rows: T[] | null) =>
        (rows ?? []).filter((r) => !r.deleted_at);
      const [structure, payments, adjustments] = await Promise.all([
        withTimeout(
          supabase
            .from("fee_structure")
            .select("id, amount, class_id, deleted_at")
            .eq("school_id", sid)
            .limit(2000)
            .then((r) => {
              if (r.error) throw r.error;
              return keepLive(r.data);
            }),
          15000,
          null,
        ),
        withTimeout(
          supabase
            .from("fee_payments")
            .select("student_id, amount_paid, deleted_at")
            .eq("school_id", sid)
            .limit(10000)
            .then((r) => {
              if (r.error) throw r.error;
              return keepLive(r.data);
            }),
          15000,
          null,
        ),
        withTimeout(
          supabase
            .from("fee_adjustments")
            .select("student_id, adjustment_type, amount, deleted_at")
            .eq("school_id", sid)
            .limit(10000)
            .then((r) => {
              if (r.error) throw r.error;
              return keepLive(r.data);
            }),
          15000,
          null,
        ),
      ]);
      if (!structure || !payments || !adjustments)
        throw new Error("Fee data timed out. Try again on a better connection.");
      const paymentsByStudent = new Map<string, { amount_paid: number }[]>();
      for (const p of payments) {
        const list = paymentsByStudent.get(p.student_id) ?? [];
        list.push({ amount_paid: Number(p.amount_paid || 0) });
        paymentsByStudent.set(p.student_id, list);
      }
      const adjustmentsByStudent = new Map<string, { adjustment_type: FinancialAdjustmentType; amount: number }[]>();
      for (const a of adjustments) {
        const list = adjustmentsByStudent.get(a.student_id) ?? [];
        list.push({
          adjustment_type: a.adjustment_type as FinancialAdjustmentType,
          amount: Number(a.amount || 0),
        });
        adjustmentsByStudent.set(a.student_id, list);
      }
      // Same maths as the bursar screen (calculateStudentFeePosition), so a
      // "debtor" here means exactly what the fees page calls unpaid/partial.
      const ids = allStudents
        .filter((s) => {
          if (!s.parent_phone) return false;
          const applicable = structure.filter((f) => !f.class_id || f.class_id === s.class_id);
          const position = calculateStudentFeePosition({
            feeTotal: applicable.reduce((sum, f) => sum + Number(f.amount || 0), 0),
            payments: (paymentsByStudent.get(s.id) ?? []).map((p) => ({
              amount_paid: p.amount_paid,
            })),
            adjustments: (adjustmentsByStudent.get(s.id) ?? []).map((a) => ({
              adjustment_type: a.adjustment_type,
              amount: a.amount,
            })),
            openingBalance: Number(s.opening_balance || 0),
          });
          return position.balance > 0;
        })
        .map((s) => s.id);
      setDebtorIds(ids);
    } catch (err: unknown) {
      logger.warn("Loading fee debtors failed:", err);
      setDebtorsError(getErrorMessage(err, "Couldn't load fee balances"));
      setDebtorIds(null);
    } finally {
      setDebtorsLoading(false);
    }
  }, [school?.id, allStudents, debtorsLoading]);

  // Reachable-parent counts for the single-message composer, so class sends
  // state their audience before sending.
  const composerClassCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of allStudents) {
      if (!s.parent_phone || !s.class_id) continue;
      counts[s.class_id] = (counts[s.class_id] ?? 0) + 1;
    }
    return counts;
  }, [allStudents]);
  const composerReachable = useMemo(() => allStudents.filter((s) => s.parent_phone).length, [allStudents]);
  const composerParents = useMemo(
    () =>
      allStudents
        .filter((s) => s.parent_phone)
        .map((s) => ({
          id: s.id,
          name: `${s.first_name} ${s.last_name}`,
          class_name: s.classes?.name,
          phone: s.parent_phone,
        })),
    [allStudents],
  );

  const [absencePreview, setAbsencePreview] = useState<{ count: number; threshold: number }>({
    count: 0,
    threshold: 3,
  });
  const [runningTriggerId, setRunningTriggerId] = useState<string | null>(null);
  const [automationLogs, setAutomationLogs] = useState<any[]>([]);
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [editingTrigger, setEditingTrigger] = useState<any | null>(null);
  const [savingRule, setSavingRule] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    name: "",
    event_type: "student_absent",
    threshold_days: 3,
    is_active: true,
  });

  const [showCreateTemplate, setShowCreateTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<SMSTemplate | null>(null);
  const [newTemplate, setNewTemplate] = useState({ name: "", category: "general", message: "" });

  const [notices, setNotices] = useState<Notice[]>([]);
  const [noticesLoading, setNoticesLoading] = useState(true);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [newNotice, setNewNotice] = useState({
    title: "",
    content: "",
    category: "General",
    priority: "normal",
    expires_at: "",
    image_url: "",
    send_sms: false,
  });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingSMS, setSendingSMS] = useState(false);
  const noticeValidationError =
    !newNotice.title.trim() || !newNotice.content.trim() ? "Add both title and content to post this notice." : "";

  // The WhatsApp Cloud API token never reaches the browser (only NEXT_PUBLIC_
  // vars do), so a browser call to sendWhatsAppTextMessage could only ever
  // answer "not configured" — and that dead end sat behind the channel that
  // "Auto" prefers. WhatsApp sends now go through the share-link composer:
  // wa.me rows with the text typed, one press per parent, no API needed. The
  // SMS channel keeps its server route.
  const [manualWhatsApp, setManualWhatsApp] = useState<{
    entries: NotifyParentEntry[];
    title?: string;
    message: string;
  } | null>(null);

  const deliverMessage = async (
    phones: string[],
    body: string,
    entries?: NotifyParentEntry[],
  ): Promise<{
    success: boolean;
    totalSent: number;
    totalFailed: number;
    via: "whatsapp" | "whatsapp-manual" | "sms";
    result?: unknown;
  }> => {
    const preferWhatsApp = deliveryChannel === "whatsapp" || (deliveryChannel === "auto" && isWhatsAppConfigured());

    // Templates name a pupil the composer cannot know. Rendering happens below
    // per household; if a token still has no value by now, the parent would
    // read a literal "{{student_name}}" — so refuse before spending the SMS.
    const firstEntry = entries?.[0];
    const probeVars = {
      ...baseSmsVars(school?.name),
      student_name: firstEntry?.studentName,
      parent_name: firstEntry?.parentName,
      class_name: firstEntry?.className,
    };
    const unresolved = entries ? unresolvedSmsTokens(body, probeVars) : [];
    if (unresolved.length > 0) {
      return {
        success: false,
        totalSent: 0,
        totalFailed: phones.length,
        via: "sms" as const,
        result: {
          message: `Fill in ${unresolved
            .map((t) => `{{${t}}}`)
            .join(", ")} first — parents would otherwise receive those literal placeholders.`,
        },
      };
    }

    // Explicitly WhatsApp OR auto-with-WhatsApp-configured: serve the share
    // link rows rather than pretending a browser-side Cloud API call can run.
    // `entries` guards the notice flow, which mixes staff phones in and has
    // no per-row pupil context — that one stays on the server SMS route.
    if (preferWhatsApp && entries) {
      return {
        success: true,
        totalSent: 0,
        totalFailed: 0,
        via: "whatsapp-manual",
      };
    }

    // Templates name a pupil ("{{student_name}}") but one body is shared by
    // every recipient, so each household must get its own rendered copy or the
    // parent reads a literal placeholder. Keyed by phone because the phones
    // list is filtered independently of `entries` and the two can drift apart.
    const entryByPhone = new Map<string, NotifyParentEntry>();
    for (const entry of entries || []) {
      if (entry.phone) entryByPhone.set(entry.phone, entry);
    }
    const baseVars = baseSmsVars(school?.name);
    const renderedPerRecipient = phones.map((phone) => {
      const entry = entryByPhone.get(phone);
      return renderSmsTemplate(body, {
        ...baseVars,
        student_name: entry?.studentName,
        parent_name: entry?.parentName,
        class_name: entry?.className,
      });
    });
    const personalized = hasSmsTokens(body);
    const uniqueBodies = new Set(renderedPerRecipient);
    const perRecipient = personalized && uniqueBodies.size > 1;

    const response = await fetch("/api/sms/", {
      method: phones.length === 1 ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        phones.length === 1
          ? { phone: phones[0], message: renderedPerRecipient[0] ?? body, schoolId: user!.school_id }
          : {
              phones,
              // Every household differs only when the template actually named
              // a pupil; otherwise one shared body is cheaper and identical.
              message: perRecipient ? body : (renderedPerRecipient[0] ?? body),
              ...(perRecipient ? { messages: renderedPerRecipient } : {}),
              schoolId: user!.school_id,
            },
      ),
    });
    const result = await response.json();
    const resultData = result?.data || {};
    const smsStatus = resultData.status;
    const sentCount =
      typeof resultData.totalSent === "number" ? resultData.totalSent : smsStatus === "sent" ? phones.length : 0;
    const failedCount =
      typeof resultData.totalFailed === "number" ? resultData.totalFailed : Math.max(0, phones.length - sentCount);
    return {
      success: sentCount > 0,
      totalSent: sentCount,
      totalFailed: failedCount,
      via: "sms" as const,
      result,
    };
  };

  const fetchMessagesData = useCallback(async () => {
    if (!user?.school_id) return;
    try {
      if (isDemo && school?.id) {
        setClasses(DEMO_CLASSES.filter((c) => c.school_id === school.id).map((c) => ({ id: c.id, name: c.name })));
        setMessages(
          DEMO_MESSAGES.filter((m) => m.school_id === school.id).map((m) => ({
            id: m.id,
            message: m.message,
            recipient_type: m.recipient_type,
            status: m.status,
            created_at: m.sent_at,
          })),
        );
        return;
      }
      const [classesRes, messagesRes] = await Promise.all([
        supabase.from("classes").select("id, name").eq("school_id", user.school_id),
        supabase
          .from("messages")
          .select("*")
          .eq("school_id", user.school_id)
          .order("created_at", { ascending: false })
          .limit(messageLimit),
      ]);
      if (classesRes.data) setClasses(classesRes.data);
      if (messagesRes.data) setMessages(messagesRes.data);
    } catch (err) {
      // Swallowed this used to leave messages as [], and the panel then rendered
      // "No messages sent yet -- send your first message to get started". A
      // secretary whose fetch failed was told they had never sent a message and
      // prompted to send one: a duplicate, billable SMS to every parent.
      logger.error("Error:", err);
      setMessages([]);
      setMessageLoadError("Could not load message history. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [user?.school_id, school?.id, isDemo, messageLimit]);

  const fetchBulkData = useCallback(async () => {
    if (!school?.id || bulkDataLoadedForSchool.current === school.id) return;
    try {
      const [classesRes, studentsRes, templatesRes] = await Promise.all([
        supabase.from("classes").select("id, name").eq("school_id", school.id).order("name"),
        supabase
          .from("students")
          .select("id, first_name, last_name, parent_phone, class_id, opening_balance, classes(name)")
          .eq("school_id", school.id)
          .eq("status", "active"),
        supabase.from("sms_templates").select("*").eq("school_id", school.id).eq("is_active", true),
      ]);
      if (classesRes.data) setClasses(classesRes.data);
      if (studentsRes.data) setAllStudents(studentsRes.data as unknown as typeof allStudents);
      if (templatesRes.data) setTemplates(templatesRes.data);
      if (!classesRes.error && !studentsRes.error && !templatesRes.error) {
        bulkDataLoadedForSchool.current = school.id;
      }
    } catch (err) {
      logger.error("Error:", err);
    } finally {
      setBulkLoading(false);
    }
  }, [school?.id]);

  const fetchNotices = useCallback(async () => {
    if (!school?.id) return;
    try {
      if (isDemo) {
        setNotices(
          DEMO_NOTICES.filter((n) => n.school_id === school.id).map((n) => {
            const author = DEMO_STAFF.find((s) => s.id === n.created_by);
            const lowerTitle = n.title.toLowerCase();
            let category = "General";
            if (lowerTitle.includes("fee")) category = "Finance";
            else if (lowerTitle.includes("uneb") || lowerTitle.includes("term")) category = "Academic";
            else if (lowerTitle.includes("sport")) category = "Sports";
            return {
              id: n.id,
              title: n.title,
              content: n.content,
              category,
              priority: n.priority === "urgent" ? "high" : n.priority,
              created_by: n.created_by,
              created_at: n.created_at,
              expires_at: n.expires_at,
              users: author ? { full_name: author.full_name } : undefined,
              acknowledged_by: [],
            };
          }),
        );
        noticesLoadedForSchool.current = school.id;
        return;
      }
      const { data, error } = await supabase
        .from("notices")
        .select("*, users(full_name)")
        .eq("school_id", school.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      setNotices(data || []);
      noticesLoadedForSchool.current = school.id;
    } catch (err) {
      logger.error("Error:", err);
    } finally {
      setNoticesLoading(false);
    }
  }, [school?.id, isDemo]);

  const fetchTemplates = useCallback(async () => {
    if (!school?.id) return;
    const { data } = await supabase.from("sms_templates").select("*").eq("school_id", school.id).order("name");
    setTemplates(data || []);
  }, [school?.id]);

  const fetchParentInbox = useCallback(async () => {
    if (!school?.id) return;
    setParentInboxLoading(true);
    const { data } = await withTimeout(
      supabase
        .from("parent_messages")
        .select("id, parent_id, school_id, student_id, subject, body, sender_role, created_at, is_read")
        .eq("school_id", school.id)
        .order("created_at", { ascending: true }),
      12000,
      timeoutFallback(),
    );
    const rows = (data || []) as any[];
    setParentInboxMessages(rows);
    setParentInboxLoading(false);
    const unreadIds = rows.filter((m: any) => m.sender_role === "parent" && !m.is_read).map((m: any) => m.id);
    if (unreadIds.length > 0 && school?.id) {
      await withTimeout(
        supabase.from("parent_messages").update({ is_read: true }).in("id", unreadIds),
        12000,
        timeoutFallback(),
      );
    }
  }, [school?.id]);

  useEffect(() => {
    if (user?.school_id && activeTab === "messages") fetchMessagesData();
    // The single-message form needs the pupils too: for the name search and the
    // parent counts on a class send.
    if (activeTab === "bulk-sms" || activeTab === "messages") fetchBulkData();
    if (activeTab === "templates") fetchTemplates();
    if (activeTab === "notices" && noticesLoadedForSchool.current !== school?.id) fetchNotices();
    if (activeTab === "parent-inbox") fetchParentInbox();
  }, [
    activeTab,
    user?.school_id,
    school?.id,
    fetchMessagesData,
    fetchBulkData,
    fetchNotices,
    fetchTemplates,
    fetchParentInbox,
  ]);

  useEffect(() => {
    async function loadAbsencePreview() {
      if (!school?.id) return;
      const absenceTrigger = triggers.find((t) => t.event_type === "student_absent");
      const threshold = absenceTrigger?.threshold_days || 3;
      setAbsencePreview((current) => ({ ...current, threshold }));
      try {
        const { data: students } = await supabase
          .from("students")
          .select("id, first_name, last_name, parent_phone")
          .eq("school_id", school.id)
          .eq("status", "active");
        const studentIds = (students || []).map((s) => s.id);
        const { data: attendance } =
          studentIds.length === 0
            ? { data: [] }
            : await supabase
                .from("attendance")
                .select("student_id, date, status")
                .in("student_id", studentIds)
                .gte("date", new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0])
                .order("date", { ascending: false });
        const alerts = detectConsecutiveAbsenceAlerts({
          students: students || [],
          attendance: attendance || [],
          trigger: { threshold_days: threshold, is_active: absenceTrigger?.is_active ?? true },
        });
        setAbsencePreview({ count: alerts.length, threshold });
      } catch (error) {
        logger.error("Failed to load absence preview", error);
      }
    }
    if (activeTab === "automation" && !triggersLoading) loadAbsencePreview();
  }, [activeTab, school?.id, triggers, triggersLoading]);

  useEffect(() => {
    async function loadLogs() {
      if (!school?.id) return;
      const { data, error } = await supabase
        .from("automated_message_logs")
        .select("id, trigger_id, trigger_key, record_id, recipient_id, status, sent_at, created_at, sms_triggers(name)")
        .eq("school_id", school.id)
        .order("sent_at", { ascending: false })
        .limit(10);
      if (!error) setAutomationLogs(data || []);
    }
    if (activeTab === "automation" && !triggersLoading) loadLogs();
  }, [activeTab, school?.id, triggersLoading, triggers]);

  const handleSendMessage = async () => {
    if (!message.trim() || !user?.school_id) return;
    if (message.trim().length > MAX_SMS_BODY_LENGTH) {
      toast.error(`Message is too long. Keep it under ${MAX_SMS_BODY_LENGTH} characters.`);
      return;
    }
    setSending(true);
    try {
      let phones: string[] = [];
      let entries: NotifyParentEntry[] = [];
      // joined classes may arrive as one object or an array depending on the
      // query renderer, so accept both.
      const mapRow = (s: {
        id: string;
        first_name?: string | null;
        last_name?: string | null;
        parent_name?: string | null;
        parent_phone: string | null;
        classes?:
          | { name?: string | null; stream?: string | null }
          | { name?: string | null; stream?: string | null }[]
          | null;
      }): NotifyParentEntry => {
        const joined = Array.isArray(s.classes) ? s.classes?.[0] : s.classes;
        return {
          id: s.id,
          studentName: `${s.first_name || ""} ${s.last_name || ""}`.trim(),
          parentName: s.parent_name ?? null,
          phone: s.parent_phone,
          className: joined?.stream ? `${joined.name || ""} ${joined.stream}`.trim() : joined?.name || null,
        };
      };
      if (isDemo) {
        if (messageType === "individual") {
          if (!phone.trim()) {
            toast.error("Enter a phone number");
            return;
          }
          phones = [phone];
          entries = [{ id: "typed", studentName: phone.trim(), phone: phone.trim() }];
        } else if (messageType === "class") {
          if (!selectedClass) {
            toast.error("Select a class");
            return;
          }
          const rows = DEMO_STUDENTS.filter((s) => s.class_id === selectedClass && s.status === "active");
          phones = rows.map((s) => s.parent_phone).filter(Boolean);
          entries = rows.map(mapRow);
        } else {
          const rows = DEMO_STUDENTS.filter((s) => s.school_id === school?.id && s.status === "active");
          phones = rows.map((s) => s.parent_phone).filter(Boolean);
          entries = rows.map(mapRow);
        }
      } else if (messageType === "individual") {
        if (!phone.trim()) {
          toast.error("Enter a phone number");
          return;
        }
        phones = [phone];
        entries = [{ id: "typed", studentName: phone.trim(), phone: phone.trim() }];
      } else if (messageType === "class") {
        if (!selectedClass) {
          toast.error("Select a class");
          return;
        }
        const { data: rows } = await supabase
          .from("students")
          .select("id, first_name, last_name, parent_name, parent_phone, classes(name, stream)")
          .eq("class_id", selectedClass)
          .eq("status", "active")
          .not("parent_phone", "is", null)
          .limit(200);
        phones = rows?.map((s) => s.parent_phone).filter(Boolean) || [];
        entries = (rows || []).map(mapRow);
      } else {
        const { data: rows } = await supabase
          .from("students")
          .select("id, first_name, last_name, parent_name, parent_phone, classes(name, stream)")
          .eq("school_id", user.school_id)
          .eq("status", "active")
          .not("parent_phone", "is", null)
          .limit(2000);
        phones = rows?.map((s) => s.parent_phone).filter(Boolean) || [];
        entries = (rows || []).map(mapRow);
      }
      if (phones.length === 0) {
        toast.error("No recipients found");
        return;
      }
      if (isDemo && school?.id) {
        setMessages((prev) => [
          {
            id: `demo-message-${Date.now()}`,
            message,
            recipient_type: messageType,
            status: "sent",
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
        toast.success(`Sent to ${phones.length} recipient${phones.length > 1 ? "s" : ""}`);
        setMessage("");
        setPhone("");
        setSelectedClass("");
        return;
      }
      const delivery = await deliverMessage(phones, message, entries);
      if (delivery.via === "whatsapp-manual") {
        setManualWhatsApp({
          entries,
          title: `WhatsApp ${entries.length} parent${entries.length === 1 ? "" : "s"}`,
          message: message.trim(),
        });
        await createRecord(
          () =>
            supabase.from("messages").insert({
              school_id: user.school_id,
              recipient_type: messageType,
              recipient_id: messageType === "class" ? selectedClass : null,
              phone: messageType === "individual" ? phone : null,
              message: message.trim(),
              status: "sent",
              sent_by: user.id,
              sent_at: new Date().toISOString(),
              recipient_count: entries.filter((e) => e.phone).length,
            }),
          { timeoutMs: 15000, timeoutMessage: "Message logging timed out" },
        );
        fetchMessagesData();
      } else if (delivery.success) {
        await createRecord(
          () =>
            supabase.from("messages").insert({
              school_id: user.school_id,
              recipient_type: messageType,
              recipient_id: messageType === "class" ? selectedClass : null,
              phone: messageType === "individual" ? phone : null,
              message: message.trim(),
              status: "sent",
              sent_by: user.id,
              sent_at: new Date().toISOString(),
            }),
          { timeoutMs: 15000, timeoutMessage: "Message logging timed out" },
        );
        toast.success(
          `Sent via ${delivery.via.toUpperCase()} to ${phones.length} recipient${phones.length > 1 ? "s" : ""}`,
        );
        setMessage("");
        setPhone("");
        fetchMessagesData();
      } else {
        toast.error((delivery.result as { message?: string } | undefined)?.message || "Failed to send");
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to send"));
    } finally {
      setSending(false);
    }
  };

  const handleToggleTrigger = async (id: string, currentStatus: boolean) => {
    const result = await toggleTrigger(id, !currentStatus);
    if (result.success) toast.success(`Trigger ${!currentStatus ? "activated" : "deactivated"}`);
    else toast.error("Failed to update trigger");
  };

  const handleRunTrigger = async (id: string) => {
    setRunningTriggerId(id);
    const result = await runTrigger(id);
    if (result.success) toast.success(`Trigger run complete: ${result.data?.messagesCreated || 0} message(s) created`);
    else toast.error(result.error || "Failed to run trigger");
    setRunningTriggerId(null);
  };

  const openCreateRule = () => {
    setEditingTrigger(null);
    setRuleForm({ name: "", event_type: "student_absent", threshold_days: 3, is_active: true });
    setShowRuleModal(true);
  };
  const openEditRule = (trigger: any) => {
    setEditingTrigger(trigger);
    setRuleForm({
      name: trigger.name,
      event_type: trigger.event_type,
      threshold_days: Number(trigger.threshold_days || 0),
      is_active: Boolean(trigger.is_active),
    });
    setShowRuleModal(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.name.trim()) {
      toast.error("Rule name is required");
      return;
    }
    if (Number(ruleForm.threshold_days) < 1 || Number(ruleForm.threshold_days) > 30) {
      toast.error("Threshold days must be between 1 and 30");
      return;
    }
    setSavingRule(true);
    const result = editingTrigger
      ? await updateTrigger(editingTrigger.id, {
          name: ruleForm.name.trim(),
          threshold_days: Number(ruleForm.threshold_days),
          is_active: ruleForm.is_active,
        })
      : await createTrigger({
          name: ruleForm.name.trim(),
          event_type: ruleForm.event_type,
          threshold_days: Number(ruleForm.threshold_days),
          is_active: ruleForm.is_active,
        });
    if (result.success) {
      toast.success(editingTrigger ? "Rule updated" : "Rule created");
      setShowRuleModal(false);
      setEditingTrigger(null);
    } else toast.error(result.error || "Failed to save rule");
    setSavingRule(false);
  };

  const createTemplate = async () => {
    if (!newTemplate.name || !newTemplate.message) {
      toast.error("Please fill all fields");
      return;
    }
    if (newTemplate.message.trim().length > MAX_TEMPLATE_BODY_LENGTH) {
      toast.error(`Template is too long. Keep it under ${MAX_TEMPLATE_BODY_LENGTH} characters.`);
      return;
    }
    try {
      await createRecord(
        () =>
          supabase.from("sms_templates").insert({
            school_id: school?.id,
            name: newTemplate.name.trim(),
            category: newTemplate.category,
            message: newTemplate.message.trim(),
            is_active: true,
            created_by: user?.id,
          }),
        { timeoutMs: 10000, timeoutMessage: "Template create timed out" },
      );
      toast.success("Template created");
      setShowCreateTemplate(false);
      setNewTemplate({ name: "", category: "general", message: "" });
      fetchTemplates();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to create template"));
    }
  };

  const updateTemplate = async () => {
    if (!editingTemplate) return;
    if (!editingTemplate.name.trim() || !editingTemplate.message.trim()) {
      toast.error("Template name and message are required");
      return;
    }
    try {
      await updateRecord(
        () =>
          supabase
            .from("sms_templates")
            .update({
              name: editingTemplate.name.trim(),
              category: editingTemplate.category,
              message: editingTemplate.message.trim(),
              is_active: editingTemplate.is_active,
            })
            .eq("id", editingTemplate.id),
        { timeoutMs: 10000, timeoutMessage: "Template update timed out" },
      );
      toast.success("Template updated");
      setEditingTemplate(null);
      fetchTemplates();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to update template"));
    }
  };

  const deleteTemplate = async (id: string) => {
    setPendingAction(() => async () => {
      try {
        await deleteRecord(() => supabase.from("sms_templates").delete().eq("id", id), {
          timeoutMs: 10000,
          timeoutMessage: "Template delete timed out",
        });
        toast.success("Template deleted");
        fetchTemplates();
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, "Failed to delete template"));
      }
    });
    setConfirmOpen(true);
  };

  const createDefaultTemplates = async () => {
    try {
      const existingNames = new Set(templates.map((t) => t.name));
      const templatesToCreate = DEFAULT_TEMPLATES.filter((t) => !existingNames.has(t.name)).map((t) => ({
        school_id: school?.id,
        ...t,
        is_active: true,
        created_by: user?.id,
      }));
      if (templatesToCreate.length === 0) {
        toast.success("All default templates already exist");
        return;
      }
      await createRecord(() => supabase.from("sms_templates").insert(templatesToCreate), {
        timeoutMs: 12000,
        timeoutMessage: "Default template creation timed out",
      });
      toast.success(`${templatesToCreate.length} default templates created`);
      fetchTemplates();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to create templates"));
    }
  };

  const handleBulkSend = async () => {
    if (!bulkMessage.trim() || !school?.id || !user?.id) return;
    if (bulkMessage.trim().length > MAX_SMS_BODY_LENGTH) {
      toast.error(`Message is too long. Keep it under ${MAX_SMS_BODY_LENGTH} characters.`);
      return;
    }
    setBulkSending(true);
    try {
      // The debtor list must be loaded before an outstanding-fees send can
      // proceed — without it there is no safe recipient set.
      if (audience === "outstanding_fees" && !debtorIds) {
        toast.error("Debtor list hasn't loaded yet. Wait for the count, then try again.");
        return;
      }
      const filtered = filterBulkRecipients(allStudents, audience, {
        classId: bulkSelectedClass,
        selectedIds: selectedStudents,
        debtorIds,
      });
      // Dedupe by phone but keep a row per parent so the share-link composer
      // still names each child the message concerns.
      const dedupedByPhone = Array.from(
        new Map(filtered.filter((s) => s.parent_phone).map((s) => [s.parent_phone, s])).values(),
      );
      const phones = dedupedByPhone.map((s) => s.parent_phone);
      const bulkEntries: NotifyParentEntry[] = dedupedByPhone.map((s) => ({
        id: s.id,
        studentName: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim(),
        parentName: s.parent_name ?? null,
        phone: s.parent_phone,
        className: s.classes?.name || null,
      }));
      const delivery = await deliverMessage(phones, bulkMessage.trim(), bulkEntries);
      if (delivery.via === "whatsapp-manual") {
        setManualWhatsApp({
          entries: bulkEntries,
          title: `WhatsApp ${bulkEntries.length} parents`,
          message: bulkMessage.trim(),
        });
        setShowConfirm(false);
      } else if (delivery.success) {
        await createRecord(
          () =>
            supabase.from("messages").insert({
              school_id: school.id,
              recipient_type: audience === "all" ? "all" : audience === "class" ? "class" : "bulk",
              recipient_id: audience === "class" ? bulkSelectedClass : null,
              message: bulkMessage.trim(),
              status: "sent",
              sent_by: user.id,
              sent_at: new Date().toISOString(),
              recipient_count: phones.length,
            }),
          { timeoutMs: 15000, timeoutMessage: "Bulk message logging timed out" },
        );
        toast.success(`${delivery.via.toUpperCase()} sent to ${phones.length} parent${phones.length > 1 ? "s" : ""}`);
        setBulkMessage("");
        setSelectedTemplateId("");
        setShowConfirm(false);
      } else {
        toast.error((delivery.result as { message?: string } | undefined)?.message || "Failed to send message");
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to send SMS"));
    } finally {
      setBulkSending(false);
    }
  };

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const template = templates.find((t) => t.id === templateId);
    if (template) setBulkMessage(template.message);
  };

  const toggleStudent = (studentId: string) => {
    setSelectedStudents((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId],
    );
  };

  const sendNoticeSMS = async (title: string, content: string, category: string) => {
    if (isDemo || !school?.id) {
      return { attempted: false, totalSent: 0, totalFailed: 0, channel: "sms" as const };
    }
    const staffPhones = staff.filter((s: any) => s.phone).map((s: any) => s.phone);
    const parentPhones: string[] = [];
    if (!isDemo) {
      const { data: parentStudents } = await supabase
        .from("students")
        .select("parent_phone")
        .eq("school_id", school.id)
        .eq("status", "active")
        .not("parent_phone", "is", null);
      if (parentStudents) {
        const phones = new Set(parentStudents.map((s) => s.parent_phone));
        parentPhones.push(...phones);
      }
    }
    const allPhones = [...new Set([...staffPhones, ...parentPhones])];
    if (allPhones.length === 0) {
      return { attempted: false, totalSent: 0, totalFailed: 0, channel: "sms" as const };
    }
    const smsMessage = `[${category}] ${title}: ${content.slice(0, 100)}${content.length > 100 ? "..." : ""}`;
    try {
      const delivery = await deliverMessage(allPhones, smsMessage);
      await createRecord(
        () =>
          supabase.from("messages").insert({
            school_id: school.id,
            recipient_type: "staff_and_parents",
            message: smsMessage,
            status: delivery.totalSent > 0 ? "sent" : "failed",
            sent_by: user?.id,
            sent_at: new Date().toISOString(),
            recipient_count: allPhones.length,
          }),
        { timeoutMs: 12000, timeoutMessage: "Notice SMS logging timed out" },
      );
      return {
        attempted: true,
        totalSent: delivery.totalSent,
        totalFailed: delivery.totalFailed,
        channel: delivery.via,
        success: delivery.success,
      };
    } catch (err) {
      logger.error("Failed to send notice SMS:", err);
      return {
        attempted: true,
        totalSent: 0,
        totalFailed: allPhones.length,
        channel: "sms" as const,
        success: false,
      };
    }
  };

  const handleNoticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school?.id || !user?.id) return;
    if (noticeValidationError) {
      toast.error(noticeValidationError);
      return;
    }
    const isEmergency = newNotice.category === "Emergency" || newNotice.priority === "high";
    const shouldSendSMS = newNotice.send_sms || isEmergency;
    try {
      setSendingSMS(true);
      if (isDemo) {
        const author = staff.find((member: any) => member.id === user.id);
        setNotices((prev) => [
          {
            id: `demo-notice-${Date.now()}`,
            title: newNotice.title,
            content: newNotice.content,
            category: newNotice.category,
            priority: isEmergency && newNotice.category !== "Emergency" ? "high" : newNotice.priority,
            created_by: user.id,
            created_at: new Date().toISOString(),
            expires_at: newNotice.expires_at || null,
            image_url: newNotice.image_url || undefined,
            send_sms: shouldSendSMS,
            users: { full_name: author?.full_name || user.full_name },
            acknowledged_by: [],
          },
          ...prev,
        ]);
        toast.success(
          shouldSendSMS
            ? `Notice posted and SMS sent to ${staff.filter((s: any) => s.phone).length} staff`
            : "Notice posted",
        );
        setShowNoticeModal(false);
        setNewNotice({
          title: "",
          content: "",
          category: "General",
          priority: "normal",
          expires_at: "",
          image_url: "",
          send_sms: false,
        });
        return;
      }
      await createRecord(
        () =>
          supabase.from("notices").insert({
            school_id: school.id,
            title: newNotice.title,
            content: newNotice.content,
            type: newNotice.category,
            priority: isEmergency && newNotice.category !== "Emergency" ? "high" : newNotice.priority,
            published_by: user.id,
            expiry_date: newNotice.expires_at || null,
            image_url: newNotice.image_url || null,
          }),
        { timeoutMs: 12000, timeoutMessage: "Notice creation timed out" },
      );
      const noticeDelivery = shouldSendSMS
        ? await sendNoticeSMS(newNotice.title, newNotice.content, newNotice.category)
        : null;

      if (!noticeDelivery || !noticeDelivery.attempted) {
        toast.success("Notice posted");
      } else if (noticeDelivery.success) {
        toast.success(
          `Notice posted and ${noticeDelivery.channel.toUpperCase()} sent to ${noticeDelivery.totalSent} staff`,
        );
      } else {
        toast.error(
          noticeDelivery.totalFailed > 0
            ? `Notice posted, but message delivery failed for ${noticeDelivery.totalFailed} staff.`
            : "Notice posted, but message delivery failed.",
        );
      }
      setShowNoticeModal(false);
      setNewNotice({
        title: "",
        content: "",
        category: "General",
        priority: "normal",
        expires_at: "",
        image_url: "",
        send_sms: false,
      });
      fetchNotices();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to post notice");
    } finally {
      setSendingSMS(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !school?.id) return;
    setUploadingImage(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const fileName = `${school.id}/notice-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("notices")
        .upload(fileName, file, { upsert: false, contentType: file.type, cacheControl: IMAGE_CACHE_CONTROL });
      if (error) throw error;
      const {
        data: { publicUrl },
      } = supabase.storage.from("notices").getPublicUrl(fileName);
      setNewNotice({ ...newNotice, image_url: publicUrl });
      toast.success("Image uploaded");
    } catch (err) {
      toast.error("Failed to upload image");
    } finally {
      setUploadingImage(false);
    }
  };

  const deleteNotice = async (id: string) => {
    setPendingAction(() => async () => {
      if (isDemo) {
        setNotices(notices.filter((n) => n.id !== id));
        toast.success("Notice deleted");
        return;
      }
      try {
        await deleteRecord(() => supabase.from("notices").delete().eq("id", id), {
          timeoutMs: 10000,
          timeoutMessage: "Notice delete timed out",
        });
        setNotices(notices.filter((n) => n.id !== id));
        toast.success("Notice deleted");
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to delete");
      }
    });
    setConfirmOpen(true);
  };

  const acknowledgeNotice = async (noticeId: string) => {
    if (!user?.id) return;
    if (isDemo) {
      setNotices((prev) =>
        prev.map((n) =>
          n.id === noticeId
            ? { ...n, acknowledged_by: Array.from(new Set([...(n.acknowledged_by || []), user.id])) }
            : n,
        ),
      );
      toast.success("Notice acknowledged");
      return;
    }
    try {
      await upsertRecord(
        () =>
          supabase.from("notice_acknowledgments").upsert(
            {
              notice_id: noticeId,
              user_id: user.id,
              acknowledged_at: new Date().toISOString(),
            },
            { onConflict: "notice_id,user_id" },
          ),
        { timeoutMs: 10000, timeoutMessage: "Acknowledgment timed out" },
      );
      toast.success("Notice acknowledged");
      fetchNotices();
    } catch (err: unknown) {
      if (err instanceof CrudWriteError && err.code === "42P01") {
        toast.error("Acknowledgment feature not yet configured");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Failed to acknowledge");
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Academic":
        return "school";
      case "Finance":
        return "payments";
      case "Sports":
        return "sports_soccer";
      case "Emergency":
        return "warning";
      default:
        return "campaign";
    }
  };

  const filteredMessages = messages.filter((msg) => recentTab === "all" || msg.status === recentTab);

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <PageHeader title="Communication Hub" subtitle="Manage all school communications in one place" />
        <OwlyTrigger guideId="messages" label="How do I use communication?" className="mb-4" />
        <Tabs tabs={communicationTabs} activeTab={activeTab} onChange={setActiveTab} className="mb-6" />
        <p className="-mt-3 mb-6 text-sm text-[var(--t3)]">{communicationTabHints[activeTab]}</p>

        <TabPanel activeTab={activeTab} tabId="messages">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <MessageComposer
              messageType={messageType}
              onMessageTypeChange={setMessageType}
              deliveryChannel={deliveryChannel}
              onDeliveryChannelChange={setDeliveryChannel}
              phone={phone}
              onPhoneChange={setPhone}
              selectedClass={selectedClass}
              onSelectedClassChange={setSelectedClass}
              classes={classes}
              message={message}
              onMessageChange={setMessage}
              sending={sending}
              onSend={handleSendMessage}
              recipientCount={
                messageType === "individual"
                  ? phone.trim()
                    ? 1
                    : 0
                  : messageType === "class"
                    ? selectedClass
                      ? (composerClassCounts[selectedClass] ?? 0)
                      : 0
                    : composerReachable
              }
              classRecipientCounts={composerClassCounts}
              schoolName={school?.name}
              parents={composerParents}
            />
            <MessageHistory
              recentTab={recentTab}
              onRecentTabChange={setRecentTab}
              loading={loading}
              filteredMessages={filteredMessages}
              messages={messages}
              messageLimit={messageLimit}
              onLoadMore={() => setMessageLimit((prev) => prev + 20)}
              error={messageLoadError}
              onRetry={fetchMessagesData}
            />
          </div>
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="parent-inbox" lazy>
          {isWebPushSupported() && (
            <div className="mb-4">
              <Button
                size="sm"
                variant="secondary"
                aria-label="Enable push notifications"
                onClick={() => user?.id && subscribeWebPush(user.id)}
              >
                Enable push notifications
              </Button>
            </div>
          )}
          {parentInboxLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-16 rounded-2xl bg-[var(--surface-container)] animate-pulse" />
              ))}
            </div>
          ) : parentInboxMessages.length === 0 ? (
            <p className="text-sm text-[var(--t3)]">No parent messages yet.</p>
          ) : (
            <div className="space-y-3">
              {parentInboxMessages.map((m: any) => (
                <div key={m.id} className="p-4 rounded-2xl bg-[var(--surface-container-low)]">
                  <div className="flex justify-between items-start gap-4 mb-1">
                    <p className="text-xs font-black uppercase tracking-wider text-[var(--on-surface-variant)]">
                      {m.sender_role === "parent" ? "Parent" : "School"}
                    </p>
                    <p className="text-xs text-[var(--on-surface-variant)] whitespace-nowrap">
                      {new Date(m.created_at).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  {m.subject && <p className="font-bold text-sm mb-1">{m.subject}</p>}
                  <p className="text-sm">{m.body}</p>
                </div>
              ))}
            </div>
          )}
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="bulk-sms" lazy>
          <MessageRecipients
            audience={audience}
            onAudienceChange={setAudience}
            bulkSelectedClass={bulkSelectedClass}
            onBulkSelectedClassChange={setBulkSelectedClass}
            selectedStudents={selectedStudents}
            onToggleStudent={toggleStudent}
            bulkMessage={bulkMessage}
            onBulkMessageChange={(msg) => {
              setBulkMessage(msg);
              setSelectedTemplateId("");
            }}
            selectedTemplateId={selectedTemplateId}
            onTemplateSelect={handleTemplateSelect}
            templates={templates}
            classes={classes}
            allStudents={allStudents}
            showConfirm={showConfirm}
            onShowConfirmChange={setShowConfirm}
            bulkSending={bulkSending}
            onBulkSend={handleBulkSend}
            debtorIds={debtorIds}
            debtorsLoading={debtorsLoading}
            debtorsError={debtorsError}
            onLoadDebtors={loadDebtors}
          />
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="automation" lazy>
          <MessageAutomation
            triggers={triggers}
            triggersLoading={triggersLoading}
            absencePreview={absencePreview}
            automationLogs={automationLogs}
            showRuleModal={showRuleModal}
            onShowRuleModalChange={setShowRuleModal}
            editingTrigger={editingTrigger}
            savingRule={savingRule}
            ruleForm={ruleForm}
            onRuleFormChange={setRuleForm}
            runningTriggerId={runningTriggerId}
            onToggleTrigger={handleToggleTrigger}
            onRunTrigger={handleRunTrigger}
            onOpenCreateRule={openCreateRule}
            onOpenEditRule={openEditRule}
            onSaveRule={handleSaveRule}
          />
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="templates" lazy>
          <MessageTemplates
            templates={templates}
            showCreateTemplate={showCreateTemplate}
            onShowCreateTemplateChange={setShowCreateTemplate}
            editingTemplate={editingTemplate}
            onEditingTemplateChange={setEditingTemplate}
            newTemplate={newTemplate}
            onNewTemplateChange={setNewTemplate}
            templateCategories={templateCategories}
            onCreateTemplate={createTemplate}
            onUpdateTemplate={updateTemplate}
            onDeleteTemplate={deleteTemplate}
            onCreateDefaultTemplates={createDefaultTemplates}
          />
        </TabPanel>

        <TabPanel activeTab={activeTab} tabId="notices" lazy>
          <div className="space-y-6">
            <div className="flex justify-between items-center flex-wrap gap-4">
              <div className="flex gap-2 flex-wrap">
                {noticeCategories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat === "All" ? "" : cat)}
                    className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-1.5 ${(cat === "All" && !categoryFilter) || categoryFilter === cat ? "bg-[var(--secondary)] text-white shadow-md" : "bg-[var(--surface)] text-[var(--t3)] border border-[var(--border)] hover:bg-[var(--surface-container-low)]"}`}
                  >
                    {cat !== "All" && <MaterialIcon icon={getCategoryIcon(cat)} className="text-sm" />}
                    {cat}
                  </button>
                ))}
              </div>
              <Button onClick={() => setShowNoticeModal(true)} aria-label="Post Notice">
                <MaterialIcon icon="add" /> Post Notice
              </Button>
            </div>

            {noticesLoading ? (
              <div className="space-y-3">
                <TableSkeleton rows={3} />
              </div>
            ) : notices.length === 0 ? (
              <EmptyState
                icon="campaign"
                title="No notices"
                description="Post your first notice"
                owlyQuestion="How do I post a notice to parents?"
              />
            ) : (
              <div className="space-y-4">
                {notices
                  .filter((n) => !categoryFilter || n.category === categoryFilter)
                  .map((notice) => (
                    <Card
                      key={notice.id}
                      className={`overflow-hidden ${notice.priority === "high" ? "border-l-4 border-l-red-500" : notice.category === "Emergency" ? "border-l-4 border-l-red-600 bg-red-50/30" : "border-l-4 border-l-[var(--secondary)]"}`}
                    >
                      {notice.image_url && (
                        <div className="h-48 overflow-hidden">
                          <Image
                            src={notice.image_url}
                            alt={notice.title}
                            width={1200}
                            height={384}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-5">
                        <div className="flex items-center gap-2 mb-3">
                          <span className="px-3 py-1 rounded-lg text-xs font-medium bg-[var(--surface-container-low)] text-[var(--t2)] flex items-center gap-1">
                            <MaterialIcon icon={getCategoryIcon(notice.category)} className="text-xs" />{" "}
                            {notice.category}
                          </span>
                          {notice.priority !== "normal" && (
                            <span
                              className={`px-3 py-1 rounded-lg text-xs font-medium ${notice.priority === "high" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}
                            >
                              {notice.priority} priority
                            </span>
                          )}
                          {notice.category === "Emergency" && (
                            <span className="px-3 py-1 rounded-lg text-xs font-medium bg-red-100 text-red-700 flex items-center gap-1">
                              <MaterialIcon icon="sms" className="text-xs" /> SMS Sent
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-[var(--t1)] mb-2">{notice.title}</h3>
                        <p className="text-[var(--t3)] text-sm whitespace-pre-wrap">{notice.content}</p>
                        <div className="flex items-center justify-between mt-4 pt-3 border-t border-[var(--border)]">
                          <div className="flex items-center gap-3 text-xs text-[var(--t3)]">
                            <span className="flex items-center gap-1">
                              <MaterialIcon className="text-sm">person</MaterialIcon>
                              {notice.users?.full_name || "Unknown"}
                            </span>
                            <span className="flex items-center gap-1">
                              <MaterialIcon className="text-sm">calendar_today</MaterialIcon>
                              {new Date(notice.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => acknowledgeNotice(notice.id)}
                              className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors flex items-center gap-1"
                            >
                              <MaterialIcon className="text-sm">check_circle</MaterialIcon> Acknowledge
                            </button>
                            <button
                              onClick={() => deleteNotice(notice.id)}
                              className="p-2 text-[var(--t3)] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <MaterialIcon className="text-lg">delete</MaterialIcon>
                            </button>
                          </div>
                        </div>
                      </div>
                    </Card>
                  ))}
              </div>
            )}
          </div>

          {showNoticeModal && (
            <div
              className="fixed inset-0 z-50 bg-black/40 p-3 sm:p-4 overflow-y-auto flex items-start sm:items-center justify-center"
              onClick={() => setShowNoticeModal(false)}
            >
              <div
                className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="p-6 border-b border-[var(--surface-container-high)] sticky top-0 bg-[var(--surface)] rounded-t-2xl">
                  <h2 className="text-lg font-semibold text-[var(--t1)]">Post Notice</h2>
                </div>
                <form onSubmit={handleNoticeSubmit} className="p-6 space-y-4">
                  <div>
                    <label htmlFor="notice-title" className="text-sm font-medium text-[var(--t1)] mb-2 block">
                      Title
                    </label>
                    <input
                      id="notice-title"
                      type="text"
                      value={newNotice.title}
                      onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })}
                      className="input"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="notice-category" className="text-sm font-medium text-[var(--t1)] mb-2 block">
                        Category
                      </label>
                      <select
                        id="notice-category"
                        value={newNotice.category}
                        onChange={(e) => setNewNotice({ ...newNotice, category: e.target.value })}
                        className="input"
                      >
                        <option value="General">General</option>
                        <option value="Academic">Academic</option>
                        <option value="Finance">Finance</option>
                        <option value="Sports">Sports</option>
                        <option value="Emergency">Emergency</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="notice-priority" className="text-sm font-medium text-[var(--t1)] mb-2 block">
                        Priority
                      </label>
                      <select
                        id="notice-priority"
                        value={newNotice.priority}
                        onChange={(e) => setNewNotice({ ...newNotice, priority: e.target.value })}
                        className="input"
                      >
                        <option value="normal">Normal</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="notice-content" className="text-sm font-medium text-[var(--t1)] mb-2 block">
                      Content
                    </label>
                    <textarea
                      id="notice-content"
                      value={newNotice.content}
                      onChange={(e) => setNewNotice({ ...newNotice, content: e.target.value })}
                      className="input min-h-[120px]"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-[var(--t1)] mb-2 block">Image (Optional)</label>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--surface-container-high)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--t3)] hover:bg-[var(--surface)] cursor-pointer">
                        <MaterialIcon icon="upload" className="text-lg" />
                        {uploadingImage ? "Uploading..." : "Upload Image"}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageUpload}
                          className="hidden"
                          disabled={uploadingImage}
                        />
                      </label>
                      {newNotice.image_url && (
                        <span className="text-sm text-green-600 flex items-center gap-1">
                          <MaterialIcon className="text-sm">check_circle</MaterialIcon>Image attached
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className={`p-4 rounded-xl border-2 transition-all ${newNotice.category === "Emergency" || newNotice.send_sms ? "border-red-200 bg-red-50" : "border-[var(--surface-container-high)] bg-[var(--surface)]"}`}
                  >
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newNotice.send_sms || newNotice.category === "Emergency"}
                        onChange={(e) => setNewNotice({ ...newNotice, send_sms: e.target.checked })}
                        disabled={newNotice.category === "Emergency"}
                        className="w-4 h-4 mt-0.5"
                      />
                      <div>
                        <span className="text-sm font-medium text-[var(--t1)]">Send SMS notification to all staff</span>
                        {newNotice.category === "Emergency" && (
                          <p className="text-xs text-red-600 mt-1">
                            Emergency notices automatically send SMS to all staff
                          </p>
                        )}
                      </div>
                    </label>
                  </div>
                  <div className="flex gap-3 pt-4">
                    <Button
                      type="button"
                      onClick={() => setShowNoticeModal(false)}
                      variant="secondary"
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={sendingSMS || Boolean(noticeValidationError)}
                      loading={sendingSMS}
                      className="flex-1"
                    >
                      Post Notice
                    </Button>
                  </div>
                  {noticeValidationError && <p className="text-sm text-[var(--t3)]">{noticeValidationError}</p>}
                </form>
              </div>
            </div>
          )}
        </TabPanel>

        <ConfirmDialog
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            pendingAction?.();
          }}
          title="Confirm Deletion"
          message="Are you sure you want to delete this item?"
          variant="danger"
        />

        <NotifyParentsModal
          open={!!manualWhatsApp}
          onClose={() => setManualWhatsApp(null)}
          entries={manualWhatsApp?.entries || []}
          message={manualWhatsApp?.message}
          title={manualWhatsApp?.title}
        />
      </div>
    </PageErrorBoundary>
  );
}
