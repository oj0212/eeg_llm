/**
 * Firestore and Storage paths in one place, so functions, rules tests and the
 * web app never spell a path differently.
 */
export const paths = {
  user: (uid: string) => `users/${uid}`,
  rosterEntry: (email: string) => `roster/${email.toLowerCase()}`,
  course: (courseId: string) => `courses/${courseId}`,
  enrollment: (courseId: string, uid: string) => `courses/${courseId}/enrollments/${uid}`,
  material: (courseId: string, materialId: string) => `courses/${courseId}/materials/${materialId}`,
  assignment: (courseId: string, asgId: string) => `courses/${courseId}/assignments/${asgId}`,
  question: (courseId: string, asgId: string, qId: string) =>
    `courses/${courseId}/assignments/${asgId}/questions/${qId}`,
  notification: (uid: string, id: string) => `notifications/${uid}/items/${id}`,
  notifications: (uid: string) => `notifications/${uid}/items`,
  auditLog: (id: string) => `auditLog/${id}`,
  materialFile: (courseId: string, materialId: string, fileName: string) =>
    `courses/${courseId}/materials/${materialId}/${fileName}`,
  questions: (courseId: string, asgId: string) => `courses/${courseId}/assignments/${asgId}/questions`,
  questionSecret: (courseId: string, asgId: string, qId: string) =>
    `courses/${courseId}/assignments/${asgId}/questionSecrets/${qId}`,
  accessSecret: (courseId: string, asgId: string) => `courses/${courseId}/assignments/${asgId}/secrets/access`,
  /** Ends in _{uid} so the rules can check ownership from the id. */
  draft: (courseId: string, asgId: string, uid: string) => `drafts/${courseId}__${asgId}_${uid}`,
  submission: (courseId: string, asgId: string, uid: string) => `submissions/${courseId}__${asgId}_${uid}`,
  submissionVersion: (courseId: string, asgId: string, uid: string, version: number) =>
    `submissions/${courseId}__${asgId}_${uid}/versions/${String(version).padStart(4, "0")}`,
  /** Ends in _{uid}; students may read it only once released. */
  grades: (courseId: string, asgId: string, uid: string) => `grades/${courseId}__${asgId}_${uid}`,
  unlock: (courseId: string, asgId: string, uid: string) => `unlocks/${courseId}__${asgId}__${uid}`,
  chatSession: (sessionId: string) => `chatSessions/${sessionId}`,
  chatTurns: (sessionId: string) => `chatSessions/${sessionId}/turns`,
  chatSessionPrivate: (sessionId: string) => `chatSessionsPrivate/${sessionId}`,
  chatTurnPrivate: (sessionId: string, turnId: string) => `chatSessionsPrivate/${sessionId}/turns/${turnId}`,
  usageDaily: (uid: string, day: string) => `usage/${uid}__${day}`,
  editorEvents: (courseId: string, asgId: string, qId: string, uid: string) =>
    `editorEvents/${courseId}__${asgId}__${qId}__${uid}/events`,
  editorEventsParent: (courseId: string, asgId: string, qId: string, uid: string) =>
    `editorEvents/${courseId}__${asgId}__${qId}__${uid}`,
  usageQuestion: (courseId: string, asgId: string, qId: string, uid: string) =>
    `usage/${courseId}__${asgId}__${qId}__${uid}`,
} as const;
