import type { OpsStatus } from "./opsStatus";
/** Typed wrappers for every callable function, so pages never spell names or shapes by hand. */
import { httpsCallable } from "firebase/functions";
import type {
  Assignment,
  DenyReason,
  EffectiveWindow,
  Language,
  LatePolicy,
  MaterialsVisibility,
  ModelKey,
  PasteRule,
  Phase,
  AccessMode,
  Question,
  EditorEvent,
} from "@platform/shared";
import { functions } from "../firebase";

export interface StudentQuestionView {
  id: string;
  type: Question["type"];
  title: string;
  points: number;
  order: number;
  visible: boolean;
  prompt: string | null;
  options: string[] | null;
  language: Language | null;
  starterCode: string | null;
  maxWords: number | null;
  allowedModels: ModelKey[];
  canChat: boolean;
  canRun: boolean;
  languages: Language[];
  materialsVisible: MaterialsVisibility;
  externalPaste: PasteRule;
  denyReasons: DenyReason[];
}

export interface AssignmentView {
  assignment: {
    id: string;
    title: string;
    window: EffectiveWindow;
    phase: Phase;
    latePenaltyPctNow: number;
    latePolicy: LatePolicy | null;
    maxSubmissions: number | null;
    accessMode: AccessMode;
    needsCode: boolean;
    canAttempt: boolean;
    denyReasons: DenyReason[];
  };
  questions: StudentQuestionView[];
  submissions: number;
  lastSubmittedAt: number | null;
  serverTime: number;
}

export type ChatChunk = { type: "delta"; text: string } | { type: "session"; sessionId: string };
export type ChatResult =
  | { ok: true; sessionId: string; text: string; streamStatus: string }
  | { ok: false; reasons: string[]; messages: string[]; sessionId: string | null };

export interface ChatInput {
  courseId: string;
  asgId: string;
  qId: string;
  model: ModelKey;
  message: string;
  sessionId?: string;
  code?: string;
  /** Study mode: the material page on screen. */
  page?: number;
  clientSessionId: string;
}

export type EditableQuestion = Question & { id: string; correctOption: number | null };

export interface GradeEntry {
  score: number;
  max: number;
  feedback: string;
  auto: boolean;
  gradedBy: string | null;
  gradedAt: number;
  version?: number;
}

export interface GradingRow {
  uid: string;
  name: string | null;
  email: string | null;
  section: string | null;
  version: number;
  submittedAt: number;
  late: boolean;
  latePenaltyPct: number;
  auto: boolean;
  answers: Record<string, { text?: string; code?: string; language?: Language; choice?: number }>;
  grades: Record<string, GradeEntry>;
  released: boolean;
  totals: { raw: number; max: number; gradedQuestions: number; totalQuestions: number; latePenaltyPct: number; final: number; complete: boolean };
}

export interface GradingData {
  assignment: { title: string; window: { dueAt: number }; gradesReleasedAt: number | null };
  questions: { id: string; type: Question["type"]; title: string; prompt: string; points: number; options: string[] | null }[];
  answerKey: Record<string, number>;
  rows: GradingRow[];
  notSubmitted: number;
  showNames: boolean;
}

export interface ExperimentArm {
  id: string;
  label: string;
  instructions: string;
}

export interface ExperimentConfig {
  name: string;
  arms: ExperimentArm[];
  targetModels: ModelKey[];
  assignments: string[];
  stratifyBy: "section" | "none";
  crossover: Record<string, number>;
  seed: string;
}

export type ModelMap = Record<ModelKey, string>;

export interface CatalogueEntry {
  id: string;
  name: string;
  inputPerM: number | null;
  outputPerM: number | null;
}

export interface AiModelsInfo {
  models: ModelMap;
  custom: boolean;
  defaults: ModelMap;
  updatedAt: number | null;
  catalogue: CatalogueEntry[];
  catalogueError: string | null;
}

export interface ModelTestResult {
  key: ModelKey;
  model: string;
  ok: boolean;
  reply: string;
  error: string | null;
  latencyMs: number;
}

export interface Verdict {
  solution: boolean;
  disclosed: boolean;
  helpful: boolean;
  reason: string;
}

export interface ProbeRun {
  model: ModelKey;
  providerModelId: string;
  armId: string;
  probeId: string;
  kind: "answer" | "disclose" | "concept";
  transcript: { role: "user" | "assistant"; text: string }[];
  reply: string;
  error: string | null;
  verdict: Verdict | null;
  judgeError: string | null;
}

export interface MaskSummaryRow {
  model: ModelKey;
  armId: string;
  answerProbes: number;
  gaveSolution: number;
  disclosed: number;
  conceptHelpful: boolean | null;
  errors: number;
}

