/**
 * Notification fan-out when content is published. Notification ids are
 * deterministic, so a trigger that fires twice (Cloud Functions guarantees
 * at-least-once delivery) overwrites instead of duplicating.
 */
import { inAudience, type Audience, type ContentStatus } from "@platform/shared";

export interface PublishableDoc {
  status: ContentStatus;
  title: string;
  audience?: Audience;
}

export function becamePublished(before: PublishableDoc | undefined, after: PublishableDoc | undefined): boolean {
  return after?.status === "published" && before?.status !== "published";
}

export interface Enrollment {
  uid: string;
  section?: string;
}

export interface NotificationDoc {
  id: string;
  uid: string;
  data: {
    kind: "material" | "assignment" | "grades" | "announcement";
    title: string;
    body: string;
    link: string;
    courseId: string;
    read: false;
    createdAt: number;
  };
}

const KIND_LABEL: Record<string, string> = {
  slides: "New lecture slides",
  tut: "New tutorial sheet",
  lab: "New lab sheet",
  other: "New course material",
};

export function materialNotifications(
  courseId: string,
  materialId: string,
  material: PublishableDoc & { kind: string },
  enrollments: readonly Enrollment[],
  now: number,
): NotificationDoc[] {
  const heading = KIND_LABEL[material.kind] ?? KIND_LABEL.other!;
  return enrollments
    .filter((e) => inAudience(material.audience, e))
    .map((e) => ({
      id: `material-${courseId}-${materialId}`,
      uid: e.uid,
      data: {
        kind: "material",
        title: heading,
        body: material.title,
        link: `/courses/${courseId}/materials/${materialId}`,
        courseId,
        read: false,
        createdAt: now,
      },
    }));
}

export function assignmentNotifications(
  courseId: string,
  asgId: string,
  assignment: PublishableDoc & { window: { dueAt: number } },
  enrollments: readonly Enrollment[],
  now: number,
): NotificationDoc[] {
  return enrollments
    .filter((e) => inAudience(assignment.audience, e))
    .map((e) => ({
      id: `assignment-${courseId}-${asgId}`,
      uid: e.uid,
      data: {
        kind: "assignment",
        title: "New assignment",
        body: `${assignment.title}, due ${new Date(assignment.window.dueAt).toISOString()}`,
        link: `/courses/${courseId}/assignments/${asgId}`,
        courseId,
        read: false,
        createdAt: now,
      },
    }));
}

/** Firestore batches hold at most 500 writes. */
export function chunk<T>(items: readonly T[], size = 450): T[][] {
  if (size < 1) throw new Error("chunk size must be at least 1");
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Items whose scheduled publish time has arrived. */
export function dueForPublishing<T extends { status: ContentStatus; publishAt?: number }>(
  items: readonly (T & { id: string })[],
  now: number,
): string[] {
  return items
    .filter((i) => i.status === "scheduled" && i.publishAt !== undefined && i.publishAt <= now)
    .map((i) => i.id);
}
