import { ReactNode, useEffect } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { NotificationBell } from "@/components/NotificationBell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

const roleLabelKey: Record<string, string> = { admin: "Admin", manager: "Manager", employee: "Employee" };

export function AppLayout({ children }: { children: ReactNode }) {
  const { profile, role } = useAuth();
  const { lang, setLang, t } = useLanguage();

  // Task due-date reminders are meant to go out via a pg_cron job
  // (send_task_reminders, every 5 minutes) set up from a migration — but
  // some Supabase hosting tiers silently refuse to let a migration enable
  // pg_cron, so that schedule may just never be running. Call it as a
  // best-effort fallback whenever anyone has the app open, same pattern as
  // Attendance's own auto_close_stale_attendance fallback.
  useEffect(() => {
    supabase.rpc("send_task_reminders" as any);
    const id = setInterval(() => { supabase.rpc("send_task_reminders" as any); }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full overflow-x-hidden">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-14 flex items-center border-b px-2 sm:px-4 justify-between gap-2 bg-card sticky top-0 z-30">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <SidebarTrigger className="shrink-0 h-9 w-9" />
              <h1 className="text-base sm:text-lg font-semibold truncate">WAMS</h1>
              {profile.id && (
                <div className="hidden md:flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs">{profile.company_wing}</Badge>
                  <Badge variant="outline" className="text-xs capitalize">{t(roleLabelKey[role] ?? "Employee")}</Badge>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Switch language / ভাষা পরিবর্তন করুন"
                onClick={() => setLang(lang === "en" ? "bn" : "en")}
              >
                {lang === "en" ? "বাং" : "EN"}
              </Button>
              <NotificationBell />
            </div>
          </header>
          <main className="flex-1 p-3 sm:p-4 md:p-6 overflow-x-hidden overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
