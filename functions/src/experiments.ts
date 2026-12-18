/**
 * Experiment arm lookup. Phase 7 fills this in (allocation, masked prompts).
 * Until then every session is recorded as control, so the data model is
 * already in place and nothing changes for students.
 */
export async function armFor(
  _uid: string,
  _courseId: string,
  _asgId: string,
): Promise<{ armId: string | null; instructions: string | null }> {
  return { armId: null, instructions: null };
}
