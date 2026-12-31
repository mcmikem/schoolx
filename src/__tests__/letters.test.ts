import { canWriteLetters, signatureFor } from "@/lib/letters/access";
import { DEFAULT_LETTERHEAD, normalizeLetterhead } from "@/lib/letters/letterhead";
import { escapeHtml, findBlanks, markupToHtml } from "@/lib/letters/markup";
import {
  effectiveLayout,
  fitsHalfPage,
  formatLetterDate,
  letterheadHtml,
  letterPreviewDocument,
  letterStyles,
  renderLetter,
  type LetterContent,
} from "@/lib/letters/render";
import { LETTER_TEMPLATES } from "@/lib/letters/templates";
import { getRequiredModuleForPath } from "@/lib/modules/catalog";
import { getNavigationForRole, getNavigationForRoles } from "@/lib/navigation";
import { printWhenReady } from "@/lib/print-window";

const school = {
  name: "St. Kizito Primary School",
  logo_url: "https://example.test/logo.png",
  primary_color: "#0a5c36",
  motto: "Work and Pray",
  address: "P.O. Box 12",
  district: "Masaka",
  phone: "0700000000",
  email: "office@example.test",
};

const letter: LetterContent = {
  date: "2026-12-31",
  recipient: "Dear Parent / Guardian,",
  title: "End of term",
  body: "Hello.",
  signatoryName: "Jane Doe",
  signatoryTitle: "Head Teacher",
};

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

describe("letter markup", () => {
  it("prints typed HTML as text", () => {
    const html = markupToHtml(
      `<script>alert(1)</script>\n\n- <img src=x onerror=alert(1)>\n\n| <b onclick='x()'> | "q" & 'a' |\n\n**<i>bold</i>**`,
    );
    const doc = parse(html);
    expect(doc.querySelector("script, img, b, i")).toBeNull();
    expect(doc.body.textContent).toContain("<script>alert(1)</script>");
    expect(doc.body.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(doc.body.textContent).toContain(`"q" & 'a'`);
    expect(doc.querySelector("strong")?.textContent).toBe("<i>bold</i>");
  });

  it("escapes every character that can end text or an attribute", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });

  it("splits paragraphs on blank lines and keeps single line breaks", () => {
    expect(markupToHtml("one\r\ntwo\r\n\r\nthree")).toBe("<p>one<br>two</p>\n<p>three</p>");
  });

  it("renders bullet lists next to text", () => {
    expect(markupToHtml("Bring:\n- books\n- pens\nThank you")).toBe(
      "<p>Bring:</p>\n<ul><li>books</li><li>pens</li></ul>\n<p>Thank you</p>",
    );
  });

  it("renders bold, and leaves lone asterisks alone", () => {
    expect(markupToHtml("**a** and **two words**")).toBe("<p><strong>a</strong> and <strong>two words</strong></p>");
    expect(markupToHtml("5 ** 2 and **open")).toBe("<p>5 ** 2 and **open</p>");
  });

  it("renders table rows and drops a divider line", () => {
    const doc = parse(markupToHtml("| Item | Qty |\n|---|:--:|\n| **Soap** | 2 |"));
    expect(doc.querySelectorAll("tr")).toHaveLength(2);
    expect(Array.from(doc.querySelectorAll("td")).map((td) => td.textContent)).toEqual(["Item", "Qty", "Soap", "2"]);
    expect(doc.querySelector("td strong")?.textContent).toBe("Soap");
  });

  it("finds and marks blanks once each", () => {
    expect(findBlanks("[date] and [time], again [date]")).toEqual(["[date]", "[time]"]);
    expect(parse(markupToHtml("On [date]")).querySelector(".blank")?.textContent).toBe("[date]");
  });
});

