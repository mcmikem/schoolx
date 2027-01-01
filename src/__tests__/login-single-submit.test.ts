import fs from "fs";
import path from "path";

const page = fs.readFileSync(path.join(process.cwd(), "src/app/login/page.tsx"), "utf8");

describe("sign-in button", () => {
  it("sends one sign-in per tap", () => {
    // A second, native form post used to run beside the normal sign-in and
    // came back with "Authentication failed: invalid" when it lost the race.
    expect(page).not.toContain("/api/auth/login");
    expect(page).not.toMatch(/addEventListener\(\s*"click"/);
  });
});
