"use client";

import Image from "next/image";
import OwlMascot from "@/components/brand/OwlMascot";
import { mediaUrl } from "@/lib/media-url";

interface StudentPhotoFieldProps {
  photoUrl?: string;
  firstName?: string;
  lastName?: string;
  gender?: "M" | "F";
  uploading?: boolean;
  title?: string;
  description?: string;
  onUpload: (file: File) => Promise<void> | void;
  size?: number;
  circular?: boolean;
}

export default function StudentPhotoField({
  photoUrl,
  firstName,
  lastName,
  gender = "M",
  uploading = false,
  title = "Passport Photo",
  description,
  onUpload,
  size = 56,
  circular = true,
}: StudentPhotoFieldProps) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        marginBottom: 12,
        padding: 10,
        borderRadius: 16,
        background: "var(--surface-container-low)",
        border: "1px solid var(--border)",
      }}
    >
      <label
        style={{
          width: size,
          height: circular ? size : size * 1.2,
          borderRadius: circular ? "50%" : 16,
          background: "var(--bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          border: "2px dashed var(--border)",
          cursor: "pointer",
          flexShrink: 0,
        }}
        title="Upload student passport photo"
        aria-label="Upload student passport photo"
        role="button"
      >
        <input
          type="file"
          accept="image/*"
          disabled={uploading}
          aria-label="Upload student passport photo"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            await onUpload(file);
            event.target.value = "";
          }}
          style={{ display: "none" }}
        />
        {photoUrl ? (
          <Image
            src={mediaUrl(photoUrl)}
            alt={`${firstName || "Student"} ${lastName || ""}`}
            width={size}
            height={circular ? size : size * 1.2}
            unoptimized
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(11,28,57,0.08)",
            }}
          >
            <OwlMascot size={Math.max(42, Math.round(size * 0.62))} premium ring glow />
          </div>
        )}
      </label>
      <div style={{ flex: 1 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: ".14em",
            textTransform: "uppercase",
            color: "var(--t3)",
            marginBottom: 6,
          }}
        >
          {title}
        </div>
        {description ? <p style={{ fontSize: 12, color: "var(--t3)" }}>{description}</p> : null}
        <div
          style={{
            fontSize: 12,
            color: "var(--primary)",
            marginTop: 8,
            fontWeight: 600,
          }}
        >
          {uploading
            ? "Uploading passport photo..."
            : photoUrl
              ? "Photo attached. Tap it to replace it."
              : "Optional. Tap the circle to add one."}
        </div>
      </div>
    </div>
  );
}
