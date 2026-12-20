import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || "demo-key",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "demo-platform.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "demo-platform",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "demo-platform.appspot.com",
  appId: env.VITE_FIREBASE_APP_ID || "demo-app",
});

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, "asia-south1");
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// Written out in full so Vite replaces it at build time and production builds drop this block.
if (import.meta.env.VITE_USE_EMULATORS === "true") {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  // Emulator builds only (the branch is removed from production builds): lets the
  // full-stack browser tests sign in as a Google user without the popup. The Auth
  // emulator accepts this unsigned token and still runs the roster blocking functions.
  (window as unknown as { __e2eSignIn: (email: string, name: string) => Promise<unknown> }).__e2eSignIn = (email, name) =>
    signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name })));
}
