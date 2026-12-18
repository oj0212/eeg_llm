/**
 * Cloud Functions entry point (region asia-south1).
 * Phase 1: sign-in gate, roster, staff powers, materials and notifications.
 */
export { beforecreated, beforesignedin } from "./auth.js";
export { importRoster } from "./roster.js";
export { setStaff } from "./staff.js";
export { upsertCourse } from "./course.js";
export { getMaterialUrl, onAssignmentWritten, onMaterialWritten, publishScheduled } from "./materials.js";
