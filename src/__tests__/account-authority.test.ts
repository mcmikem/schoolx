import { mayManageAccount } from "@/lib/server/account-authority";

const hats: { user_id: string; role: string }[] = [];
const admin = {
  from: () => ({ select: () => ({ in: async () => ({ data: hats, error: null }) }) }),
} as never;

const head = { id: "head", role: "headmaster" };

describe("who may change an administrator account", () => {
  beforeEach(() => {
    hats.length = 0;
  });

  it("stops a headmaster touching the school administrator", async () => {
    await expect(mayManageAccount(admin, head, { id: "a", role: "school_admin" })).resolves.toBe(false);
    hats.push({ user_id: "t", role: "school_admin" });
    await expect(mayManageAccount(admin, head, { id: "t", role: "teacher" })).resolves.toBe(false);
  });

  it("lets an administrator, including by a second hat", async () => {
    hats.push({ user_id: "head", role: "school_admin" });
    await expect(mayManageAccount(admin, head, { id: "a", role: "school_admin" })).resolves.toBe(true);
  });

  it("leaves ordinary staff manageable by the headmaster", async () => {
    await expect(mayManageAccount(admin, head, { id: "t", role: "teacher" })).resolves.toBe(true);
  });
});
