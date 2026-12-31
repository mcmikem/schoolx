import { readFileSync } from "fs";
import { join } from "path";

const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("writes that the database would refuse", () => {
  it("registers a school without sending a column academic_terms does not have", () => {
    const route = read("app/api/super-admin/actions/route.ts");
    expect(route).toContain('.upsert(terms, { onConflict: "school_id,academic_year,term_number" })');
    expect(route).not.toContain("academic_year_id: academicYear.id");
  });

  it("sends complete rows when saved dorm attendance is changed", () => {
    const page = read("app/dashboard/dorm-attendance/page.tsx");
    const update = page.slice(
      page.indexOf("toUpdate.push({"),
      page.indexOf("} else {", page.indexOf("toUpdate.push({")),
    );
    for (const column of ["id:", "school_id:", "dorm_id:", "date,", "student_id:", "check_type:"]) {
      expect(update).toContain(column);
    }
  });

  it("names the school when the bell schedule is saved from the browser", () => {
    expect(read("components/timetable/SchoolDaySetupModal.tsx")).toContain(
      "rows.map((row) => ({ ...row, school_id: schoolId }))",
    );
  });

  it("reports fees that could not be copied into the new term", () => {
    const page = read("app/dashboard/term-end/page.tsx");
    expect(page).toContain("Could not copy ${fee.name}");
    expect(page).toContain("if (fee.deleted_at) continue;");
  });
});
