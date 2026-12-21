/** Research exports to Cloud Storage, returned as 24-hour signed links. Pseudonymized by default. */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { hasPower, paths } from "@platform/shared";
import { audit, db, now, storage } from "./lib/firebase.js";
import { readUrl } from "./lib/urls.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { EXPORT_COLUMNS, ExportRequest, pseudonym, scrub, toCsv, toJsonl, type ExportKind } from "./logic/exports.js";

const PSEUDONYM_SALT = defineSecret("PSEUDONYM_SALT");

type Row = Record<string, unknown>;

function scoped(col: FirebaseFirestore.Query, courseId: string, asgId?: string) {
  let q = col.where("courseId", "==", courseId);
  if (asgId) q = q.where("asgId", "==", asgId);
  return q;
}

async function chats(courseId: string, asgId?: string): Promise<Row[]> {
  const sessions = await scoped(db.collection("chatSessions"), courseId, asgId).get();
  const rows: Row[] = [];
  for (const s of sessions.docs) {
    const [turns, priv, privTurns] = await Promise.all([
      s.ref.collection("turns").orderBy("ts").get(),
      db.doc(paths.chatSessionPrivate(s.id)).get(),
      db.collection(`${paths.chatSessionPrivate(s.id)}/turns`).get(),
    ]);
    const hidden = new Map(privTurns.docs.map((d) => [d.id, d.data()]));
    for (const t of turns.docs) {
      const p = hidden.get(t.id) ?? {};
      rows.push({ ...t.data(), systemPromptHash: p.systemPromptHash ?? null, tokensIn: p.tokensIn ?? null, providerError: p.providerError ?? null, sessionId: s.id, turnId: t.id, armId: priv.get("armId") ?? null });
    }
  }
  return rows;
}

async function submissions(courseId: string, asgId?: string): Promise<Row[]> {
  const subs = await scoped(db.collection("submissions"), courseId, asgId).get();
  const rows: Row[] = [];
  for (const s of subs.docs) for (const v of (await s.ref.collection("versions").orderBy("version").get()).docs) rows.push(v.data());
  return rows;
}

async function grades(courseId: string, asgId?: string): Promise<Row[]> {
  const gs = await scoped(db.collection("grades"), courseId, asgId).get();
  return gs.docs.flatMap((g) =>
    Object.entries((g.get("questions") as Record<string, Row> | undefined) ?? {}).map(([qId, q]) => ({
      uid: g.get("uid"),
      courseId: g.get("courseId"),
      asgId: g.get("asgId"),
      qId,
      ...q,
      released: g.get("released") ?? false,
    })),
  );
}

async function editorEvents(courseId: string, asgId?: string): Promise<Row[]> {
  const parents = await scoped(db.collection("editorEvents"), courseId, asgId).get();
  const rows: Row[] = [];
  for (const p of parents.docs) {
    const events = await p.ref.collection("events").orderBy("serverTs").orderBy("seq").get();
    for (const e of events.docs) rows.push({ ...e.data(), courseId: p.get("courseId"), asgId: p.get("asgId"), qId: p.get("qId") });
  }
  return rows;
}

async function materialViews(courseId: string): Promise<Row[]> {
  return (await db.collection("materialViews").where("courseId", "==", courseId).get()).docs.map((d) => d.data());
}

export const exportData = onCall({ secrets: [PSEUDONYM_SALT], timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
  const caller = requireCaller(request);
  if (!hasPower(caller.identity, "export")) throw new HttpsError("permission-denied", "not_allowed");
  const input = parseInput(ExportRequest, request.data);
  if (!input.pseudonymize && !hasPower(caller.identity, "view_identities")) {
    throw new HttpsError("permission-denied", "Exporting with names needs the 'see student names' power.");
  }
  const salt = PSEUDONYM_SALT.value();
  const t = now();
  const folder = `exports/${input.courseId}/${new Date(t).toISOString().replace(/[:.]/g, "-")}`;
  const files: { kind: ExportKind; rows: number; url: string }[] = [];

  for (const kind of input.kinds) {
    let rows: Row[];
    let columns: string[];
    if (kind === "identityMap") {
      const enrolled = await db.collection(`courses/${input.courseId}/enrollments`).get();
      rows = enrolled.docs.map((e) => ({ participant: pseudonym(e.id, salt), uid: e.id, name: e.get("name"), email: e.get("email"), section: e.get("section"), role: e.get("role") }));
      columns = ["participant", "uid", "name", "email", "section", "role"];
    } else {
      const raw =
        kind === "chats" ? await chats(input.courseId, input.asgId)
        : kind === "submissions" ? await submissions(input.courseId, input.asgId)
        : kind === "grades" ? await grades(input.courseId, input.asgId)
        : kind === "editorEvents" ? await editorEvents(input.courseId, input.asgId)
        : await materialViews(input.courseId);
      rows = input.pseudonymize ? raw.map((r) => scrub(r, salt)) : raw;
      columns = EXPORT_COLUMNS[kind].filter((c) => (input.pseudonymize ? c !== "uid" : c !== "participant"));
    }
    const body = input.format === "csv" ? toCsv(rows, columns) : toJsonl(rows);
    const file = storage.bucket().file(`${folder}/${kind}.${input.format}`);
    await file.save(body, { contentType: input.format === "csv" ? "text/csv; charset=utf-8" : "application/x-ndjson" });
    const url = await readUrl(file, { expiresAt: t + 24 * 3600 * 1000 });
    files.push({ kind, rows: rows.length, url });
  }
  await audit(caller.uid, "export", paths.course(input.courseId), { kinds: input.kinds, pseudonymize: input.pseudonymize, asgId: input.asgId ?? null });
  return { files };
});
