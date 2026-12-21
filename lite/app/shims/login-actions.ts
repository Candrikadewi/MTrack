// "Sign out" in the single-file build: end the session and go back to the
// login screen (data in the folder stays).
import { signOutLocal } from "../identity";

export async function logout(): Promise<void> {
  await signOutLocal();
}

export async function login(): Promise<void> {
  return undefined;
}
