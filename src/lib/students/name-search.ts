import { searchWords } from "./registry-query";

/** Each typed word must match a name or the number, so "Sarah Nakato" finds Sarah Nakato. */
export function withStudentSearch<T>(query: T, term: string): T {
  let next: any = query;
  for (const word of searchWords(term)) {
    next = next.or(`first_name.ilike.%${word}%,last_name.ilike.%${word}%,student_number.ilike.%${word}%`);
  }
  return next;
}

export function matchesStudent(
  student: { first_name?: string | null; last_name?: string | null; student_number?: string | null },
  term: string,
): boolean {
  const text = `${student.first_name ?? ""} ${student.last_name ?? ""} ${student.student_number ?? ""}`.toLowerCase();
  return searchWords(term).every((word) => text.includes(word.toLowerCase()));
}
