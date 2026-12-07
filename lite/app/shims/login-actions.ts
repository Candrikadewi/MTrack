// "Sign out" in the single-file build: forget who is using this browser and
// go back to the start screen (data in the folder stays).
import { signOutLocal } from "../identity";

export async function logout(): Promise<void> {
  signOutLocal();
}

export async function login(): Promise<void> {
  return undefined;
}
