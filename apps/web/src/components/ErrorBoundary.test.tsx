import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";

let shouldThrow = true;
function Boom() {
  if (shouldThrow) throw new Error("kaboom");
  return <p>fine</p>;
}

describe("ErrorBoundary", () => {
  it("shows a recovery message, reports the error, and recovers on retry", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    shouldThrow = true;
    render(<ErrorBoundary onError={onError}><Boom /></ErrorBoundary>);
    expect(screen.getByRole("alert").textContent).toMatch(/saved automatically/);
    expect(onError.mock.calls[0]![0].message).toBe("kaboom");
    shouldThrow = false;
    fireEvent.click(screen.getByText("Try again"));
    expect(screen.getByText("fine")).toBeTruthy();
    spy.mockRestore();
  });

  it("clears the error when the reset key changes", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    shouldThrow = true;
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Boom /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toBeTruthy();
    shouldThrow = false;
    rerender(<ErrorBoundary resetKey="/b"><Boom /></ErrorBoundary>);
    expect(screen.getByText("fine")).toBeTruthy();
    spy.mockRestore();
  });
});
