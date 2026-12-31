import { render, screen } from "@testing-library/react";
import ModulePacks from "@/components/billing/ModulePacks";

test("a Starter school is offered Documents alone, at its size", () => {
  render(<ModulePacks sizeBand="medium" entitlements={[]} onPay={() => {}} addOnsOnly={["documents"]} />);
  expect(screen.getByText("Documents")).toBeTruthy();
  expect(screen.getByText(/300,000 a year/)).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Pay" })).toHaveLength(1);
  expect(screen.queryByText("Basics — free")).toBeNull();
});
