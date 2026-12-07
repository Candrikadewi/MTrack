// What the pages of the shell share: the folder, the signed-in person, the
// last load, and a way to reload everything from the folder.
import { createContext } from "react";
import type { Session } from "./accounts";
import type { Backend } from "./folder";
import type { Identity } from "./identity";
import type { LoadReport } from "./localdb";

export interface ShellValue {
  report: LoadReport | null;
  backend: Backend | null;
  identity: Identity | null;
  session: Session | null;
  reload: () => Promise<void>;
}

export const ShellContext = createContext<ShellValue>({
  report: null,
  backend: null,
  identity: null,
  session: null,
  reload: async () => undefined,
});
