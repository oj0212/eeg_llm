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
} as const;
