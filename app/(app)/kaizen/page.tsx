import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { KaizenPageClient } from "./KaizenPageClient";

export default async function KaizenPage() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "guest") redirect("/dashboard");
  return <KaizenPageClient />;
}
