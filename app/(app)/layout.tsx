import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { RoleProvider } from "@/lib/RoleContext";
import { Sidebar } from "@/components/Sidebar";
import { MobileNav } from "@/components/MobileNav";
import { ToastHost } from "@/components/ui/ToastHost";
import { UpdateNotifier } from "@/components/UpdateNotifier";
import { NavTracker } from "@/components/NavTracker";
import { MigrationNotice } from "@/components/MigrationNotice";
import { MpProfileProvider } from "@/components/mp-profile/MpProfileContext";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  return (
    <RoleProvider role={profile.role}>
      <MpProfileProvider>
        <ToastHost />
        <UpdateNotifier />
        <NavTracker />
        <Sidebar role={profile.role} email={profile.email} />
        <div className="flex min-h-screen flex-col md:pl-64">
          <MobileNav role={profile.role} />
          <main className="flex-1 p-4 md:p-8">
            {profile.role === "admin" && <MigrationNotice />}
            {children}
          </main>
        </div>
      </MpProfileProvider>
    </RoleProvider>
  );
}
