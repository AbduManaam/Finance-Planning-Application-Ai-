import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("renders the admin title and the no-money-data notice", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "PayPlan Admin" })).toBeInTheDocument();
    expect(screen.getByText(/No user money data is ever shown here/)).toBeInTheDocument();
  });
});