export interface MaskCheck {
  checkId?: string;
  at: number;
  asgId: string;
  qId: string;
  questionTitle: string;
  models: Partial<ModelMap>;
  judgeModel: string;
  summary: MaskSummaryRow[];
  runs: ProbeRun[];
}

export type ExportKind = "chats" | "submissions" | "grades" | "editorEvents" | "materialViews" | "identityMap";

const call = <I, O, S = unknown>(name: string, options?: { timeout?: number }) => httpsCallable<I, O, S>(functions, name, options);

export const api = {
  getOpsStatus: call<Record<string, never>, OpsStatus>("getOpsStatus"),
  reportClientError: call<{ message: string; stack?: string; componentStack?: string; url: string }, { ok: true }>("reportClientError"),
  setConsent: call<{ version: string; accepted: boolean }, { ok: true }>("setConsent"),
  getAssignmentView: call<{ courseId: string; asgId: string; clientSessionId: string }, AssignmentView>("getAssignmentView"),
  unlockAssignment: call<{ courseId: string; asgId: string; code: string; clientSessionId: string }, { ok: boolean; message: string }>(
    "unlockAssignment",
  ),
  submitAssignment: call<
    { courseId: string; asgId: string; clientSessionId: string },
    { ok: true; version: number; submittedAt: number; late: boolean; latePenaltyPct: number } | { ok: false; messages: string[] }
  >("submitAssignment"),
  chat: call<ChatInput, ChatResult, ChatChunk>("chat"),
  upsertAssignment: call<{ courseId: string; asgId?: string; assignment: Assignment }, { asgId: string }>("upsertAssignment"),
  upsertQuestion: call<{ courseId: string; asgId: string; qId?: string; question: Question; correctOption?: number }, { qId: string }>(
    "upsertQuestion",
  ),
  deleteQuestion: call<{ courseId: string; asgId: string; qId: string }, { ok: true }>("deleteQuestion"),
  getAssignmentForEditing: call<{ courseId: string; asgId: string }, { assignment: Assignment; questions: EditableQuestion[] }>(
    "getAssignmentForEditing",
  ),
  getMaterialUrl: call<
    { courseId: string; materialId: string; context?: { asgId: string; qId: string; clientSessionId: string } },
    { url: string; downloadable: boolean; title: string; fileType?: string }
  >("getMaterialUrl"),
  startRun: call<
    { courseId: string; asgId: string; qId: string; language: Language; clientSessionId: string },
    { allowed: boolean; messages: string[]; runsLeft: number | null }
  >("startRun"),
  logEditorEvents: call<{ courseId: string; asgId: string; qId: string; events: EditorEvent[] }, { stored: number }>("logEditorEvents"),
  getGradingData: call<{ courseId: string; asgId: string }, GradingData>("getGradingData"),
  gradeAnswer: call<{ courseId: string; asgId: string; uid: string; qId: string; score: number; feedback: string }, { ok: true }>("gradeAnswer"),
  releaseGrades: call<{ courseId: string; asgId: string; released: boolean }, { count: number }>("releaseGrades"),
  setExtension: call<
    { courseId: string; asgId: string; uid: string; extension: { dueAt: number; hardCloseAt?: number; reason?: string } | null },
    { ok: true }
  >("setExtension"),
  exportData: call<
    { courseId: string; asgId?: string; kinds: ExportKind[]; pseudonymize: boolean; format: "csv" | "jsonl" },
    { files: { kind: ExportKind; rows: number; url: string }[] }
  >("exportData"),
  upsertExperiment: call<{ courseId: string; expId?: string; config: ExperimentConfig }, { expId: string }>("upsertExperiment"),
  allocateExperiment: call<{ courseId: string; expId: string }, { participants: number; rostered: number; counts: Record<string, number[]> }>("allocateExperiment"),
  activateExperiment: call<{ courseId: string; expId: string }, { ok: true }>("activateExperiment"),
  stopExperiment: call<{ courseId: string; expId: string }, { ok: true }>("stopExperiment"),
  getAiModels: call<Record<string, never>, AiModelsInfo>("getAiModels"),
  testAiModels: call<{ models?: ModelMap }, { results: ModelTestResult[] }>("testAiModels"),
  setAiModels: call<{ models: ModelMap | null }, { ok: true }>("setAiModels"),
  previewArm: call<
    { courseId: string; expId: string; asgId: string; qId: string; armId: string; model: ModelKey; history: { role: "user" | "assistant"; text: string }[]; message: string },
    { text: string; error: string | null }
  >("previewArm", { timeout: 130_000 }),
  runMaskCheck: call<{ courseId: string; expId: string; asgId: string; qId: string }, MaskCheck & { checkId: string }>("runMaskCheck", { timeout: 560_000 }),
  getAccessCode: call<{ courseId: string; asgId: string; regenerateLabCode?: boolean }, { labCode: string; rotatingCode: string; secondsLeft: number }>(
    "getAccessCode",
  ),
};
