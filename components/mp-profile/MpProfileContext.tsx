"use client";
// Lets any MP name in the app open the profile pop up (see MpName).
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { MpProfileModal } from "./MpProfileModal";

const OpenProfileContext = createContext<(noreg: string) => void>(() => {});

export function MpProfileProvider({ children }: { children: ReactNode }) {
  const [noreg, setNoreg] = useState("");
  const open = useCallback((n: string) => setNoreg(n.trim()), []);
  const close = useCallback(() => setNoreg(""), []);
  const value = useMemo(() => open, [open]);
  return (
    <OpenProfileContext.Provider value={value}>
      {children}
      {noreg && <MpProfileModal noreg={noreg} onClose={close} />}
    </OpenProfileContext.Provider>
  );
}

/** Opens the profile pop up for a noreg. */
export function useOpenMpProfile(): (noreg: string) => void {
  return useContext(OpenProfileContext);
}
