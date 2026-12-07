// Who is using CAMP Lite in this browser. There is no login: each person
// types their name and picks their role once, and every change they make is
// saved under that name (see storage/events). The role only decides what the
// screens offer — the folder's SharePoint permissions are the real gate.
import type { Role } from "@/lib/roles";

export interface Identity {
  name: string;
  role: Role;
}

const KEY = "camp-lite-user";

export const ROLE_OPTIONS: { value: Role; label: string; note: string }[] = [
  { value: "hr", label: "HR", note: "Review PKWT (Continue/Terminate), verifikasi kandidat" },
  { value: "shop", label: "Shop", note: "Usulkan kandidat (Kontrak), konfirmasi MP diterima" },
  { value: "admin", label: "Admin / PAD", note: "Semua menu, termasuk Upload Center" },
  { value: "guest", label: "Guest", note: "Hanya melihat Dashboard" },
];

export function loadIdentity(): Identity | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && typeof v.name === "string" && ["admin", "hr", "shop", "guest"].includes(v.role)) return v;
  } catch {
    // ignore
  }
  return null;
}

export function saveIdentity(id: Identity): void {
  localStorage.setItem(KEY, JSON.stringify(id));
}

export function signOutLocal(): void {
  localStorage.removeItem(KEY);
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
