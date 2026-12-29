import { render, screen } from "@testing-library/react";
import { MinimalLoadingScreen } from "@/components/ui/Skeleton";

describe("MinimalLoadingScreen", () => {
  it("speaks plainly instead of auth jargon", () => {
    const { container } = render(<MinimalLoadingScreen />);
    expect(screen.getByText("Getting your school ready…")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Verifying your session");
  });

  it("announces itself to assistive tech and shows progress", () => {
    render(<MinimalLoadingScreen />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("draws the shape of the page instead of a splash card", () => {
    const { container } = render(<MinimalLoadingScreen />);
    expect(container.querySelector("main")).not.toBeNull();
    expect(container.querySelector(".animate-spin")).toBeNull();
    expect(container.querySelectorAll(".animate-shimmer-wave").length).toBeGreaterThan(8);
  });
});
