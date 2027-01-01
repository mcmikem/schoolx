/** @jest-environment node */
import { NextRequest } from "next/server";

const download = jest.fn();
const getSession = jest.fn();
const rpc = jest.fn();
const from = jest.fn((bucket: string) => ({
  download: (path: string) => download(bucket, path),
  getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files/${bucket}/${path}` } }),
}));

jest.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getSession }, rpc, storage: { from } }),
}));

import { GET } from "@/app/api/media/route";

const school = "11111111-2222-3333-4444-555555555555";
const image = { data: new Blob(["x"], { type: "image/png" }), error: null };
const missing = { data: null, error: { message: "not found" } };
const get = (file: string) => GET(new NextRequest(`http://localhost/api/media/?file=${encodeURIComponent(file)}`));

beforeEach(() => {
  jest.clearAllMocks();
  getSession.mockResolvedValue({ data: { session: { access_token: "t" } } });
  rpc.mockResolvedValue({ data: school });
  download.mockResolvedValue(image);
});

it("refuses a visitor who is not signed in without reading anything", async () => {
  getSession.mockResolvedValue({ data: { session: null } });
  const response = await get(`student-photos/${school}/students/a.png`);
  expect(response.status).toBe(401);
  expect(download).not.toHaveBeenCalled();
});

it("serves an image that storage lets the caller read, never to shared caches", async () => {
  const response = await get(`student-photos/${school}/students/a.png`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toMatch(/^private/);
  expect(response.headers.get("content-type")).toBe("image/png");
});

it("answers 404 when storage refuses", async () => {
  download.mockResolvedValue(missing);
  expect((await get(`student-photos/${school}/students/a.png`)).status).toBe(404);
});

it.each(["school-files/a.png", "student-photos/../a.png", "student-photos//a.png", "school-signatures/logo.png", ""])(
  "rejects %p",
  async (file) => {
    expect((await get(file)).status).toBe(400);
    expect(download).not.toHaveBeenCalled();
  },
);

it("finds a signature not yet moved, for the caller's own school only", async () => {
  download.mockResolvedValue(missing);
  const fetched = jest.spyOn(global, "fetch").mockImplementation(async () => {
    return new Response(new Blob(["x"], { type: "image/png" }));
  });
  expect((await get(`school-signatures/signature-${school}-headteacher.png`)).status).toBe(200);

  fetched.mockClear();
  const other = "99999999-2222-3333-4444-555555555555";
  expect((await get(`school-signatures/signature-${other}-headteacher.png`)).status).toBe(404);
  expect(fetched).not.toHaveBeenCalled();
  fetched.mockRestore();
});
