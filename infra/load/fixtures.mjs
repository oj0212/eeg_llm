// Documents the load test creates. Kept separate so a unit test can check them against the real schemas.
const H = 3600_000;

export function loadTestAssignment(t) {
  return {
    title: "Load test lab",
    status: "published",
    window: { availableFrom: t - H, dueAt: t + 6 * H },
    permissions: { accessMode: "anywhere", llmEnabled: "allow", llmModels: ["claude", "gpt", "gemini"], llmMaxTurns: 50, editorMaxRuns: 100 },
    maxSubmissions: null,
    createdAt: t,
    updatedAt: t,
  };
}

export const loadTestQuestion = {
  type: "code",
  title: "Hazards",
  prompt: "Write a function that counts RAW hazards in a list of instructions.",
  points: 10,
  order: 0,
  permissions: {},
  language: "python",
};

export function draftAnswers(qId, code) {
  return { [qId]: { code, language: "python" } };
}
