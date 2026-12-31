"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/Toast";
import MaterialIcon from "@/components/MaterialIcon";
import OwlMascot from "@/components/brand/OwlMascot";
import { Button } from "@/components/ui";
import { logger } from "@/lib/logger";
import { getErrorMessage } from "@/lib/validation";
import { loadSchoolSetting, saveSchoolSetting } from "@/lib/school-settings";
import Image from "next/image";
import { schoolImageFormat } from "@/lib/school-image";
import { withTimeout, timeoutFallback, storageTimeoutFallback } from "@/lib/hooks/utils";
import { IMAGE_CACHE_CONTROL, withCacheBust } from "@/lib/student-photos";

interface Props {
  onComplete?: () => void;
}

const OPTIONAL_STEPS = [
  {
    key: "sms_automation",
    title: "SMS Automation",
    icon: "sync_alt",
    desc: "Auto-send fee reminders, absence alerts, and more",
  },
  { key: "import_students", title: "Import Students", icon: "group_add", desc: "Bulk upload students from a CSV file" },
  { key: "signatures", title: "Signatures", icon: "signature", desc: "Upload headteacher & class teacher signatures" },
  { key: "dormitories", title: "Dormitories", icon: "hotel", desc: "Set up boarding dormitories" },
  { key: "houses", title: "Competition Houses", icon: "flag", desc: "Set up sports houses with colors" },
];

const OPTIONAL_SETUP_STATUS_KEY = "optional_setup_status";
type OptionalStatusMap = Record<string, "completed" | "skipped">;

