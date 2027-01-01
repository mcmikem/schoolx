import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LEGACY_SIGNATURE_BUCKET, PHOTO_BUCKET, SIGNATURE_BUCKET, isSignatureName } from "@/lib/media-url";

export const dynamic = "force-dynamic";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function refuse(status: 400 | 401 | 404) {
  return new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Serves one photo or signature. The file is read with the caller's own session,
 * so storage policies decide who may see it. No service key is used here.
 */
export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get("file") || "";
  const [bucket, ...segments] = file.split("/");
  const path = segments.join("/");

  if (!path || segments.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) {
    return refuse(400);
  }
  if (bucket !== PHOTO_BUCKET && bucket !== SIGNATURE_BUCKET) return refuse(400);
  if (bucket === SIGNATURE_BUCKET && !isSignatureName(path)) return refuse(400);

  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return refuse(401);

  let { data } = await supabase.storage.from(bucket).download(path);
  if (!data && bucket === SIGNATURE_BUCKET) {
    // Uploaded before signatures had their own bucket. Check the school here.
    const { data: schoolId } = await supabase.rpc("my_school_id");
    if (schoolId && path.includes(String(schoolId))) {
      const {
        data: { publicUrl },
      } = supabase.storage.from(LEGACY_SIGNATURE_BUCKET).getPublicUrl(path);
      const legacy = await fetch(publicUrl, { cache: "no-store" });
      if (legacy.ok) data = await legacy.blob();
    }
  }
  if (!data || !IMAGE_TYPES.has(data.type)) return refuse(404);

  return new NextResponse(data, {
    headers: {
      "Content-Type": data.type,
      // Never a shared cache. Replacing a photo changes `v` on its URL.
      "Cache-Control": "private, max-age=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
