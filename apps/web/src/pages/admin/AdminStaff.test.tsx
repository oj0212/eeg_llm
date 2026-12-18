import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../firebase", () => ({ db: {}, functions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: () => vi.fn() }));

const { PowerToggles, POWER_LABELS } = await import("./AdminStaff");
const { DELEGABLE_POWERS } = await import("@platform/shared");

describe("PowerToggles", () => {
  const row = { uid: "t1", name: "TA", email: "ta@x.com", role: "ta" as const, powers: { export: false } };

  it("shows every delegable power, on unless switched off", () => {
    render(<PowerToggles row={row} busy={false} onToggle={() => undefined} />);
    for (const p of DELEGABLE_POWERS) {
      const box = screen.getByLabelText(POWER_LABELS[p]);
      expect(box).toBeInTheDocument();
      if (p === "export") expect(box).not.toBeChecked();
      else expect(box).toBeChecked();
    }
  });

  it("reports the power and its new state when toggled", async () => {
    const onToggle = vi.fn();
    render(<PowerToggles row={row} busy={false} onToggle={onToggle} />);
    await userEvent.click(screen.getByLabelText("View student chats"));
    expect(onToggle).toHaveBeenCalledWith("view_chats", false);
    await userEvent.click(screen.getByLabelText("Export data"));
    expect(onToggle).toHaveBeenCalledWith("export", true);
  });

  it("disables toggles while saving", () => {
    render(<PowerToggles row={row} busy onToggle={() => undefined} />);
    expect(screen.getByLabelText("Grade submissions")).toBeDisabled();
  });

  it("has a label for every power", () => {
    expect(Object.keys(POWER_LABELS).sort()).toEqual([...DELEGABLE_POWERS].sort());
  });
});
