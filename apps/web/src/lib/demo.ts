/**
 * Demo accounts shown on the sign-in page of `pnpm demo` builds only (VITE_DEMO=true). They
 * match infra/demo/data.mjs (a unit test checks), and only work against the local emulators.
 */
export const DEMO_ACCOUNTS = [
  { email: "prof.gandhi@pilani.bits-pilani.ac.in", name: "Prof. S. R. Gandhi", label: "Admin" },
  { email: "ojaswi.prakash@pilani.bits-pilani.ac.in", name: "Ojaswi Prakash", label: "Admin" },
  { email: "meera.ta@pilani.bits-pilani.ac.in", name: "Meera Iyer", label: "Teaching assistant" },
  { email: "f20230101@pilani.bits-pilani.ac.in", name: "Aarav Sharma", label: "Student, P1" },
  { email: "f20230102@pilani.bits-pilani.ac.in", name: "Diya Patel", label: "Student, P2" },
  { email: "f20230103@pilani.bits-pilani.ac.in", name: "Kabir Singh", label: "Student, P1" },
] as const;

export const isDemo = import.meta.env.VITE_DEMO === "true";

export function demoSignIn(email: string, name: string): Promise<unknown> {
  const hook = (window as unknown as { __e2eSignIn?: (e: string, n: string) => Promise<unknown> }).__e2eSignIn;
  if (!hook) return Promise.reject(new Error("Demo sign-in is only available in the local demo."));
  return hook(email, name);
}
