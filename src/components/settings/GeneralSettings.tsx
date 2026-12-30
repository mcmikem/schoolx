"use client";

import { schoolImageFormat } from "@/lib/school-image";
import Image from "next/image";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/Toast";
import { supabase } from "@/lib/supabase";
import { logger } from "@/lib/logger";
import { FEATURE_STAGES, FeatureStage } from "@/lib/featureStages";
import MaterialIcon from "@/components/MaterialIcon";
import SchoolColorPicker from "@/components/SchoolColorPicker";
import { withTimeout, timeoutFallback } from "@/lib/hooks/utils";
import { IMAGE_CACHE_CONTROL, withCacheBust } from "@/lib/student-photos";

interface GeneralSettingsProps {
  schoolData: {
    name: string;
    district: string;
    subcounty: string;
    phone: string;
    email: string;
  };
  setSchoolData: React.Dispatch<
    React.SetStateAction<{
      name: string;
      district: string;
      subcounty: string;
      phone: string;
      email: string;
    }>
  >;
  logoUrl: string;
  setLogoUrl: React.Dispatch<React.SetStateAction<string>>;
  uploadingLogo: boolean;
  setUploadingLogo: React.Dispatch<React.SetStateAction<boolean>>;
  storageStatus: "unknown" | "ok" | "error";
  setStorageStatus: React.Dispatch<React.SetStateAction<"unknown" | "ok" | "error">>;
  saving: boolean;
  selectedStage: FeatureStage;
  setSelectedStage: React.Dispatch<React.SetStateAction<FeatureStage>>;
  savingStage: boolean;
  refreshSchool: () => Promise<void>;
}

type SignatureType = "signature_headteacher" | "signature_class_teacher";

const stageOrder: FeatureStage[] = ["core", "academic", "finance", "full"];