export default function PostOnboardingSetup({ onComplete }: Props) {
  const { school, isDemo, refreshSchool } = useAuth();
  const toast = useToast();
  // Start closed: the persisted completion status loads async, and rendering
  // open immediately flashes all 5 steps as "remaining" on every sign-in —
  // even for fully configured schools. We open only once the load proves
  // there is still work left (see checkCompletedItems below).
  const [isOpen, setIsOpen] = useState(false);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  // Auto-resolve runs once per mount: never nag when everything is done (or
  // when status can't be verified, e.g. offline). Later user-driven
  // completions must NOT trigger it — the in-session "All Done!" screen
  // owns that moment.
  const autoResolvedRef = useRef(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(OPTIONAL_STEPS[0]?.key ?? null);
  const [completed, setCompleted] = useState<string[]>([]);
  const [optionalStatus, setOptionalStatus] = useState<OptionalStatusMap>({});
  const [loading, setLoading] = useState(false);
  const [uploadingSignature, setUploadingSignature] = useState(false);

  const [smsAutomations, setSmsAutomations] = useState([
    { event_type: "fee_overdue", message_template: "", is_active: false, name: "Send fee reminder" },
    { event_type: "absentee_alert", message_template: "", is_active: false, name: "Alert on absence" },
    { event_type: "payment_confirmation", message_template: "", is_active: false, name: "Payment confirmation" },
    { event_type: "report_card_ready", message_template: "", is_active: false, name: "Report card ready" },
    { event_type: "exam_results", message_template: "", is_active: false, name: "Exam result published" },
  ]);

  const [signatures, setSignatures] = useState<{
    headteacher: File | null;
    class_teacher: File | null;
    headteacherPreview: string;
    classTeacherPreview: string;
  }>({
    headteacher: null,
    class_teacher: null,
    headteacherPreview: "",
    classTeacherPreview: "",
  });

  const [importState, setImportState] = useState<{
    step: "upload" | "preview" | "importing" | "complete";
    rows: Record<string, string>[];
    errors: string[];
    success: number;
    failed: number;
  }>({ step: "upload", rows: [], errors: [], success: 0, failed: 0 });

  const [dormConfig, setDormConfig] = useState({
    hasBoarding: false,
    dormCount: 1,
    dormitories: [{ name: "", type: "boys" as "boys" | "girls", capacity: 40 }],
  });

  const [houseConfig, setHouseConfig] = useState({
    hasHouses: false,
    houseCount: 1,
    houses: [{ name: "", color: "#3b82f6" }] as { name: string; color: string }[],
  });

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // PapaParse handles quoted commas ("Doe, Jr."), CRLF and stray spaces —
    // the previous naive split(",") silently shredded such rows.
    import("papaparse")
      .then(({ default: Papa }) => {
        Papa.parse<Record<string, string>>(file, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (h: string) => h.trim().toLowerCase(),
          complete: (results) => {
            const rows = (results.data || []).filter((r) =>
              Object.values(r).some((v) => String(v ?? "").trim() !== ""),
            );
            if (rows.length === 0) {
              toast.error("CSV must have a header row and at least one student");
              return;
            }
            setImportState({ ...importState, step: "preview", rows });
          },
          error: () => {
            toast.error("Could not read that CSV. Check the file and try again.");
          },
        });
      })
      .catch(() => {
        toast.error("Could not load the CSV reader. Check your connection and try again.");
      });
  };

  const handleRunImport = async () => {
    if (!school?.id) return;
    setImportState((prev) => ({ ...prev, step: "importing", errors: [] }));
    try {
      const res = await fetch("/api/import/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ students: importState.rows, schoolId: school.id }),
      });
      const result = await res.json();
      setImportState((prev) => ({
        ...prev,
        step: "complete",
        errors: result.errors || [],
        success: result.success || 0,
        failed: result.failed || 0,
      }));
      if (result.success > 0) await markComplete("import_students");
    } catch {
      toast.error("Import failed. Check your connection and try again.");
      setImportState((prev) => ({ ...prev, step: "upload" }));
    }
  };

  const downloadCsvTemplate = () => {
    const csv =
      "first_name,last_name,gender,class_name,parent_name,parent_phone\nJane,Doe,F,P.1,Parent Name,0700000000\nJohn,Smith,M,S.1,Guardian Name,0700000001";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "student_import_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const checkCompletedItems = useCallback(async () => {
    if (!school?.id) return;
    const resolveAutoShow = (allDone: string[] | null) => {
      if (autoResolvedRef.current) return;
      autoResolvedRef.current = true;
      if (allDone === null) {
        // Status unverifiable (offline/error) — fail closed, don't nag.
        onCompleteRef.current?.();
        return;
      }
      const remaining = OPTIONAL_STEPS.filter((s) => !allDone.includes(s.key));
      if (remaining.length === 0) {
        // Fully configured — unmount without ever opening.
        onCompleteRef.current?.();
      } else {
        setIsOpen(true);
      }
    };
    try {
      const [checklistResponse, statusMap] = await Promise.all([
        withTimeout(
          supabase.from("setup_checklist").select("item_key, is_completed").eq("school_id", school.id),
          10000,
          timeoutFallback(),
        ),
        loadSchoolSetting<OptionalStatusMap>(school.id, OPTIONAL_SETUP_STATUS_KEY, {}),
      ]);
      const data: { item_key: string; is_completed: boolean }[] | null = checklistResponse.data;

      const checklistCompleted = (data || []).filter((i) => i.is_completed).map((i) => i.item_key);
      const persistedDone = Object.keys(statusMap || {}).filter(
        (k) => statusMap[k] === "completed" || statusMap[k] === "skipped",
      );

      setOptionalStatus(statusMap || {});
      const allDone = Array.from(new Set([...checklistCompleted, ...persistedDone]));
      setCompleted(allDone);
      resolveAutoShow(allDone);
      if (school.signature_headteacher_url || school.signature_class_teacher_url) {
        setSignatures((prev) => ({
          ...prev,
          headteacherPreview: school.signature_headteacher_url || prev.headteacherPreview,
          classTeacherPreview: school.signature_class_teacher_url || prev.classTeacherPreview,
        }));
      }
    } catch {
      logger.warn("Failed to load completed checklist items");
      resolveAutoShow(null);
    } finally {
      setStatusLoaded(true);
    }
  }, [school?.id, school?.signature_headteacher_url, school?.signature_class_teacher_url]);

  useEffect(() => {
    checkCompletedItems();
  }, [checkCompletedItems]);

  const markComplete = useCallback(
    async (key: string) => {
      if (!school?.id) return;
      try {
        const { error } = await withTimeout(
          supabase.from("setup_checklist").upsert(
            {
              school_id: school.id,
              item_key: key,
              item_label: OPTIONAL_STEPS.find((s) => s.key === key)?.title ?? key,
              is_completed: true,
              completed_at: new Date().toISOString(),
            },
            { onConflict: "school_id,item_key" },
          ),
          15000,
          timeoutFallback(),
        );
        if (error) throw error;
        const nextStatus: OptionalStatusMap = { ...optionalStatus, [key]: "completed" };
        await saveSchoolSetting(school.id, OPTIONAL_SETUP_STATUS_KEY, nextStatus);
        setOptionalStatus(nextStatus);
        setCompleted((prev) => Array.from(new Set([...prev, key])));
        toast.success(`${OPTIONAL_STEPS.find((s) => s.key === key)?.title} marked complete!`);
      } catch (err) {
        logger.warn("markComplete failed:", getErrorMessage(err));
        toast.error("Failed to save progress. Please try again.");
      }
    },
    [optionalStatus, school?.id, toast],
  );

  const markSkipped = useCallback(
    async (key: string) => {
      if (!school?.id) return;
      try {
        const nextStatus: OptionalStatusMap = { ...optionalStatus, [key]: "skipped" };
        await saveSchoolSetting(school.id, OPTIONAL_SETUP_STATUS_KEY, nextStatus);
        setOptionalStatus(nextStatus);
        setCompleted((prev) => Array.from(new Set([...prev, key])));
        toast.info(`${OPTIONAL_STEPS.find((s) => s.key === key)?.title} skipped for now.`);
      } catch (err) {
        logger.warn("markSkipped failed:", getErrorMessage(err));
        toast.error("Failed to save. Please try again.");
      }
    },
    [optionalStatus, school?.id, toast],
  );

  const saveSmsAutomations = async () => {
    if (!school?.id) return;
    setLoading(true);
    try {
      const active = smsAutomations.filter((a) => a.is_active);
      if (isDemo && active.length > 0) {
        toast.info("Demo mode: SMS automation settings saved locally.");
        await markComplete("sms_automation");
        setLoading(false);
        return;
      }
      if (active.length > 0) {
        const { error: delError } = await withTimeout(
          supabase
            .from("sms_triggers")
            .delete()
            .eq("school_id", school.id)
            .in(
              "event_type",
              active.map((a) => a.event_type),
            ),
          15000,
          timeoutFallback(),
        );
        if (delError) logger.warn("SMS trigger cleanup:", delError);

        const rows = active.map((a) => ({
          school_id: school.id,
          name: a.name,
          event_type: a.event_type,
          message_template: a.message_template || null,
          is_active: true,
        }));
        const { error } = await withTimeout(supabase.from("sms_triggers").insert(rows), 15000, timeoutFallback());
        if (error) throw error;
      }
      await markComplete("sms_automation");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to save SMS automations"));
    } finally {
      setLoading(false);
    }
  };

  const compressImage = (file: File, maxW = 400, maxH = 400, quality = 0.8): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new window.Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.width,
          h = img.height;
        if (w > maxW) {
          h = (h * maxW) / w;
          w = maxW;
        }
        if (h > maxH) {
          w = (w * maxH) / h;
          h = maxH;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not available"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Compression failed"))),
          schoolImageFormat(file.type).type,
          quality,
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Failed to load image"));
      };
      img.src = url;
    });
  };

  const uploadSignatureToStorage = async (
    file: File,
    type: "headteacher" | "class_teacher",
  ): Promise<string | null> => {
    if (!school?.id) return null;
    try {
      const compressed = await compressImage(file);
      const filePath = `signature-${school.id}-${type}.${schoolImageFormat(compressed.type).ext}`;
      let { error: uploadError } = await withTimeout(
        supabase.storage.from("school-logos").upload(filePath, compressed, {
          contentType: compressed.type,
          upsert: true,
          cacheControl: IMAGE_CACHE_CONTROL,
        }),
        30000,
        storageTimeoutFallback(),
      );
      if (uploadError && (uploadError as { message?: string }).message?.includes("bucket")) {
        await supabase.storage.createBucket("school-logos", {
          public: true,
          fileSizeLimit: 5242880,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
        });
        const retry = await withTimeout(
          supabase.storage.from("school-logos").upload(filePath, compressed, {
            contentType: compressed.type,
            upsert: true,
            cacheControl: IMAGE_CACHE_CONTROL,
          }),
          30000,
          storageTimeoutFallback(),
        );
        if (retry.error) throw retry.error;
      } else if (uploadError) {
        throw uploadError;
      }
      const { data: urlData } = supabase.storage.from("school-logos").getPublicUrl(filePath);
      // Stable path overwritten in place — version the URL so a long-lived
      // cached copy cannot show yesterday's signature.
      return urlData?.publicUrl ? withCacheBust(urlData.publicUrl) : null;
    } catch (err) {
      logger.error("Signature upload failed:", err);
      return null;
    }
  };

  const saveSignatures = async () => {
    if (!school?.id) return;
    if (isDemo) {
      await markComplete("signatures");
      toast.info("Demo mode: Signatures saved locally.");
      return;
    }
    setUploadingSignature(true);
    try {
      let headteacherUrl = "";
      let classTeacherUrl = "";
      const uploadFailed: string[] = [];

      if (signatures.headteacher) {
        const url = await uploadSignatureToStorage(signatures.headteacher, "headteacher");
        if (url) headteacherUrl = url;
        else uploadFailed.push("Headteacher");
      }
      if (signatures.class_teacher) {
        const url = await uploadSignatureToStorage(signatures.class_teacher, "class_teacher");
        if (url) classTeacherUrl = url;
        else uploadFailed.push("Class teacher");
      }

      const updateData: Record<string, string> = {};
      if (headteacherUrl) updateData.signature_headteacher_url = headteacherUrl;
      if (classTeacherUrl) updateData.signature_class_teacher_url = classTeacherUrl;

      if (Object.keys(updateData).length > 0) {
        const { error } = await withTimeout(
          supabase.from("schools").update(updateData).eq("id", school.id),
          15000,
          timeoutFallback(),
        );
        if (error) throw error;
        if (refreshSchool) await refreshSchool();
      }

      if (uploadFailed.length > 0) {
        toast.warning(
          `Could not upload ${uploadFailed.join(" and ")} signature${
            uploadFailed.length > 1 ? "s" : ""
          }. The saved ones were applied. Please retry the failed uploads.`,
        );
      } else if (Object.keys(updateData).length > 0) {
        toast.success("Signatures saved successfully");
      } else {
        toast.warning("No signature changes were applied.");
      }
      await markComplete("signatures");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to save signatures"));
    } finally {
      setUploadingSignature(false);
    }
  };

  const saveDormitories = async () => {
    if (!school?.id) return;
    setLoading(true);
    try {
      if (dormConfig.hasBoarding && !isDemo) {
        const dormsData = dormConfig.dormitories
          .filter((d) => d.name.trim())
          .map((d) => ({
            school_id: school.id,
            name: d.name.trim(),
            type: d.type,
            capacity: d.capacity,
          }));
        if (dormsData.length > 0) {
          const { error: dormsError } = await withTimeout(
            supabase.from("dorms").insert(dormsData),
            15000,
            timeoutFallback(),
          );
          if (dormsError) {
            logger.warn("Dorms insert failed:", dormsError);
            toast.error(dormsError.message || "Failed to save dormitories. Check console for details.");
            setLoading(false);
            return;
          }
        }
      }
      await markComplete("dormitories");
      toast.success("Dormitories saved");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to save dormitories"));
    } finally {
      setLoading(false);
    }
  };

  const saveHouses = async () => {
    if (!school?.id) return;
    setLoading(true);
    try {
      if (houseConfig.hasHouses && !isDemo) {
        const housesData = houseConfig.houses
          .filter((h) => h.name.trim())
          .map((h) => ({
            school_id: school.id,
            name: h.name.trim(),
            color: h.color || null,
          }));
        if (housesData.length > 0) {
          const { error: housesError } = await withTimeout(
            supabase.from("houses").insert(housesData),
            15000,
            timeoutFallback(),
          );
          if (housesError) {
            logger.warn("Houses insert failed:", housesError);
            toast.error(housesError.message || "Failed to save houses. Check console for details.");
            setLoading(false);
            return;
          }
        }
      }
      await markComplete("houses");
      toast.success("Competition houses saved");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Failed to save houses"));
    } finally {
      setLoading(false);
    }
  };

  if (!school || !statusLoaded) return null;

  const incompleteSteps = OPTIONAL_STEPS.filter((s) => !completed.includes(s.key));
  const progress =
    OPTIONAL_STEPS.length > 0
      ? Math.round(((OPTIONAL_STEPS.length - incompleteSteps.length) / OPTIONAL_STEPS.length) * 100)
      : 100;

  return (
    <>
      {/* Collapsed — compact floating pill */}
      {!isOpen && incompleteSteps.length > 0 && (
        <div className="fixed bottom-20 right-4 md:bottom-6 z-[85]">
          <button
            onClick={() => setIsOpen(true)}
            className="flex items-center gap-2 rounded-full border border-[#d7dfea] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--t1)] shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-xl"
          >
            <MaterialIcon icon="tune" className="text-[var(--primary)] text-base" />
            <span>Optional Setup</span>
            <span className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">
              {incompleteSteps.length}
            </span>
          </button>
        </div>
      )}

      {/* Panel — bottom sheet on mobile, right panel on md+ */}
      {isOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[85] flex flex-col rounded-t-2xl bg-[var(--surface)] shadow-2xl md:inset-x-auto md:inset-y-0 md:right-0 md:w-[360px] md:rounded-none md:max-h-full max-h-[78vh] transition-all duration-300">
          {/* Drag handle (mobile only) */}
          <div className="flex justify-center pt-2.5 pb-0 md:hidden flex-shrink-0">
            <div className="h-1 w-10 rounded-full bg-[var(--surface-container-high)]" />
          </div>

          {/* Header */}
          <div className="flex-shrink-0 flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
            <div>
              <h2 className="font-semibold text-sm text-[var(--on-surface)]">Optional Setup</h2>
              <p className="text-xs text-[var(--t3)]">
                {incompleteSteps.length === 0
                  ? "All done!"
                  : `${incompleteSteps.length} of ${OPTIONAL_STEPS.length} steps remaining`}
              </p>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-full hover:bg-[var(--surface-container)] text-[var(--t3)] hover:text-[var(--t2)]"
            >
              <MaterialIcon icon="close" className="text-lg" />
            </button>
          </div>

          {/* Progress bar */}
          <div className="h-0.5 flex-shrink-0 bg-[var(--surface-container)]">
            <div className="h-full bg-[var(--primary)] transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>

          {/* Steps */}
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]">
            {incompleteSteps.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                <OwlMascot size={56} premium ring glow animated />
                <h3 className="font-bold text-base">All Done!</h3>
                <p className="text-sm text-[var(--t3)]">Your school is fully configured.</p>
                <Button onClick={onComplete} className="w-full mt-2">
                  Go to Dashboard
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => setIsOpen(false)}>
                  Keep exploring
                </Button>
              </div>
            ) : (
              incompleteSteps.map((item) => {
                const isExpanded = expandedKey === item.key;
                return (
                  <div key={item.key}>
                    {/* Accordion header */}
                    <button
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-container-low)]"
                      onClick={() => setExpandedKey(isExpanded ? null : item.key)}
                    >
                      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[#dbe3ed] bg-[var(--surface)] shadow-sm">
                        <MaterialIcon icon={item.icon} className="text-[var(--primary)] text-base" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-[var(--on-surface)]">{item.title}</div>
                        <div className="truncate text-xs text-[var(--t3)]">{item.desc}</div>
                      </div>
                      <MaterialIcon
                        icon={isExpanded ? "expand_less" : "expand_more"}
                        className="flex-shrink-0 text-[var(--t3)]"
                      />
                    </button>

                    {/* Expanded content */}
                    {isExpanded && (
                      <div className="bg-[var(--surface-container-low)] px-4 pb-4 pt-1 space-y-3">
                        {/* SMS Automation */}
                        {item.key === "sms_automation" && (
                          <>
                            {smsAutomations.map((auto, i) => (
                              <div
                                key={auto.event_type}
                                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2"
                              >
                                <label className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-[var(--t2)]">{auto.name}</span>
                                  <input
                                    type="checkbox"
                                    checked={auto.is_active}
                                    onChange={() => {
                                      const next = [...smsAutomations];
                                      next[i].is_active = !next[i].is_active;
                                      setSmsAutomations(next);
                                    }}
                                    className="rounded"
                                  />
                                </label>
                                {auto.is_active && (
                                  <textarea
                                    value={auto.message_template}
                                    onChange={(e) => {
                                      const next = [...smsAutomations];
                                      next[i].message_template = e.target.value;
                                      setSmsAutomations(next);
                                    }}
                                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
                                    rows={2}
                                    placeholder="Optional message template..."
                                  />
                                )}
                              </div>
                            ))}
                            <Button size="sm" onClick={saveSmsAutomations} loading={loading} className="w-full">
                              Save Automation Settings
                            </Button>
                          </>
                        )}

                        {/* Student Import */}
                        {item.key === "import_students" && (
                          <>
                            {importState.step === "upload" && (
                              <div className="space-y-2">
                                <p className="text-xs text-[var(--t3)]">
                                  CSV columns: first_name, last_name, gender (M/F), class_name, parent_name,
                                  parent_phone
                                </p>
                                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border2)] bg-[var(--surface)] px-4 py-5 text-sm text-[var(--t2)] hover:border-[var(--border2)]">
                                  <MaterialIcon icon="upload_file" className="text-lg" />
                                  Choose CSV file
                                  <input type="file" accept=".csv" onChange={handleImportFile} className="hidden" />
                                </label>
                                <button
                                  type="button"
                                  onClick={downloadCsvTemplate}
                                  className="text-xs text-[var(--primary)] hover:underline"
                                >
                                  Download template CSV
                                </button>
                              </div>
                            )}
                            {importState.step === "preview" && (
                              <div className="space-y-2">
                                <p className="text-sm font-semibold text-[var(--t2)]">
                                  {importState.rows.length} students found
                                </p>
                                <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--border)] text-xs">
                                  <table className="w-full">
                                    <thead className="bg-[var(--surface-container)] text-left">
                                      <tr>
                                        <th className="px-2 py-1">Name</th>
                                        <th className="px-2 py-1">G</th>
                                        <th className="px-2 py-1">Class</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {importState.rows.slice(0, 10).map((r, i) => (
                                        <tr key={i} className="border-t border-[var(--border)]">
                                          <td className="px-2 py-1">
                                            {r.first_name} {r.last_name}
                                          </td>
                                          <td className="px-2 py-1">{r.gender}</td>
                                          <td className="px-2 py-1">{r.class_name}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                                <div className="flex gap-2">
                                  <Button size="sm" onClick={handleRunImport} className="flex-1">
                                    Import {importState.rows.length}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setImportState((p) => ({ ...p, step: "upload", rows: [] }))}
                                  >
                                    Change
                                  </Button>
                                </div>
                              </div>
                            )}
                            {importState.step === "importing" && (
                              <div className="flex items-center justify-center py-4 gap-3">
                                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border2)] border-t-[var(--primary)]" />
                                <span className="text-sm text-[var(--t2)]">Importing...</span>
                              </div>
                            )}
                            {importState.step === "complete" && (
                              <div className="space-y-2">
                                <div className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
                                  {importState.success} students added
                                </div>
                                {importState.failed > 0 && (
                                  <div className="max-h-28 overflow-y-auto rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 space-y-0.5">
                                    {importState.errors.slice(0, 10).map((e, i) => (
                                      <p key={i}>{e}</p>
                                    ))}
                                  </div>
                                )}
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    setImportState({ step: "upload", rows: [], errors: [], success: 0, failed: 0 })
                                  }
                                  className="w-full"
                                >
                                  Done
                                </Button>
                              </div>
                            )}
                          </>
                        )}

                        {/* Signatures */}
                        {item.key === "signatures" && (
                          <div className="space-y-3">
                            {(["headteacher", "class_teacher"] as const).map((type) => (
                              <div key={type}>
                                <label className="mb-1 block text-xs font-semibold text-[var(--t2)]">
                                  {type === "headteacher" ? "Headteacher" : "Class Teacher"} Signature
                                </label>
                                {(type === "headteacher"
                                  ? signatures.headteacherPreview
                                  : signatures.classTeacherPreview) && (
                                  <div className="mb-2">
                                    <Image
                                      src={
                                        type === "headteacher"
                                          ? signatures.headteacherPreview
                                          : signatures.classTeacherPreview
                                      }
                                      alt={`${type} signature preview`}
                                      width={80}
                                      height={80}
                                      unoptimized
                                      className="max-h-16 rounded border border-[var(--border)]"
                                    />
                                  </div>
                                )}
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    if (type === "headteacher") {
                                      setSignatures((s) => ({
                                        ...s,
                                        headteacher: file,
                                        headteacherPreview: URL.createObjectURL(file),
                                      }));
                                    } else {
                                      setSignatures((s) => ({
                                        ...s,
                                        class_teacher: file,
                                        classTeacherPreview: URL.createObjectURL(file),
                                      }));
                                    }
                                  }}
                                  className="w-full text-sm"
                                />
                              </div>
                            ))}
                            <Button size="sm" onClick={saveSignatures} loading={uploadingSignature} className="w-full">
                              Upload Signatures
                            </Button>
                          </div>
                        )}

                        {/* Boarding Setup */}
                        {item.key === "dormitories" && (
                          <div className="space-y-3">
                            <label className="flex items-center gap-3 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={dormConfig.hasBoarding}
                                onChange={() =>
                                  setDormConfig((prev) => ({
                                    ...prev,
                                    hasBoarding: !prev.hasBoarding,
                                  }))
                                }
                                className="h-5 w-5 rounded border-[var(--border2)] text-teal-600 focus:ring-teal-500"
                              />
                              <span className="text-sm font-semibold text-[var(--t2)]">
                                Does your school have boarding facilities?
                              </span>
                            </label>

                            {dormConfig.hasBoarding && (
                              <>
                                <div>
                                  <label className="block text-xs font-semibold text-[var(--t2)] mb-1">
                                    Number of Dormitories
                                  </label>
                                  <div className="flex items-center gap-3">
                                    <input
                                      aria-label="Number of dormitories"
                                      type="range"
                                      min={1}
                                      max={10}
                                      value={dormConfig.dormCount}
                                      onChange={(e) => {
                                        const count = Number(e.target.value);
                                        setDormConfig((prev) => ({
                                          ...prev,
                                          dormCount: count,
                                          dormitories: Array.from(
                                            { length: count },
                                            (_, i) =>
                                              prev.dormitories[i] || {
                                                name: "",
                                                type: "boys" as const,
                                                capacity: 40,
                                              },
                                          ),
                                        }));
                                      }}
                                      className="flex-1 accent-teal-600"
                                    />
                                    <span className="text-xs font-semibold text-[var(--t2)] w-5 text-center">
                                      {dormConfig.dormCount}
                                    </span>
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  {dormConfig.dormitories.slice(0, dormConfig.dormCount).map((dorm, i) => (
                                    <div key={i} className="flex items-center gap-1.5">
                                      <input
                                        placeholder={`Dorm ${i + 1} name`}
                                        value={dorm.name}
                                        onChange={(e) =>
                                          setDormConfig((prev) => {
                                            const updated = [...prev.dormitories];
                                            updated[i] = { ...updated[i], name: e.target.value };
                                            return { ...prev, dormitories: updated };
                                          })
                                        }
                                        className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--t1)] outline-none focus:border-[var(--primary)]"
                                      />
                                      <select
                                        aria-label="Dormitory type"
                                        value={dorm.type}
                                        onChange={(e) =>
                                          setDormConfig((prev) => {
                                            const updated = [...prev.dormitories];
                                            updated[i] = { ...updated[i], type: e.target.value as "boys" | "girls" };
                                            return { ...prev, dormitories: updated };
                                          })
                                        }
                                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--t1)] outline-none focus:border-[var(--primary)]"
                                      >
                                        <option value="boys">Boys</option>
                                        <option value="girls">Girls</option>
                                      </select>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        placeholder="Cap"
                                        value={dorm.capacity}
                                        onChange={(e) =>
                                          setDormConfig((prev) => {
                                            const updated = [...prev.dormitories];
                                            updated[i] = { ...updated[i], capacity: Number(e.target.value) };
                                            return { ...prev, dormitories: updated };
                                          })
                                        }
                                        className="w-14 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--t1)] outline-none focus:border-[var(--primary)]"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}

                            <Button size="sm" onClick={saveDormitories} loading={loading} className="w-full">
                              Save Dormitories
                            </Button>
                          </div>
                        )}

                        {item.key === "houses" && (
                          <div className="space-y-3">
                            <p className="text-xs text-[var(--t3)] mb-1">
                              Set up competition/sports houses. Each student can be assigned a house.
                            </p>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={houseConfig.hasHouses}
                                onChange={() =>
                                  setHouseConfig((prev) => ({
                                    ...prev,
                                    hasHouses: !prev.hasHouses,
                                  }))
                                }
                                className="h-4 w-4 rounded border-[var(--border2)] text-teal-600 focus:ring-teal-500"
                              />
                              <span className="text-xs font-semibold text-[var(--t2)]">Enable competition houses</span>
                            </label>

                            {houseConfig.hasHouses && (
                              <>
                                <div className="flex items-center gap-3">
                                  <input
                                    aria-label="Number of houses"
                                    type="range"
                                    min={1}
                                    max={8}
                                    value={houseConfig.houseCount}
                                    onChange={(e) => {
                                      const count = Number(e.target.value);
                                      setHouseConfig((prev) => ({
                                        ...prev,
                                        houseCount: count,
                                        houses: Array.from(
                                          { length: count },
                                          (_, i) =>
                                            prev.houses[i] || {
                                              name: "",
                                              color: "#3b82f6",
                                            },
                                        ),
                                      }));
                                    }}
                                    className="flex-1 accent-teal-600"
                                  />
                                  <span className="text-xs font-semibold text-[var(--t2)] w-5 text-center">
                                    {houseConfig.houseCount}
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {houseConfig.houses.slice(0, houseConfig.houseCount).map((house, i) => (
                                    <div key={i} className="flex items-center gap-1.5">
                                      <input
                                        placeholder={`House ${i + 1} name`}
                                        value={house.name}
                                        onChange={(e) =>
                                          setHouseConfig((prev) => {
                                            const updated = [...prev.houses];
                                            updated[i] = { ...updated[i], name: e.target.value };
                                            return { ...prev, houses: updated };
                                          })
                                        }
                                        className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--t1)] outline-none focus:border-[var(--primary)]"
                                      />
                                      <input
                                        aria-label="House colour"
                                        type="color"
                                        value={house.color}
                                        onChange={(e) =>
                                          setHouseConfig((prev) => {
                                            const updated = [...prev.houses];
                                            updated[i] = { ...updated[i], color: e.target.value };
                                            return { ...prev, houses: updated };
                                          })
                                        }
                                        className="h-8 w-10 rounded border border-[var(--border)] bg-[var(--surface)]"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}

                            <Button size="sm" onClick={saveHouses} loading={loading} className="w-full">
                              Save Houses
                            </Button>
                          </div>
                        )}

                        {/* Skip for now */}
                        <button
                          type="button"
                          onClick={async () => {
                            await markSkipped(item.key);
                            const remaining = incompleteSteps.filter((s) => s.key !== item.key);
                            setExpandedKey(remaining[0]?.key ?? null);
                          }}
                          className="w-full text-center text-xs text-[var(--t3)] underline-offset-2 hover:underline hover:text-[var(--t1)] py-1"
                        >
                          Skip for now
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          {incompleteSteps.length > 0 && (
            <div className="flex-shrink-0 border-t border-[var(--border)] px-4 py-3">
              <button
                type="button"
                onClick={async () => {
                  if (!school?.id) {
                    setIsOpen(false);
                    onComplete?.();
                    return;
                  }

                  const toSkip = incompleteSteps.map((s) => s.key);
                  if (toSkip.length > 0) {
                    const nextStatus: OptionalStatusMap = { ...optionalStatus };
                    toSkip.forEach((key) => {
                      nextStatus[key] = "skipped";
                    });
                    await saveSchoolSetting(school.id, OPTIONAL_SETUP_STATUS_KEY, nextStatus);
                    setOptionalStatus(nextStatus);
                    setCompleted((prev) => Array.from(new Set([...prev, ...toSkip])));
                  }

                  setIsOpen(false);
                  onComplete?.();
                }}
                className="w-full text-center text-xs text-[var(--t3)] underline-offset-2 hover:underline hover:text-[var(--t1)]"
              >
                Skip all optional setup →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Backdrop — mobile only */}
      {isOpen && <div className="fixed inset-0 z-[84] bg-black/30 md:hidden" onClick={() => setIsOpen(false)} />}
    </>
  );
}
