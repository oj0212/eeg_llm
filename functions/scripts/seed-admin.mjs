// One-time bootstrap: puts the first admins on the roster so they can sign in.
// After that, everyone else is added through the Roster page.
//
// Usage (needs `gcloud auth application-default login` or a service account):
//   GOOGLE_CLOUD_PROJECT=your-project-id pnpm seed:admin ...f@bits.ac.in "Prof. Name" you@bits.ac.in "Your Name"
// Against the emulator:
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GOOGLE_CLOUD_PROJECT=demo-platform pnpm seed:admin ...
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2 !== 0) {
  console.error('Pass pairs of: email "Full Name"');
  process.exit(1);
}
initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
const db = getFirestore();
for (let i = 0; i < args.length; i += 2) {
  const email = args[i].trim().toLowerCase();
  await db.doc(`roster/${email}`).set(
    { email, name: args[i + 1], role: "admin", courseIds: [], sections: {}, active: true },
    { merge: true },
  );
  console.log(`admin on roster: ${email}`);
}
