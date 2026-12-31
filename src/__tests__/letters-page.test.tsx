import { fireEvent, render, screen } from "@testing-library/react";
import LettersPage from "@/app/dashboard/letters/page";
import { printDocument } from "@/lib/print-window";

const signature = "https://example.test/signature.png";
let mockUser: { role: string; full_name: string };
let mockSchool: { name: string; signature_headteacher_url?: string };

jest.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: mockUser, school: mockSchool }),
}));
jest.mock("@/components/Toast", () => ({
  useToast: () => ({ error: jest.fn() }),
}));
jest.mock("@/lib/print-window", () => ({ printDocument: jest.fn(() => true) }));

const tickBox = () => screen.queryByRole("checkbox", { name: /signature/i });
const printed = () => {
  fireEvent.click(screen.getByRole("button", { name: /print/i }));
  return jest.mocked(printDocument).mock.lastCall?.[1] ?? "";
};

beforeEach(() => {
  mockUser = { role: "headmaster", full_name: "Jane Doe" };
  mockSchool = { name: "Hill School", signature_headteacher_url: signature };
});

it("prints the signature only once the head teacher ticks the box", () => {
  render(<LettersPage />);
  expect(tickBox()).not.toBeChecked();
  expect(printed()).not.toContain(signature);
  fireEvent.click(tickBox()!);
  expect(printed()).toContain(signature);
  expect(screen.getByTitle("Letter preview").getAttribute("srcdoc")).toContain(signature);
});

it("offers a secretary no tick box and prints a blank line", () => {
  mockUser = { role: "secretary", full_name: "Sam" };
  render(<LettersPage />);
  expect(tickBox()).toBeNull();
  expect(printed()).not.toContain(signature);
});

it("tells the head teacher to upload a signature when there is none", () => {
  mockSchool = { name: "Hill School" };
  render(<LettersPage />);
  expect(tickBox()).toBeNull();
  expect(screen.getByText(/upload it in Settings/i)).toBeInTheDocument();
});

it("turns a teacher away", () => {
  mockUser = { role: "teacher", full_name: "T" };
  render(<LettersPage />);
  expect(screen.queryByRole("button", { name: /print/i })).toBeNull();
});
