/**
 * The printed copy goes into a pupil's hand, so what matters is what it leaves
 * out (teacher notes, the key, inputs) as much as what it carries.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import PrintPaperButton from "@/components/exam/PrintPaperButton";
import { parsePaper } from "@/lib/exam/parse-paper";
import { renderPrintablePaper } from "@/lib/exam/render-form";
import { printDocument } from "@/lib/print-window";

jest.mock("@/lib/print-window", () => ({ printDocument: jest.fn(() => true) }));
const mockAllowed = jest.fn(() => true);
jest.mock("@/lib/hooks/useModuleAccess", () => ({ useModuleAccess: () => ({ isModuleAllowed: mockAllowed }) }));

const SOURCE = `MATHEMATICS END OF TERM TEST
Class: P.7
Total marks: 99

1. Which of the following is the greatest prime number? (2 marks)
   (a) 21
   (b) 27
   (c) 29
2. A farmer has 240 oranges. He sold 3/4 of them. How many are left? (3 marks)
3. Study the diagram below and name the parts. (2 marks)
4. Name the shape in the diagram below. (1 mark)
`;

const PAGE = "data:image/jpeg;base64,cGFnZQ==";

function paper() {
  const parsed = parsePaper(SOURCE, { ocr: true, pageImages: { 1: PAGE } }).paper;
  if (!parsed) throw new Error("sample did not parse");
  parsed.questions[1].acceptedAnswers = ["SECRET-ANSWER"];
  return parsed;
}

describe("renderPrintablePaper", () => {
  const { body, styles } = renderPrintablePaper(paper(), {
    schoolName: "St. Mary's <P/S>",
    title: "End of term",
    className: "P.7 Blue",
  });

  it("carries the header, questions, options, marks and answer lines", () => {
    expect(body).toContain("St. Mary's &lt;P/S&gt;");
    expect(body).toContain("<h1>End of term</h1>");
    expect(body).toContain("P.7 Blue");
    expect(body).toContain("A farmer has 240 oranges");
    expect(body).toContain("<strong>c.</strong> 29");
    expect(body).toContain("[3 marks]");
    expect(body).toContain('<div class="lines"');
  });

  it("leaves out everything meant for the teacher", () => {
    expect(body).not.toMatch(/marked automatically|needs a teacher|need checking|read from a scan|do not add up/i);
    expect(body).not.toMatch(/confidence|marking-key|SECRET-ANSWER/);
    expect(body).not.toMatch(/<(input|textarea|script|details)\b/);
  });

  it("prints a shared original page once, on its own sheet at the end", () => {
    expect(body.split(PAGE)).toHaveLength(2);
    expect(body.indexOf(PAGE)).toBeGreaterThan(body.lastIndexOf('<section class="q">'));
    expect(body.match(/Look at Picture 1 at the end/g)).toHaveLength(2);
    expect(styles).toMatch(/\.sheet \{[^}]*break-before: page/);
    expect(styles).toMatch(/\.q \{[^}]*break-inside: avoid/);
  });

  it("gives up ruled lines to make room for figures", () => {
    const illustrated = paper();
    illustrated.questions[1].marks = 20;
    illustrated.questions[1].diagrams = [1, 2].map((n) => ({
      page: 1,
      label: `figure ${n} on page 1`,
      imageDataUri: PAGE,
      imageKind: "crop" as const,
    }));
    const printed = renderPrintablePaper(illustrated).body.split('<section class="q">')[2];
    expect(printed.match(/<div><\/div>/g)).toHaveLength(14);
    expect(printed.match(/max-height:45mm/g)).toHaveLength(2);
  });

  it("gives each part of a task its own lines", () => {
    const essay = paper();
    essay.questions[1].subTasks = [
      { label: "a", text: "Explain the first part." },
      { label: "b", text: "Explain the second part." },
    ];
    const printed = renderPrintablePaper(essay).body;
    expect(printed).toContain("2(a)");
    expect(printed.match(/class="part"/g)).toHaveLength(2);
  });
});

describe("PrintPaperButton", () => {
  it("offers the Documents pack instead when the school does not have it", () => {
    mockAllowed.mockReturnValueOnce(false);
    render(<PrintPaperButton paper={paper()} />);
    expect(screen.getByRole("link", { name: /Documents pack/ })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says on paper when a question's picture is missing", () => {
    const broken = paper();
    broken.questions[0].diagrams = [{ page: 1, label: "figure", imageDataUri: "", imageKind: "crop" }];
    expect(renderPrintablePaper(broken).body).toContain("picture for this question is missing");
  });

  it("sends the pupil copy to the print window", () => {
    render(<PrintPaperButton paper={paper()} schoolName="Hill School" title="Holiday work" className="P.7" />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save as PDF" }));
    expect(printDocument).toHaveBeenCalledWith(
      "Holiday work - P.7",
      expect.stringContaining("Hill School"),
      expect.objectContaining({ styles: expect.any(String) }),
    );
  });

  it("says so when the pop-up is blocked", () => {
    jest.mocked(printDocument).mockReturnValueOnce(false);
    render(<PrintPaperButton paper={paper()} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save as PDF" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Allow pop-ups");
  });
});
