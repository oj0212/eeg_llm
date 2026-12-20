import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

// Firestore: the previous chat arrives only when the test says so.
let releaseHistory: () => void = () => {};
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  getDocs: vi.fn(
    () =>
      new Promise((resolve) => {
        releaseHistory = () =>
          resolve({
            docs: [{ id: "old", data: () => ({ role: "user", text: "Earlier question", modelChosen: "claude" }) }],
          });
      }),
  ),
}));
vi.mock("../firebase", () => ({ db: {} }));

const sent: unknown[] = [];
vi.mock("../lib/api", () => ({
  api: {
    chat: {
      stream: vi.fn(async (req: unknown) => {
        sent.push(req);
        async function* stream() {
          yield { type: "delta", text: "Fresh answer" };
        }
        return { stream: stream(), data: Promise.resolve({ ok: true, sessionId: "s1", streamStatus: "complete", text: "Fresh answer" }) };
      }),
    },
  },
}));

const { ChatPanel } = await import("./ChatPanel");

const question = {
  id: "q1",
  type: "code" as const,
  title: "Q",
  points: 1,
  order: 0,
  visible: true,
  prompt: "P",
  options: null,
  language: "python" as const,
  starterCode: null,
  maxWords: null,
  allowedModels: ["claude" as const],
  canChat: true,
  canRun: true,
  languages: ["python"],
  materialsVisible: { mode: "all" },
  externalPaste: "allow",
  denyReasons: [],
} as never;

describe("ChatPanel", () => {
  it("does not let the previous chat, loading late, overwrite a message just sent", async () => {
    window.HTMLElement.prototype.scrollIntoView = () => {};
    render(<ChatPanel uid="u" courseId="c" asgId="a" question={question} consentAccepted />);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "New question" } });
    fireEvent.submit(screen.getByLabelText("Message").closest("form")!);
    expect(sent).toHaveLength(0); // waits for the history

    // Two reads: the latest session, then its turns.
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        releaseHistory();
        await new Promise((r) => setTimeout(r, 0));
      });
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ message: "New question", qId: "q1" });
    expect(screen.getByText("Earlier question")).toBeTruthy();
    expect(screen.getByText("New question")).toBeTruthy();
    expect(screen.getByText("Fresh answer")).toBeTruthy();
  });
});
