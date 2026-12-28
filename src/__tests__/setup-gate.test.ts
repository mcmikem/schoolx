/** The super admin setup must be closed on a production server by default. */
import { superAdminSetupAllowed } from "@/lib/setup-gate";

describe("superAdminSetupAllowed", () => {
  const env = process.env as Record<string, string | undefined>;
  const original = { ...env };
  afterEach(() => {
    env.NODE_ENV = original.NODE_ENV;
    env.ENABLE_SUPER_ADMIN_SETUP = original.ENABLE_SUPER_ADMIN_SETUP;
  });

  it("is closed in production unless switched on", () => {
    env.NODE_ENV = "production";
    delete env.ENABLE_SUPER_ADMIN_SETUP;
    expect(superAdminSetupAllowed()).toBe(false);
    env.ENABLE_SUPER_ADMIN_SETUP = "false";
    expect(superAdminSetupAllowed()).toBe(false);
    env.ENABLE_SUPER_ADMIN_SETUP = "true";
    expect(superAdminSetupAllowed()).toBe(true);
  });

  it("is open on a development machine", () => {
    env.NODE_ENV = "development";
    expect(superAdminSetupAllowed()).toBe(true);
  });
});
