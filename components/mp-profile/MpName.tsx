"use client";
import type { ReactNode } from "react";
import { useOpenMpProfile } from "./MpProfileContext";

/** An MP's name that opens their profile pop up. Plain text when there's
 * no noreg to look up. */
export function MpName({
  noreg,
  children,
  className = "",
}: {
  noreg: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  const open = useOpenMpProfile();
  if (!noreg) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      onClick={() => open(noreg)}
      title="Lihat profil MP"
      className={`cursor-pointer rounded text-left underline decoration-slate-300 decoration-dotted underline-offset-4 hover:text-blue-700 hover:decoration-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:decoration-slate-600 dark:hover:text-blue-300 ${className}`}
    >
      {children}
    </button>
  );
}
