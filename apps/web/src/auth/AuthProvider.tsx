import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import type { Power, Role } from "@platform/shared";
import { auth, db, googleProvider } from "../firebase";
import { friendlyError } from "../lib/errors";

export interface Session {
  user: User;
  role: Role;
  powers: string[];
  name: string;
  courseIds: string[];
  consent: { version: string; accepted: boolean } | null;
}

interface AuthState {
  session: Session | null;
  loading: boolean;
  error: string | null;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  can: (power: Power) => boolean;
}

/** Exported so the preview harness and tests can supply a session. */
export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u);
    if (!u) {
      setSession(null);
      setLoading(false);
    }
  }), []);

  // Live profile: when an admin changes this user's powers, claimsUpdatedAt
  // changes and we refresh the ID token so new claims apply immediately.
  useEffect(() => {
    if (!user) return;
    let lastClaimsUpdate: number | undefined;
    return onSnapshot(
      doc(db, "users", user.uid),
      async (snap) => {
        const data = snap.data() ?? {};
        const claimsUpdatedAt = data.claimsUpdatedAt as number | undefined;
        const forceRefresh = lastClaimsUpdate !== undefined && claimsUpdatedAt !== lastClaimsUpdate;
        lastClaimsUpdate = claimsUpdatedAt;
        const token = await user.getIdTokenResult(forceRefresh);
        setSession({
          user,
          role: (token.claims.role as Role | undefined) ?? "student",
          powers: (token.claims.powers as string[] | undefined) ?? [],
          name: (data.name as string | undefined) ?? user.displayName ?? user.email ?? "",
          courseIds: (data.courseIds as string[] | undefined) ?? [],
          consent: (data.consent as Session["consent"] | undefined) ?? null,
        });
        setLoading(false);
      },
      (err) => {
        setError(friendlyError(err));
        setLoading(false);
      },
    );
  }, [user]);

  const value: AuthState = {
    session,
    loading,
    error,
    async signIn() {
      setError(null);
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        setError(friendlyError(err));
      }
    },
    async signOutUser() {
      await signOut(auth);
    },
    can(power) {
      return canFromClaims(session, power);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/**
 * UI-only check: hides buttons the user cannot use. The server re-checks
 * every action, so a tampered client gains nothing.
 */
export function canFromClaims(session: Pick<Session, "role" | "powers"> | null, power: Power): boolean {
  if (!session) return false;
  if (session.role === "admin") return true;
  return session.role === "ta" && session.powers.includes(power);
}