describe("letter rendering", () => {
  it("draws the letterhead from the school's details", () => {
    const doc = parse(renderLetter(school, letter));
    expect(doc.querySelector(".letterhead h1")?.textContent).toBe(school.name);
    expect(doc.querySelector(".letterhead img")?.getAttribute("src")).toBe(school.logo_url);
    const head = doc.querySelector(".letterhead")?.textContent;
    expect(head).toContain("Work and Pray");
    expect(head).toContain("P.O. Box 12, Masaka");
    expect(head).toContain("Tel: 0700000000  |  Email: office@example.test");
  });

  it("copes with a school that has only a name", () => {
    const doc = parse(letterheadHtml({ name: "Hill School", motto: null }));
    expect(doc.querySelector("img, .motto")).toBeNull();
    expect(doc.body.textContent?.trim()).toBe("Hill School");
  });

  it("does not repeat the district", () => {
    expect(
      letterheadHtml({
        name: "A",
        address: "Kitovu, Masaka",
        district: "Masaka",
      }),
    ).toContain("<p>Kitovu, Masaka</p>");
  });

  it("escapes school details and every letter field", () => {
    const evil = `"><img src=x onerror=alert(1)>`;
    const doc = parse(
      renderLetter(
        {
          name: evil,
          logo_url: evil,
          motto: evil,
          address: evil,
          district: evil,
          phone: evil,
          email: evil,
        },
        {
          date: evil,
          recipient: evil,
          title: evil,
          body: evil,
          signatoryName: evil,
          signatoryTitle: evil,
        },
      ),
    );
    // Only the logo itself may be an image, and it carries no handler.
    expect(doc.querySelectorAll("img")).toHaveLength(1);
    expect(doc.querySelector("img")?.getAttribute("onerror")).toBeNull();
    expect(doc.querySelector("h2")?.textContent).toBe(evil);
  });

  it("leaves an empty line to sign on when there is no signature", () => {
    const doc = parse(renderLetter({ ...school, logo_url: "" }, letter));
    const signature = doc.querySelector(".signature");
    expect(signature?.querySelector(".line")?.textContent).toBe("");
    expect(signature?.textContent).toContain("Jane Doe");
    expect(signature?.querySelector("img")).toBeNull();
  });

  it("writes the date out without shifting it", () => {
    expect(formatLetterDate("2026-12-31")).toBe("31 December 2026");
    expect(formatLetterDate("2027-01-01")).toBe("1 January 2027");
    expect(formatLetterDate("")).toBe("");
    expect(formatLetterDate("2027-13-01")).toBe("");
  });

  it("sets A4 and never puts an unchecked colour into the CSS", () => {
    expect(letterStyles("#0a5c36")).toContain("size: A4");
    expect(letterStyles("#0a5c36")).toContain("#0a5c36");
    expect(letterStyles("red;} body{display:none")).not.toContain("display:none");
  });

  it("gives the preview the same letter as the print", () => {
    expect(letterPreviewDocument(school, letter)).toContain(renderLetter(school, letter));
  });

  it("renders every template", () => {
    expect(new Set(LETTER_TEMPLATES.map((t) => t.key)).size).toBe(LETTER_TEMPLATES.length);
    for (const template of LETTER_TEMPLATES) {
      const doc = parse(renderLetter(school, { ...letter, ...template }));
      expect(doc.querySelector(".body")?.textContent?.trim()).toBeTruthy();
      expect(doc.querySelector(".body")?.textContent).not.toContain("**");
    }
  });
});

describe("who may write letters", () => {
  const hasLink = (groups: ReturnType<typeof getNavigationForRole>) =>
    groups.some((group) => group.items.some((item) => item.href === "/dashboard/letters"));

  it.each(["headmaster", "school_admin", "admin", "secretary", "dean_of_studies"])("allows %s", (role) => {
    expect(canWriteLetters({ role })).toBe(true);
    expect(hasLink(getNavigationForRole(role))).toBe(true);
  });

  it.each(["teacher", "bursar", "dorm_master", "board", "parent", "student", "super_admin"])("refuses %s", (role) => {
    expect(canWriteLetters({ role })).toBe(false);
    expect(hasLink(getNavigationForRole(role))).toBe(false);
  });

  it("counts an extra role", () => {
    expect(canWriteLetters({ role: "teacher", roles: ["teacher", "secretary"] })).toBe(true);
    expect(hasLink(getNavigationForRoles(["teacher", "secretary"]))).toBe(true);
    expect(hasLink(getNavigationForRoles(["board", "secretary"]))).toBe(true);
    expect(canWriteLetters(null)).toBe(false);
  });

  it("sits in the Communications module", () => {
    expect(getRequiredModuleForPath("/dashboard/letters")).toBe("communications");
  });
});

