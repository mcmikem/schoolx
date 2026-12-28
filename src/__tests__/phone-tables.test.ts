import { labelTables } from "@/components/dashboard/PhoneTables";

const table = (headings: string[], attrs = "") =>
  `<table ${attrs}><thead><tr>${headings.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody><tr>${headings
    .map((h) => `<td>${h} value</td>`)
    .join("")}</tr></tbody></table>`;

describe("labelTables", () => {
  it("copies each column heading onto its cells", () => {
    document.body.innerHTML = table(["Class", "Teacher", "Pupils"]);
    labelTables(document.body);
    expect(document.querySelector("table")).toHaveAttribute("data-stack");
    expect(Array.from(document.querySelectorAll("td"), (td) => td.getAttribute("data-label"))).toEqual([
      "Class",
      "Teacher",
      "Pupils",
    ]);
  });

  it("leaves week grids, two column tables and opted out tables alone", () => {
    document.body.innerHTML =
      table(["Time", "Mon", "Tue", "Wed"]) + table(["Item", "Total"]) + table(["A", "B", "C"], "data-keep-table");
    labelTables(document.body);
    expect(document.querySelectorAll("[data-stack]")).toHaveLength(0);
  });

  it("leaves icon names out of the labels", () => {
    document.body.innerHTML = table(['Class<span class="material-symbols-outlined">swap_vert</span>', "B", "C"]);
    labelTables(document.body);
    expect(document.querySelector("td")).toHaveAttribute("data-label", "Class");
  });

  it("does not reveal a table the page hides on phones", () => {
    document.body.innerHTML = table(["A", "B", "C"], 'class="hidden sm:table"');
    labelTables(document.body);
    expect(document.querySelector("table")).not.toHaveAttribute("data-stack");
  });
});
