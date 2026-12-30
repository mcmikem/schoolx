/**
 * The PDF reader loads a copy of its worker from public/. If the package is
 * upgraded and the copy is not, every PDF upload fails with a version mismatch.
 */
import { readFileSync } from "fs";
import { join } from "path";

const read = (path: string) => readFileSync(join(process.cwd(), path));

it("serves the same PDF worker as the installed pdfjs-dist", () => {
  const served = read("public/vendor/pdfjs/pdf.worker.min.js");
  const installed = read("node_modules/pdfjs-dist/build/pdf.worker.min.mjs");
  expect(served.equals(installed)).toBe(true);
});
