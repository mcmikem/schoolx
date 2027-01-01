/** @jest-environment node */
import { NextRequest } from "next/server";
import { findUnusedFiles } from "@/lib/storage-cleanup";

const createClient = jest.fn();
jest.mock("@/lib/api-utils", () => ({
  ...jest.requireActual("@/lib/api-utils"),
  createServiceRoleClientOrThrow: () => createClient(),
}));

import { GET } from "@/app/api/cron/storage-cleanup/route";

const school = "s1";
const url = (path: string) => `https://x/storage/v1/object/public/student-photos/${path}?v=1`;

function fakeAdmin(rows: Record<string, string[]>, files: Record<string, string[]>, failing?: string) {
  return {
    from: (table: string) => ({
      select: (column: string) => ({
        like: () => ({
          order: () => ({
            range: async (from: number, to: number) => {
              const key = `${table}.${column}`;
              if (key === failing) return { data: null, error: { message: "down" } };
              // The server may return fewer rows than asked for.
              const end = Math.min(to + 1, from + 1);
              return { data: (rows[key] || []).slice(from, end).map((v) => ({ [column]: v })), error: null };
            },
          }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        list: async (folder: string, { offset }: { offset: number }) => ({
          data: offset ? [] : (files[folder] || []).map((name) => ({ name, id: name.includes(".") ? name : null })),
          error: null,
        }),
      }),
    },
  };
}

const files = {
  "s1/": ["staff", "students"],
  "s1/staff/": ["t.webp"],
  "s1/students/": ["a.webp", "b.webp", "old.jpg"],
};
const rows = {
  "students.photo_url": [url("s1/students/a.webp"), url("s1/students/b.webp")],
  "users.avatar_url": [url("s1/staff/t.webp")],
};

it("keeps staff photos and reads past a short page", async () => {
  expect(await findUnusedFiles(fakeAdmin(rows, files), school)).toEqual([
    { bucket: "student-photos", path: "s1/students/old.jpg" },
  ]);
});

it("reports nothing as unused when a table cannot be read", async () => {
  await expect(findUnusedFiles(fakeAdmin(rows, files, "users.avatar_url"), school)).rejects.toThrow();
});

describe("scheduled cleanup", () => {
  const before = process.env.CRON_SECRET;
  afterAll(() => {
    if (before === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = before;
  });
  const call = () => GET(new NextRequest("http://localhost/api/cron/storage-cleanup/"));

  it("refuses to run when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await call()).status).toBe(500);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("refuses a caller without the secret", async () => {
    process.env.CRON_SECRET = "expected";
    expect((await call()).status).toBe(401);
    expect(createClient).not.toHaveBeenCalled();
  });
});
