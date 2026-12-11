// Who is signed in. Accounts (Noreg, name, role) come from the folder's
// users.json (see accounts.ts); the role decides what the screens offer and
// is checked again when everyone's input is merged.
import type { Role } from "@/lib/roles";
import { rememberSession } from "./accounts";

export interface Identity {
  noreg: string;
  name: string;
  role: Role;
  superadmin: boolean;
}

export const ROLE_OPTIONS: { value: Role; label: string; note: string }[] = [
  { value: "hr", label: "HR", note: "Review PKWT (Continue/Terminate), verifikasi kandidat" },
  { value: "shop", label: "Shop", note: "Usulkan kandidat (Kontrak), konfirmasi MP diterima" },
  { value: "admin", label: "Admin / PAD", note: "Semua menu, termasuk Upload Center" },
  { value: "guest", label: "Guest", note: "Hanya melihat Dashboard" },
];

export async function signOutLocal(): Promise<void> {
  await rememberSession(null);
  sessionStorage.clear();
  window.location.hash = "";
  window.location.reload();
}

/** File-name-safe form of a name ("Andi P." -> "andi-p"). */
export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "user"
  );
}

/** File name for a Noreg's events. */
export function noregFile(noreg: string): string {
  return noreg.replace(/[^A-Za-z0-9_-]/g, "_") || "_";
}
