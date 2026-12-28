import { matchesStudent, withStudentSearch } from "@/lib/students/name-search";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const sarah = { first_name: "Sarah", last_name: "Nakato", student_number: "GH-014" };

test("a full name finds the pupil, in either order", () => {
  expect(matchesStudent(sarah, "Sarah Nakato")).toBe(true);
  expect(matchesStudent(sarah, "nakato sar")).toBe(true);
  expect(matchesStudent(sarah, "Sarah Okello")).toBe(false);
});

test("each word becomes its own condition and punctuation cannot break the filter", () => {
  const filters: string[] = [];
  const query = { or: (f: string) => (filters.push(f), query) };
  withStudentSearch(query, "Sarah, Nakato)");
  expect(filters).toEqual([
    "first_name.ilike.%Sarah%,last_name.ilike.%Sarah%,student_number.ilike.%Sarah%",
    "first_name.ilike.%Nakato%,last_name.ilike.%Nakato%,student_number.ilike.%Nakato%",
  ]);
});
