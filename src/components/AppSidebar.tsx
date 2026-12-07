import { Clock, LayoutDashboard, CalendarDays, FileText, CheckSquare, BarChart3, LogOut, Users, CalendarHeart, CalendarCheck, FolderKanban, Megaphone, Banknote, TrendingUp, BookOpenCheck, IdCard, UserCircle, HandCoins, ClipboardList, Trash2, MessagesSquare } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";

const employeeItems = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "My Attendance", url: "/attendance", icon: CalendarDays },
  { title: "Requests", url: "/ot-requests", icon: FileText },
  { title: "Leave", url: "/leave", icon: CalendarCheck },
  { title: "Reports", url: "/reports", icon: BarChart3 },
  { title: "Team Member Details", url: "/team-member-details", icon: IdCard },
  { title: "Payment", url: "/payment", icon: HandCoins },
  { title: "Notice Board", url: "/notices", icon: Megaphone },
  { title: "Community", url: "/community", icon: MessagesSquare },
  { title: "SOP", url: "/sop", icon: BookOpenCheck },
  { title: "Tasks", url: "/tasks", icon: FolderKanban },
];

const managerItems = [
  { title: "Pending Approvals", url: "/approvals", icon: CheckSquare },
  { title: "Performance Evaluation", url: "/performance-evaluation", icon: ClipboardList },
];

const holidaysItem = { title: "Holidays", url: "/holidays", icon: CalendarHeart };

const adminItems = [
  { title: "Employees", url: "/employees", icon: Users },
  holidaysItem,
];


export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const { user, role, profile, signOut } = useAuth();
  const { t } = useLanguage();

  const isActive = (path: string) => location.pathname === path;
  const isManagerOrAdmin = ["manager", "admin"].includes(role);
  const isAdmin = role === "admin";
  const canPayroll = role === "admin";
  const profileUrl = `/employees/${user?.id}`;

  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>
            <Clock className="mr-2 h-4 w-4" />
            {!collapsed && "WAMS"}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {employeeItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={isActive(item.url)}>
                    <NavLink to={item.url} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <item.icon className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t(item.title)}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              {!isAdmin && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isActive(holidaysItem.url)}>
                    <NavLink to={holidaysItem.url} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <holidaysItem.icon className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t(holidaysItem.title)}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {!isAdmin && user && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isActive(profileUrl)}>
                    <NavLink to={profileUrl} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <UserCircle className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t("Profile")}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {isManagerOrAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel>{!collapsed && t("Management")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {managerItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={isActive(item.url)}>
                      <NavLink to={item.url} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                        <item.icon className="mr-2 h-4 w-4" />
                        {!collapsed && <span>{t(item.title)}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {isAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel>{!collapsed && t("Admin")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {adminItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={isActive(item.url)}>
                      <NavLink to={item.url} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                        <item.icon className="mr-2 h-4 w-4" />
                        {!collapsed && <span>{t(item.title)}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {canPayroll && (
          <SidebarGroup>
            <SidebarGroupLabel>{!collapsed && t("HR")}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isActive("/loans")}>
                    <NavLink to="/loans" end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <Banknote className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t("Loans")}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isActive("/salary-increments")}>
                    <NavLink to="/salary-increments" end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <TrendingUp className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t("Salary Increments")}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={isActive("/trash")}>
                    <NavLink to="/trash" end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <Trash2 className="mr-2 h-4 w-4" />
                      {!collapsed && <span>{t("Trash")}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <div className="p-2">
          {!collapsed && profile && (
            <p className="text-xs text-muted-foreground mb-2 truncate">{profile.full_name || profile.email}</p>
          )}
          <Button variant="ghost" size={collapsed ? "icon" : "sm"} className="w-full" onClick={signOut}>
            <LogOut className="h-4 w-4" />
            {!collapsed && <span className="ml-2">{t("Sign Out")}</span>}
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