export default function GeneralSettings({
  schoolData,
  setSchoolData,
  logoUrl,
  setLogoUrl,
  uploadingLogo,
  setUploadingLogo,
  storageStatus,
  setStorageStatus,
  saving,
  selectedStage,
  setSelectedStage,
  savingStage,
  refreshSchool,
}: GeneralSettingsProps) {
  const { school, user } = useAuth();
  // The database only lets school admins update the school row (RLS:
  // is_school_admin -> school_admin, headmaster, admin, super_admin). Showing
  // a teacher the editable form meant a save that the row policy refuses.
  const canEditSchool = ["school_admin", "headmaster", "admin", "super_admin"].includes(user?.role || "");
  const [primaryColor, setPrimaryColor] = useState(school?.primary_color || "#005ce6");
  const [accentColor, setAccentColor] = useState(school?.accent_color || "#f97316");

  useEffect(() => {
    if (school?.primary_color) setPrimaryColor(school.primary_color);
    if (school?.accent_color) setAccentColor(school.accent_color);
  }, [school?.primary_color, school?.accent_color]);
  const toast = useToast();

  const compressImage = async (file: File, maxWidth = 400, maxHeight = 400): Promise<File> => {
    return new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const img = new window.Image();

      img.onload = () => {
        let { width, height } = img;

        if (width > height) {
          if (width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = (width * maxHeight) / height;
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx?.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(
                new File([blob], file.name, {
                  type: schoolImageFormat(file.type).type,
                  lastModified: Date.now(),
                }),
              );
            } else {
              resolve(file);
            }
          },
          schoolImageFormat(file.type).type,
          0.8,
        );
      };

      img.src = URL.createObjectURL(file);
    });
  };

  const readApiJson = async (response: Response) => {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      const body = await response.text();
      throw new Error(
        `Expected JSON response but received ${contentType || "unknown content type"}: ${body.slice(0, 120)}`,
      );
    }
    return response.json();
  };

  const assertApiSuccess = (response: Response, result: { success?: boolean; error?: string }) => {
    if (!response.ok || !result.success) {
      const message = result.error || "Request failed";
      throw new Error(message);
    }
  };

  const testStorage = async () => {
    try {
      setStorageStatus("unknown");
      toast.info("Testing storage connection...");

      const response = await fetch("/api/storage/", { method: "GET" });
      const result = await readApiJson(response);
      assertApiSuccess(response, result);

      logger.debug("Storage check:", result);

      if (result.success) {
        if (result.exists) {
          setStorageStatus("ok");
          toast.success("Storage bucket exists!");
        } else {
          toast.info("Creating bucket...");
          const createResponse = await fetch("/api/storage/", {
            method: "POST",
          });
          const createResult = await readApiJson(createResponse);
          assertApiSuccess(createResponse, createResult);

          setStorageStatus("ok");
          toast.success("Storage bucket created!");
        }
      }
    } catch (err) {
      logger.error("Storage test exception:", err);
      setStorageStatus("error");
      const message = err instanceof Error ? err.message : "Failed to connect to storage";
      toast.error(message.includes("Authentication") ? "Session expired. Please log in again." : message);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !school?.id) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      return;
    }

    setUploadingLogo(true);
    try {
      // No storage pre-check here: the upload below already creates the bucket
      // when Supabase reports it missing, and the two extra round trips went
      // through the same starved instance as the upload itself.
      toast.info("Processing image...");
      const compressedFile = await compressImage(file);

      const fileExt = schoolImageFormat(compressedFile.type).ext;
      const fileName = `${school.id}-logo-${Date.now()}.${fileExt}`;

      logger.debug("Starting upload to bucket...");

      let uploadData = await supabase.storage.from("school-logos").upload(fileName, compressedFile, {
        upsert: true,
        contentType: compressedFile.type,
        cacheControl: IMAGE_CACHE_CONTROL,
      });

      logger.debug("Upload result:", uploadData);

      let { data, error } = uploadData;

      if (error && error.message.includes("bucket")) {
        logger.debug("Bucket not found, attempting to create...");
        await supabase.storage.createBucket("school-logos", {
          public: true,
          fileSizeLimit: 5242880,
          allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
        });

        uploadData = await supabase.storage.from("school-logos").upload(fileName, compressedFile, {
          upsert: true,
          contentType: compressedFile.type,
          cacheControl: IMAGE_CACHE_CONTROL,
        });

        data = uploadData.data;
        error = uploadData.error;
      }

      if (error) {
        logger.error("Storage error:", error);
        toast.error(`Upload failed: ${error.message}`);
        throw error;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("school-logos").getPublicUrl(fileName);

      let savedLogoUrl = publicUrl;

      try {
        const saveResponse = await fetch("/api/schools/logo/", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ logoUrl: publicUrl }),
        });
        const saveResult = await readApiJson(saveResponse);
        assertApiSuccess(saveResponse, saveResult);
        savedLogoUrl = saveResult?.data?.logo_url || publicUrl;
      } catch (apiSaveError) {
        logger.warn("Logo API save failed, falling back to direct update:", apiSaveError);
        const { error: fallbackError } = await withTimeout(
          supabase.from("schools").update({ logo_url: publicUrl }).eq("id", school.id),
          15000,
          timeoutFallback(),
        );

        if (fallbackError) {
          throw new Error("Logo uploaded but failed to save school settings");
        }

        savedLogoUrl = publicUrl;
      }

      await refreshSchool();

      setLogoUrl(savedLogoUrl);
      toast.success("Logo uploaded successfully");
    } catch (err) {
      logger.error("Logo upload error:", err);
      const message = err instanceof Error ? err.message : "Failed to upload logo";
      toast.error(message.includes("Authentication") ? "Session expired. Please log in again." : message);
    } finally {
      setUploadingLogo(false);
    }
  };

  const uploadSignature = async (file: File, type: SignatureType) => {
    if (!school?.id) return;
    setUploadingLogo(true);
    try {
      const compressedFile = await compressImage(file);
      const fileExt = "png";
      const fileName = `${school.id}-${type}.${fileExt}`;

      let uploadData = await supabase.storage.from("school-logos").upload(fileName, compressedFile, {
        upsert: true,
        contentType: compressedFile.type,
        cacheControl: IMAGE_CACHE_CONTROL,
      });

      let { data, error } = uploadData;

      if (error && error.message.includes("bucket")) {
        await supabase.storage.createBucket("school-logos", {
          public: true,
          fileSizeLimit: 1048576,
          allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
        });
        uploadData = await supabase.storage.from("school-logos").upload(fileName, compressedFile, {
          upsert: true,
          contentType: compressedFile.type,
          cacheControl: IMAGE_CACHE_CONTROL,
        });
        data = uploadData.data;
        error = uploadData.error;
      }

      if (error) throw error;

      const {
        data: { publicUrl },
      } = supabase.storage.from("school-logos").getPublicUrl(fileName);

      // The signature filename is the school id + type, so it is overwritten in
      // place — the URL has to change or the browser keeps the old signature
      // for a year.
      const versionedUrl = withCacheBust(publicUrl);

      const updateField =
        type === "signature_headteacher"
          ? { signature_headteacher_url: versionedUrl }
          : { signature_class_teacher_url: versionedUrl };

      const { error: updateError } = await supabase.from("schools").update(updateField).eq("id", school.id);

      if (updateError) throw updateError;
      await refreshSchool();
      toast.success(`${type === "signature_headteacher" ? "Head teacher" : "Class teacher"} signature uploaded`);
    } catch (err) {
      logger.error("Signature upload error:", err);
      toast.error("Failed to upload signature");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleStageChange = async (stage: FeatureStage) => {
    if (!school?.id || stage === selectedStage) return;
    try {
      const { error } = await withTimeout(
        supabase.from("schools").update({ feature_stage: stage }).eq("id", school.id),
        15000,
        timeoutFallback(),
      );
      if (error) throw error;
      setSelectedStage(stage);
      await refreshSchool();
      toast.success(`Stage updated to ${FEATURE_STAGES[stage].label}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update stage");
    }
  };

  const saveSchoolSettings = async () => {
    if (!school?.id) return;
    try {
      const { error } = await withTimeout(
        supabase
          .from("schools")
          .update({
            name: schoolData.name,
            district: schoolData.district,
            subcounty: schoolData.subcounty || null,
            phone: schoolData.phone || null,
            email: schoolData.email || null,
            primary_color: primaryColor,
            accent_color: accentColor,
          })
          .eq("id", school.id),
        15000,
        timeoutFallback(),
      );
      if (error) throw error;
      await refreshSchool();
      toast.success("Settings saved");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    }
  };

  return (
    <>
      <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 max-w-2xl">
        <h2 className="text-lg font-semibold text-[var(--t1)] mb-6">School Logo</h2>
        <div className="flex items-center gap-6 mb-6">
          <div className="w-24 h-24 rounded-xl border-2 border-dashed border-[var(--border)] flex items-center justify-center overflow-hidden bg-[var(--surface-container-low)]">
            {logoUrl ? (
              <Image src={logoUrl} alt="School Logo" width={96} height={96} className="w-full h-full object-contain" />
            ) : (
              <MaterialIcon className="text-4xl text-[var(--t4)]">school</MaterialIcon>
            )}
          </div>
          <div>
            <label className="btn btn-secondary cursor-pointer">
              <MaterialIcon icon="upload" className="text-lg" />
              {uploadingLogo ? "Uploading..." : "Upload Logo"}
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
                disabled={uploadingLogo}
              />
            </label>
            <p className="text-xs text-[var(--t3)] mt-2">PNG, JPG up to 5MB - Auto-compressed</p>
          </div>
        </div>

        {/* Report Signatures */}
        <div className="mt-8 pt-6 border-t border-[var(--border)]">
          <h2 className="text-lg font-semibold text-[var(--t1)] mb-4">Report Signatures</h2>
          <p className="text-sm text-[var(--t3)] mb-6">Add digital signatures to auto-fill on report cards</p>

          <div className="grid grid-cols-2 gap-6">
            {/* Head Teacher Signature */}
            <div>
              <p className="text-sm font-medium mb-2">Head Teacher Signature</p>
              <div className="h-20 rounded-xl border-2 border-dashed border-[var(--border)] flex items-center justify-center overflow-hidden bg-[var(--surface-container-low)]">
                {school?.signature_headteacher_url ? (
                  <Image
                    src={school.signature_headteacher_url}
                    alt="Head Teacher Signature"
                    width={150}
                    height={60}
                    className="h-full w-auto object-contain"
                  />
                ) : (
                  <MaterialIcon className="text-3xl text-[var(--t4)]">draw</MaterialIcon>
                )}
              </div>
              <label className="btn btn-secondary cursor-pointer mt-2 w-full justify-center">
                <MaterialIcon icon="upload" className="text-lg" />
                {uploadingLogo ? "Uploading..." : "Upload Signature"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadSignature(file, "signature_headteacher");
                  }}
                  className="hidden"
                  disabled={uploadingLogo}
                />
              </label>
            </div>

            {/* Class Teacher Signature */}
            <div>
              <p className="text-sm font-medium mb-2">Class Teacher Signature</p>
              <div className="h-20 rounded-xl border-2 border-dashed border-[var(--border)] flex items-center justify-center overflow-hidden bg-[var(--surface-container-low)]">
                {school?.signature_class_teacher_url ? (
                  <Image
                    src={school.signature_class_teacher_url}
                    alt="Class Teacher Signature"
                    width={150}
                    height={60}
                    className="h-full w-auto object-contain"
                  />
                ) : (
                  <MaterialIcon className="text-3xl text-[var(--t4)]">draw</MaterialIcon>
                )}
              </div>
              <label className="btn btn-secondary cursor-pointer mt-2 w-full justify-center">
                <MaterialIcon icon="upload" className="text-lg" />
                {uploadingLogo ? "Uploading..." : "Upload Signature"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadSignature(file, "signature_class_teacher");
                  }}
                  className="hidden"
                  disabled={uploadingLogo}
                />
              </label>
            </div>
          </div>
        </div>

        <h2 className="text-lg font-semibold text-[var(--t1)] mb-6">School Information</h2>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="school-name">
              School Name
            </label>
            <input
              id="school-name"
              type="text"
              value={schoolData.name}
              onChange={(e) => setSchoolData({ ...schoolData, name: e.target.value })}
              className="input"
              readOnly={!canEditSchool}
              disabled={!canEditSchool}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="district">
                District
              </label>
              <input
                id="district"
                type="text"
                value={schoolData.district}
                onChange={(e) => setSchoolData({ ...schoolData, district: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="sub-county">
                Sub-county
              </label>
              <input
                id="sub-county"
                type="text"
                value={schoolData.subcounty}
                onChange={(e) => setSchoolData({ ...schoolData, subcounty: e.target.value })}
                className="input"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="phone">
                Phone
              </label>
              <input
                id="phone"
                type="tel"
                inputMode="tel"
                value={schoolData.phone}
                onChange={(e) => setSchoolData({ ...schoolData, phone: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-[var(--t1)] mb-2 block" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={schoolData.email}
                onChange={(e) => setSchoolData({ ...schoolData, email: e.target.value })}
                className="input"
              />
            </div>
          </div>

          {/* School Colors */}
          <div className="border-t border-[var(--surface-container-high)] pt-6 mt-6">
            <h3 className="text-sm font-semibold text-[var(--t1)] mb-4">School Colors</h3>
            <p className="text-xs text-[var(--t3)] mb-4">
              Choose colors that match your school brand. These will be used throughout the app.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <SchoolColorPicker label="Primary Color" value={primaryColor} onChange={setPrimaryColor} />
              <SchoolColorPicker
                label="Accent Color"
                value={accentColor}
                presets={["#f97316", "#3b82f6", "#8b5cf6", "#ec4899", "#10b981", "#eab308"]}
                onChange={setAccentColor}
              />
            </div>
          </div>

          <div className="pt-4">
            {canEditSchool ? (
              <button onClick={saveSchoolSettings} disabled={saving} className="btn btn-primary">
                <MaterialIcon icon="save" className="text-lg" />
                {saving ? "Saving..." : "Save Changes"}
              </button>
            ) : (
              <p className="text-sm text-[var(--t3)]">
                School details are set by the head office. Ask them to change them.
              </p>
            )}
          </div>
        </div>
      </div>

      {canEditSchool && (
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 max-w-2xl mt-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--t1)]">Package stage</h2>
              <p className="text-sm text-[var(--t3)]">Disable modules that fall outside your current package.</p>
            </div>
            <span className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--green-ink)]">
              {selectedStage}
            </span>
          </div>
          <div className="grid gap-3">
            {stageOrder.map((stageKey) => {
              const stage = FEATURE_STAGES[stageKey];
              const isActive = stageKey === selectedStage;
              return (
                <button
                  key={stageKey}
                  onClick={() => handleStageChange(stageKey)}
                  disabled={savingStage || isActive}
                  className={`w-full text-left rounded-2xl border px-4 py-4 transition ${
                    isActive
                      ? "border-[var(--green)] bg-[var(--green-soft)]"
                      : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--green)]/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[var(--t1)]">{stage.label}</p>
                      <p className="text-xs text-[var(--t3)] mt-1">{stage.description}</p>
                    </div>
                    {isActive && <span className="text-xs font-semibold text-[var(--green-ink)]">Active</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
