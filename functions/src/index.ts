/**
 * Cloud Functions entry point (region asia-south1).
 * Phase 1: sign-in gate, roster, staff powers, courses, materials, notifications.
 * Phase 2: assignments, access codes, LLM chat gateway, drafts and submission, consent.
 * Phase 3: run gating and editor activity logging.
 * Phase 4: grading, grade release, extensions, research exports.
 * Phase 7: experiments (randomized masked model behaviour).
 * AI tools: model configuration and checks, arm preview, mask check.
 */
export { beforecreated, beforesignedin } from "./auth.js";
export { importRoster } from "./roster.js";
export { setStaff } from "./staff.js";
export { upsertCourse } from "./course.js";
export { getMaterialUrl, onAssignmentWritten, onMaterialWritten, publishScheduled } from "./materials.js";
export {
  deleteQuestion,
  getAccessCode,
  getAssignmentForEditing,
  getAssignmentView,
  unlockAssignment,
  upsertAssignment,
  upsertQuestion,
} from "./assignments.js";
export { chat } from "./chat.js";
export { autoSubmit, submitAssignment } from "./submissions.js";
export { setConsent } from "./consent.js";
export { logEditorEvents, startRun } from "./workspace.js";
export { getGradingData, gradeAnswer, releaseGrades, setExtension } from "./grading.js";
export { exportData } from "./exportData.js";
export { activateExperiment, allocateExperiment, stopExperiment, upsertExperiment } from "./experiments.js";
export { getAiModels, previewArm, runMaskCheckFn as runMaskCheck, setAiModels, testAiModels } from "./aiTools.js";
export { getOpsStatus, nightlyBackup, nightlyIntegrity, reportClientError } from "./ops.js";
