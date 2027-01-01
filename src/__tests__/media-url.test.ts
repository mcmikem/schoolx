/** @jest-environment node */
import { mediaUrl } from "@/lib/media-url";

const base = "https://x.supabase.co/storage/v1/object/public";
const school = "11111111-2222-3333-4444-555555555555";
const file = (url: string) => new URL(mediaUrl(url), "http://app").searchParams.get("file");

describe("mediaUrl", () => {
  it("sends stored photo URLs through the app, keeping the version", () => {
    const url = mediaUrl(`${base}/student-photos/${school}/students/a.webp?v=12`);
    expect(url).toBe(`/api/media/?file=student-photos%2F${school}%2Fstudents%2Fa.webp&v=12`);
  });

  it("handles signed URLs and encoded names", () => {
    expect(file(`https://x.supabase.co/storage/v1/object/sign/student-photos/${school}/staff/b%20c.jpg?token=t`)).toBe(
      `student-photos/${school}/staff/b c.jpg`,
    );
  });

  it("maps both old signature names, and new ones, to the signature bucket", () => {
    for (const name of [`${school}-signature_headteacher.png`, `signature-${school}-class_teacher.jpg`]) {
      expect(file(`${base}/school-logos/${name}`)).toBe(`school-signatures/${name}`);
      expect(file(`${base}/school-signatures/${name}`)).toBe(`school-signatures/${name}`);
    }
  });

  it("leaves logos, previews and other addresses alone", () => {
    for (const url of [
      `${base}/school-logos/${school}-logo-1.png`,
      `${base}/school-logos/school-${school}-1.png`,
      "data:image/png;base64,AAAA",
      "blob:http://app/1",
      "/samples/pupil-primary.jpg",
    ]) {
      expect(mediaUrl(url)).toBe(url);
    }
    expect(mediaUrl(null)).toBe("");
    expect(mediaUrl(undefined)).toBe("");
  });

  it("gives the same answer when applied twice", () => {
    const once = mediaUrl(`${base}/student-photos/${school}/students/a.webp`);
    expect(mediaUrl(once)).toBe(once);
  });
});
