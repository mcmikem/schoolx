import { render, screen } from "@testing-library/react";
import UpcomingEvents from "@/components/dashboard/UpcomingEvents";

const mockRead = jest.fn();
const mockCache = jest.fn();

jest.mock("@/lib/supabase", () => {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "gte", "order", "limit", "or", "neq"]) chain[name] = () => chain;
  return { supabase: { from: () => chain } };
});
jest.mock("@/lib/hooks/utils", () => ({
  getLocalDateString: () => "2026-10-10",
  timeoutFallback: () => null,
  withTimeout: () => mockRead(),
}));
jest.mock("@/lib/offline", () => ({ offlineDB: { getAllFromCache: () => mockCache() } }));

describe("Coming up list", () => {
  beforeEach(() => {
    mockRead.mockReset();
    mockCache.mockReset().mockResolvedValue([]);
  });

  it("lists events", async () => {
    mockRead.mockResolvedValue({ data: [{ id: "1", title: "Sports day", start_date: "2026-10-14" }], error: null });
    render(<UpcomingEvents schoolId="s1" />);
    expect(await screen.findByText("Sports day")).toBeInTheDocument();
    expect(screen.getByText("14 Oct")).toBeInTheDocument();
  });

  it("says when there are none", async () => {
    mockRead.mockResolvedValue({ data: [], error: null });
    render(<UpcomingEvents schoolId="s1" />);
    expect(await screen.findByText("No upcoming events.")).toBeInTheDocument();
  });

  it("does not claim an empty calendar when the read fails", async () => {
    mockRead.mockResolvedValue({ data: null, error: new Error("offline") });
    render(<UpcomingEvents schoolId="s1" />);
    expect(await screen.findByText(/couldn't load events/i)).toBeInTheDocument();
  });

  it("falls back to cached events, without past or other people's personal ones", async () => {
    mockRead.mockRejectedValue(new Error("offline"));
    mockCache.mockResolvedValue([
      { id: "1", title: "Old", start_date: "2026-10-01" },
      { id: "2", title: "Someone else's", start_date: "2026-10-12", audience: "personal", created_by: "u2" },
      { id: "3", title: "Exams", start_date: "2026-10-20" },
    ]);
    render(<UpcomingEvents schoolId="s1" userId="u1" />);
    expect(await screen.findByText("Exams")).toBeInTheDocument();
    expect(screen.queryByText("Old")).not.toBeInTheDocument();
    expect(screen.queryByText("Someone else's")).not.toBeInTheDocument();
  });
});
