/** @jest-environment node */
import { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST } from "@/app/api/assessment-sittings/route";

let role = "teacher";

const query: any = new Proxy(
  {},
  {
    get: (_target, key) =>
      key === "then" ? (resolve: (value: unknown) => void) => resolve({ data: [], error: null }) : () => query,
  },
);

jest.mock("@/lib/api-utils", () => ({
  ...jest.requireActual("@/lib/api-utils"),
  requireUserWithSchool: async () => ({ ok: true, context: { schoolId: "school-1", user: { id: "u1", role } } }),
  createServiceRoleClientOrThrow: () => ({ from: () => query }),
}));

const request = (path = "", method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost/api/assessment-sittings/${path}`, {
    method,
    body: body ? JSON.stringify(body) : undefined,
  });

describe("assessment sittings access", () => {
  it.each(["teacher", "class_teacher"])("lets a %s view their own school's sittings", async (value) => {
    role = value;
    expect((await GET(request())).status).toBe(200);
  });

  it("keeps another school's sittings closed to a teacher", async () => {
    role = "teacher";
    expect((await GET(request("?school_id=school-2"))).status).toBe(403);
  });

  it("does not let a teacher create, change or remove one", async () => {
    role = "teacher";
    expect((await POST(request("", "POST", { name: "x" }))).status).toBe(403);
    expect((await PATCH(request("", "PATCH", { id: "1" }))).status).toBe(403);
    expect((await DELETE(request("?id=1", "DELETE"))).status).toBe(403);
  });

  it("still refuses a parent", async () => {
    role = "parent";
    expect((await GET(request())).status).toBe(403);
  });
});
