import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LettersPage from "@/app/dashboard/letters/page";
import { printDocument } from "@/lib/print-window";

const signature = "https://example.test/signature.png";
let mockUser: { role: string; full_name: string };
let mockSchool: {
  id: string;
  name: string;
  signature_headteacher_url?: string;
};
let mockStored: unknown;
let mockUpdate: { data: { id: string }[]; error: null };
const mockRefresh = jest.fn();
const mockSave = jest.fn();

jest.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: mockUser,
    school: mockSchool,
    isDemo: false,
    refreshSchool: mockRefresh,
  }),
}));
jest.mock("@/lib/school-settings", () => ({
  loadSchoolSetting: () => Promise.resolve(mockStored),
  saveSchoolSetting: (...args: unknown[]) => mockSave(...args),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      update: () => ({
        eq: () => ({ select: () => Promise.resolve(mockUpdate) }),
      }),
    }),
  },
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
  mockSchool = {
    id: "s1",
    name: "Hill School",
    signature_headteacher_url: signature,
  };
  mockStored = null;
  mockUpdate = { data: [{ id: "s1" }], error: null };
  mockSave.mockClear();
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
  mockSchool = { id: "s1", name: "Hill School" };
  render(<LettersPage />);
  expect(tickBox()).toBeNull();
  expect(screen.getByText(/upload it in Settings/i)).toBeInTheDocument();
});

it("turns a teacher away", () => {
  mockUser = { role: "teacher", full_name: "T" };
  render(<LettersPage />);
  expect(screen.queryByRole("button", { name: /print/i })).toBeNull();
});

it("follows the school's saved letterhead", async () => {
  mockStored = { mode: "preprinted", topMarginMm: 60 };
  render(<LettersPage />);
  expect(await screen.findByText(/printed letterhead/i)).toBeInTheDocument();
  expect(printed()).not.toContain("Hill School");
});

const openSetup = () => fireEvent.click(screen.getByRole("button", { name: /^letterhead$/i }));
const saveSetup = () => {
  fireEvent.change(screen.getByPlaceholderText("P.O. Box 120, Masaka"), {
    target: { value: "P.O. Box 1" },
  });
  fireEvent.click(screen.getByRole("button", { name: /save letterhead/i }));
};

it("saves the letterhead", async () => {
  render(<LettersPage />);
  openSetup();
  saveSetup();
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith("s1", "letterhead_v1", expect.anything()));
});

it("does not claim to have saved what row security refused", async () => {
  mockUpdate = { data: [], error: null };
  render(<LettersPage />);
  openSetup();
  saveSetup();
  await waitFor(() => expect(screen.getByRole("button", { name: /save letterhead/i })).toBeEnabled());
  expect(mockSave).not.toHaveBeenCalled();
});

it("offers a secretary no letterhead setup", () => {
  mockUser = { role: "secretary", full_name: "Sam" };
  render(<LettersPage />);
  expect(screen.queryByRole("button", { name: /^letterhead$/i })).toBeNull();
});