describe("the head teacher's signature", () => {
  const url = "https://example.test/signature.png";
  const signing = { signature_headteacher_url: url };

  it("prints on the signature line", () => {
    const doc = parse(renderLetter(school, { ...letter, signatureUrl: url }));
    expect(doc.querySelector(".signature .line img")?.getAttribute("src")).toBe(url);
  });

  it("escapes the address", () => {
    const doc = parse(renderLetter(school, { ...letter, signatureUrl: `x" onerror="alert(1)` }));
    expect(doc.querySelector(".signature img")?.getAttribute("onerror")).toBeNull();
  });

  it.each(["headmaster", "school_admin", "admin"])("is available to %s who asks for it", (role) => {
    expect(signatureFor({ role }, signing, true)).toBe(url);
    expect(signatureFor({ role }, signing, false)).toBe("");
  });

  it.each(["secretary", "dean_of_studies", "teacher", "bursar", "board"])("is not available to %s", (role) => {
    expect(signatureFor({ role }, signing, true)).toBe("");
  });

  it("counts an extra role", () => {
    expect(signatureFor({ role: "secretary", roles: ["secretary", "headmaster"] }, signing, true)).toBe(url);
  });

  it("leaves the line blank when none is uploaded", () => {
    expect(signatureFor({ role: "headmaster" }, {}, true)).toBe("");
    expect(signatureFor({ role: "headmaster" }, null, true)).toBe("");
  });

  it("is waited for before the print dialog opens", async () => {
    const image = Object.assign(new EventTarget(), { complete: false });
    const target = {
      document: { images: [image] },
      focus: jest.fn(),
      print: jest.fn(),
    };
    const printing = printWhenReady(target as unknown as Window);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(target.print).not.toHaveBeenCalled();
    image.dispatchEvent(new Event("load"));
    await printing;
    expect(target.print).toHaveBeenCalledTimes(1);
  });
});

describe("letterhead settings and layout", () => {
  const preprinted = {
    ...DEFAULT_LETTERHEAD,
    mode: "preprinted" as const,
    topMarginMm: 55,
  };

  it("repairs whatever was stored", () => {
    expect(normalizeLetterhead(null)).toEqual(DEFAULT_LETTERHEAD);
    expect(normalizeLetterhead("junk")).toEqual(DEFAULT_LETTERHEAD);
    expect(normalizeLetterhead({ mode: "x", topMarginMm: 9999 }).topMarginMm).toBe(120);
    expect(normalizeLetterhead({ topMarginMm: "2" }).topMarginMm).toBe(15);
    expect(normalizeLetterhead({ topMarginMm: "50; } body{" }).topMarginMm).toBe(45);
  });

  it("leaves the top of pre-printed paper empty on the first sheet only", () => {
    const doc = parse(renderLetter(school, letter, { letterhead: preprinted }));
    expect(doc.querySelector(".letterhead")).toBeNull();
    expect(letterStyles("#000000", { letterhead: preprinted })).toContain("@page :first { margin-top: 55mm; }");
    expect(letterStyles("#000000")).not.toContain("@page :first");
    expect(letterPreviewDocument(school, letter, { letterhead: preprinted })).toContain("padding: 55mm 18mm 16mm");
  });

  it("hides the motto and adds the extra line", () => {
    const head = letterheadHtml(school, {
      ...DEFAULT_LETTERHEAD,
      showMotto: false,
      extraLine: "Reg <12>",
    });
    expect(head).not.toContain("Work and Pray");
    expect(head).toContain("<p>Reg &lt;12&gt;</p>");
  });

  it("prints two copies on one sheet", () => {
    const doc = parse(renderLetter(school, letter, { layout: "two_up" }));
    expect(doc.querySelectorAll(".copy .letter")).toHaveLength(2);
    expect(letterStyles("#000000", { layout: "two_up" })).toContain("margin: 0");
  });

  it("never cuts pre-printed paper in two", () => {
    expect(effectiveLayout({ letterhead: preprinted, layout: "two_up" })).toBe("full");
  });

  it("knows what fits in half a page", () => {
    expect(fitsHalfPage(400)).toBe(true);
    expect(fitsHalfPage(520)).toBe(false);
  });
});
