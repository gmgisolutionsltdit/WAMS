import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { PasswordInput } from "@/components/PasswordInput";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft, Mail, Phone, Calendar, IdCard, Briefcase, UserCheck,
  Users, MapPin, Building2, TrendingUp, DollarSign, FolderKanban, UserCog,
  ClipboardList, Pencil, KeyRound, Trash2, Camera, Clock3, ShieldAlert, Loader2, Plus,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { invokeAdminUserManagement, edgeErrorMessage } from "@/lib/adminUsers";
import EmployeeDocumentsTab from "@/components/EmployeeDocumentsTab";
import { DEFAULT_GRACE_MINUTES, DEFAULT_OFFICE_END, DEFAULT_OFFICE_START } from "@/lib/officeTime";
import { DEFAULT_WORKING_DAYS } from "@/lib/workSchedule";
import { salaryBreakdown as salaryBreakdownOf } from "@/lib/payrollAdjustments";
const SERVICE_STATUS = ["Permanent", "Contractual", "Intern", "Short-Term", "Consultant"];
const EMPLOYEE_STATUS = ["Active", "Inactive", "Resigned"];
const DOW = [
  { v: 0, label: "Sun" }, { v: 1, label: "Mon" }, { v: 2, label: "Tue" }, { v: 3, label: "Wed" },
  { v: 4, label: "Thu" }, { v: 5, label: "Fri" }, { v: 6, label: "Sat" },
];

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  personal_email: string | null;
  official_gmail: string | null;
  official_onedrive: string | null;
  photo_url: string | null;
  department: string | null;
  designation: string | null;
  company_wing: string | null;
  wing_id: string | null;
  service_status: string | null;
  employee_status: string | null;
  joining_date: string | null;
  promotion_date: string | null;
  resign_date: string | null;
  reporting_manager_id: string | null;
  reporting_manager_ids: string[] | null;
  daily_ot_cap: number | null;
  monthly_ot_cap: number | null;
  overtime_scaling: number | null;
  due_time_scaling: number | null;
  base_salary: number | null;
  hourly_overtime_rate: number | null;
  pf_contribution_pct: number | null;
  office_start_time: string | null;
  office_end_time: string | null;
  standard_daily_hours: number | null;
  unpaid_break_minutes: number | null;
  late_grace_minutes: number | null;
  working_days: number[] | null;
  date_of_birth: string | null;
  national_id: string | null;
  passport_number: string | null;
  birth_reg_number: string | null;
  blood_group: string | null;
  religion: string | null;
  father_name: string | null;
  mother_name: string | null;
  present_address: string | null;
  permanent_address: string | null;
  ongoing_education: string | null;
  marital_status: string | null;
  spouse_name: string | null;
  children_count: number | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_name: string | null;
  bank_branch: string | null;
  bank_swift_code: string | null;
  bank_routing_number: string | null;
};

const PERSONAL_INFO_FIELDS: { key: keyof Profile; label: string; type?: "text" | "date" | "number" | "textarea" }[] = [
  { key: "personal_email", label: "Personal Email" },
  { key: "official_gmail", label: "Official Gmail" },
  { key: "official_onedrive", label: "Official OneDrive" },
  { key: "phone", label: "Phone Number" },
  { key: "date_of_birth", label: "Date of Birth", type: "date" },
  { key: "national_id", label: "National ID Number" },
  { key: "passport_number", label: "Passport Number" },
  { key: "birth_reg_number", label: "Birth Registration Number" },
  { key: "blood_group", label: "Blood Group" },
  { key: "religion", label: "Religion" },
  { key: "father_name", label: "Father's Name" },
  { key: "mother_name", label: "Mother's Name" },
  { key: "marital_status", label: "Marital Status" },
  { key: "spouse_name", label: "Spouse's Name" },
  { key: "children_count", label: "Number of Children", type: "number" },
  { key: "ongoing_education", label: "Ongoing Education / Studies" },
  { key: "present_address", label: "Present Address", type: "textarea" },
  { key: "permanent_address", label: "Permanent Address", type: "textarea" },
  { key: "emergency_contact_name", label: "Emergency Contact Name" },
  { key: "emergency_contact_phone", label: "Emergency Contact Mobile" },
  { key: "emergency_contact_relationship", label: "Emergency Contact Relationship" },
  { key: "bank_account_name", label: "Bank Account Name" },
  { key: "bank_account_number", label: "Bank Account Number" },
  { key: "bank_name", label: "Bank Name" },
  { key: "bank_branch", label: "Bank Branch" },
  { key: "bank_swift_code", label: "SWIFT Code" },
  { key: "bank_routing_number", label: "Routing Number" },
];

type Increment = {
  id: string;
  effective_from: string;
  effective_to: string | null;
  base_salary: number;
  increment_amount: number;
  increment_pct: number;
  retention_pct: number | null;
  retention_amount: number | null;
  gross_salary_before: number | null;
  gross_salary_after: number | null;
  cycle_label: string;
  reason: string | null;
};

type DirectReport = {
  id: string;
  full_name: string | null;
  email: string | null;
  designation: string | null;
  photo_url: string | null;
};

type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  project_id: string;
  projects?: { name: string | null; key: string | null } | null;
};

type WingRow = { id: string; name: string; code: string; active: boolean };
type LeaveType = {
  id: string; name: string; code: string; color: string;
  annual_quota: number; half_day_allowed: boolean; is_paid: boolean; active: boolean;
  sandwich_leave: boolean;
};

const fmt = (v: string | null | undefined) => (v && v.trim() ? v : "—");
const fmtDate = (d: string | null | undefined) =>
  d ? format(new Date(d), "MMM d, yyyy") : "—";
const fmtMoney = (n: number | null | undefined, currency = "BDT") =>
  n == null || isNaN(Number(n)) ? "—" : `${currency} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const initialsOf = (name?: string | null, email?: string | null) =>
  (name || email || "?").slice(0, 2).toUpperCase();

const Row = ({
  icon: Icon, label, value,
}: { icon: any; label: string; value: React.ReactNode }) => (
  <div className="flex items-start gap-3">
    <Icon className="h-4 w-4 mt-1 text-muted-foreground shrink-0" />
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium break-words">{value}</div>
    </div>
  </div>
);

const statusVariant = (s: string): "default" | "secondary" | "outline" | "destructive" => {
  switch (s) {
    case "done":
    case "completed": return "default";
    case "in_progress": return "secondary";
    case "blocked": return "destructive";
    default: return "outline";
  }
};

const EmployeeProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, role: viewerRole, signOut } = useAuth();
  const { t } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<string>("employee");
  const [deleting, setDeleting] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [manager, setManager] = useState<{ id: string; name: string } | null>(null);
  const [increments, setIncrements] = useState<Increment[]>([]);
  const [reports, setReports] = useState<DirectReport[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [showReports, setShowReports] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [personalForm, setPersonalForm] = useState<Partial<Profile>>({});
  const [reloadKey, setReloadKey] = useState(0);

  const isSelf = !!user && user.id === id;
  const isAdmin = viewerRole === "admin";
  const isDirectManager = viewerRole === "manager" && !!user && !!profile && (
    profile.reporting_manager_id === user.id
    || (profile.reporting_manager_ids || []).includes(user.id)
  );
  const canManageThisEmployee = isAdmin || isDirectManager || isSelf;

  // ---- Editable "Overview" fields (formerly the Edit Employee popup) ----
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingOverview, setSavingOverview] = useState(false);
  const [grossSalaryInput, setGrossSalaryInput] = useState("");
  const [savingGrossSalary, setSavingGrossSalary] = useState(false);
  const [managers, setManagers] = useState<{ id: string; full_name: string | null; email: string | null }[]>([]);
  const [wings, setWings] = useState<WingRow[]>([]);
  const [wingDesignations, setWingDesignations] = useState<{ id: string; wing_id: string; title: string }[]>([]);
  // Every wing this employee belongs to, in selection order — the first one
  // is the "primary" wing (overviewForm.wing_id/company_wing), which keeps
  // driving attendance/payroll/overtime/holiday calculations unchanged.
  const [wingIds, setWingIds] = useState<string[]>([]);
  const [addWingOpen, setAddWingOpen] = useState(false);
  const [newWing, setNewWing] = useState({ name: "", code: "" });
  const [savingWing, setSavingWing] = useState(false);
  const [manageWingsOpen, setManageWingsOpen] = useState(false);
  const [manageDesignationsOpen, setManageDesignationsOpen] = useState(false);
  const [newDesignationTitle, setNewDesignationTitle] = useState("");
  const [savingDesignation, setSavingDesignation] = useState(false);
  const [overviewForm, setOverviewForm] = useState({
    full_name: "", email: "", phone: "", department: "", designation: "",
    photo_url: "", wing_id: "", company_wing: "GMGI",
    role: "employee" as string, reporting_manager_ids: [] as string[],
    service_status: "Permanent", employee_status: "Active",
    joining_date: "", promotion_date: "", resign_date: "",
    daily_ot_cap: "4", monthly_ot_cap: "40",
    office_start_time: DEFAULT_OFFICE_START, office_end_time: DEFAULT_OFFICE_END,
    standard_daily_hours: "8", unpaid_break_minutes: "60",
    late_grace_minutes: String(DEFAULT_GRACE_MINUTES),
    overtime_scaling: "1", due_time_scaling: "1",
    working_days: [...DEFAULT_WORKING_DAYS] as number[],
  });
  // Additional Joining/Promotion dates beyond the primary one above — an
  // employee can rejoin or be promoted more than once over their career.
  const [extraJoiningDates, setExtraJoiningDates] = useState<string[]>([]);
  const [extraPromotionDates, setExtraPromotionDates] = useState<string[]>([]);

  // ---- Editable "Projects & Tasks" assignment — admin only ----
  const [projects, setProjects] = useState<{ id: string; name: string; key: string }[]>([]);
  const [memberProjectIds, setMemberProjectIds] = useState<string[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [savingProjects, setSavingProjects] = useState(false);

  // ---- Editable "Team" (Leave Defaults) — admin only, org-wide ----
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [savingLeave, setSavingLeave] = useState(false);
  // Per-employee override of a leave type's quota — undefined means "no
  // override row", "" means the admin cleared the input but hasn't saved
  // yet; both mean "use the org-wide default above".
  const [quotaOverrides, setQuotaOverrides] = useState<Record<string, string>>({});

  const [activeTab, setActiveTab] = useState("overview");

  // ---- Single page-wide Save ----
  const [savingAll, setSavingAll] = useState(false);

  const savePersonalInfoAll = async (): Promise<boolean> => {
    if (!id || !(isSelf || isAdmin)) return true;
    const payload: Record<string, unknown> = {};
    for (const field of PERSONAL_INFO_FIELDS) {
      const raw = personalForm[field.key];
      payload[field.key as string] = field.type === "number"
        ? (raw === "" || raw == null ? null : Number(raw))
        : ((raw as string) || null);
    }
    const { error } = await supabase.from("profiles").update(payload as never).eq("id", id);
    if (error) { toast.error(error.message); return false; }
    toast.success("Personal information saved");
    setProfile((p) => (p ? ({ ...p, ...payload } as Profile) : p));
    return true;
  };

  const saveAllInfo = async () => {
    setSavingAll(true);
    try {
      const r1 = canManageThisEmployee ? await saveOverview() : true;
      const r2 = (isSelf || isAdmin) ? await savePersonalInfoAll() : true;
      const r3 = isAdmin ? await saveGrossSalary() : true;
      const r4 = isAdmin ? await saveProjectAssignment() : true;
      const r5 = isAdmin ? await saveLeaveDefaults() : true;
      if (!(r1 && r2 && r3 && r4 && r5)) {
        // At least one section failed to save; the relevant toast already explains why.
      }
    } finally {
      setSavingAll(false);
    }
  };

  const handleTabChange = (next: string) => {
    if (next === activeTab) return;
    setActiveTab(next);
  };

  const fetchProfile = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const [{ data: p, error: pErr }, { data: r }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", id).maybeSingle(),
    ]);
    if (pErr || !p) {
      setError(pErr?.message || "Employee not found");
      setLoading(false);
      return;
    }
    setProfile(p as Profile);
    setPersonalForm(p as Profile);
    setGrossSalaryInput(String(p.base_salary ?? 0));
    setRole((r?.role as string) || "employee");
    setOverviewForm({
      full_name: p.full_name || "", email: p.email || "", phone: p.phone || "",
      department: p.department || "", designation: p.designation || "",
      photo_url: p.photo_url || "", wing_id: p.wing_id || "", company_wing: p.company_wing || "GMGI",
      role: (r?.role as string) || "employee",
      reporting_manager_ids: p.reporting_manager_ids?.length
        ? p.reporting_manager_ids
        : (p.reporting_manager_id ? [p.reporting_manager_id] : []),
      service_status: p.service_status || "Permanent",
      employee_status: p.employee_status || "Active",
      joining_date: p.joining_date || "", promotion_date: p.promotion_date || "", resign_date: p.resign_date || "",
      daily_ot_cap: String(p.daily_ot_cap ?? 4), monthly_ot_cap: String(p.monthly_ot_cap ?? 40),
      overtime_scaling: String(p.overtime_scaling ?? 1), due_time_scaling: String(p.due_time_scaling ?? 1),
      office_start_time: (p.office_start_time || DEFAULT_OFFICE_START).slice(0, 5),
      office_end_time: (p.office_end_time || DEFAULT_OFFICE_END).slice(0, 5),
      standard_daily_hours: String(p.standard_daily_hours ?? 8),
      unpaid_break_minutes: String(p.unpaid_break_minutes ?? 60),
      late_grace_minutes: String(p.late_grace_minutes ?? DEFAULT_GRACE_MINUTES),
      working_days: p.working_days?.length ? p.working_days.map(Number) : [...DEFAULT_WORKING_DAYS],
    });
    const [mgrRes, incRes, repRes, taskRes, dateHistRes, wingMemberRes] = await Promise.all([
      p.reporting_manager_id
        ? supabase.from("profiles").select("id, full_name, email").eq("id", p.reporting_manager_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("salary_increments").select("*").eq("user_id", id).order("effective_from", { ascending: false }),
      supabase.from("profiles").select("id, full_name, email, designation, photo_url").eq("reporting_manager_id", id),
      supabase.from("tasks")
        .select("id, title, status, priority, due_date, project_id, projects(name, key)")
        .eq("assignee_id", id)
        .eq("archived", false)
        .order("updated_at", { ascending: false })
        .limit(50),
      supabase.from("employee_date_history").select("date_type, date").eq("user_id", id).order("date", { ascending: true }),
      supabase.from("profile_wings").select("wing_id").eq("profile_id", id),
    ]);
    const m: any = mgrRes.data;
    setManager(m ? { id: m.id, name: m.full_name || m.email || "—" } : null);
    setIncrements((incRes.data as Increment[]) || []);
    setReports((repRes.data as DirectReport[]) || []);
    setTasks((taskRes.data as any[]) || []);
    const dateHist = (dateHistRes.data as { date_type: string; date: string }[]) || [];
    setExtraJoiningDates(dateHist.filter((d) => d.date_type === "joining").map((d) => d.date));
    setExtraPromotionDates(dateHist.filter((d) => d.date_type === "promotion").map((d) => d.date));
    const memberWingIds = (wingMemberRes.data || []).map((r: { wing_id: string }) => r.wing_id);
    setWingIds(p.wing_id ? [p.wing_id, ...memberWingIds.filter((wid: string) => wid !== p.wing_id)] : memberWingIds);
    setLoading(false);
  }, [id]);

  useEffect(() => { fetchProfile(); }, [fetchProfile, reloadKey]);

  const fetchDesignations = useCallback(async () => {
    const { data: designationRows } = await supabase
      .from("wing_designations")
      .select("id, wing_id, title")
      .order("position", { ascending: true });
    setWingDesignations((designationRows || []) as { id: string; wing_id: string; title: string }[]);
  }, []);

  // Data needed only for editing: managers/wings (Overview), projects (Projects & Tasks), leave types (Team).
  useEffect(() => {
    if (!canManageThisEmployee || !id) return;
    (async () => {
      const [{ data: mgrs }, { data: wingRows }, { data: projectRows }, { data: memberRows }, { data: leaveTypeRows }, { data: quotaRows }] = await Promise.all([
        supabase.rpc("manager_candidates"),
        supabase.from("company_wings").select("id, name, code, active").order("name", { ascending: true }),
        supabase.from("projects").select("id, name, key").eq("archived", false).order("name", { ascending: true }),
        supabase.from("project_members").select("project_id").eq("user_id", id),
        supabase.from("leave_types").select("*").order("name"),
        supabase.from("employee_leave_quotas" as any).select("leave_type_id, annual_quota").eq("user_id", id),
      ]);
      setManagers(mgrs || []);
      setWings((wingRows || []) as WingRow[]);
      setProjects((projectRows || []) as { id: string; name: string; key: string }[]);
      const ids = (memberRows || []).map((m: { project_id: string }) => m.project_id);
      setMemberProjectIds(ids);
      setSelectedProjectIds(ids);
      setLeaveTypes((leaveTypeRows || []) as LeaveType[]);
      const overrides: Record<string, string> = {};
      ((quotaRows || []) as { leave_type_id: string; annual_quota: number }[]).forEach((q) => {
        overrides[q.leave_type_id] = String(q.annual_quota);
      });
      setQuotaOverrides(overrides);
      await fetchDesignations();
    })();
  }, [canManageThisEmployee, id, fetchDesignations]);

  const addDesignation = async () => {
    const title = newDesignationTitle.trim();
    if (!title || !overviewForm.wing_id) return;
    setSavingDesignation(true);
    const nextPosition = wingDesignations.filter((d) => d.wing_id === overviewForm.wing_id).length;
    const { error } = await supabase.from("wing_designations").insert({
      wing_id: overviewForm.wing_id,
      title,
      position: nextPosition,
    });
    setSavingDesignation(false);
    if (error) { toast.error(error.message); return; }
    setNewDesignationTitle("");
    await fetchDesignations();
  };

  const removeDesignation = async (designationId: string) => {
    const { error } = await supabase.from("wing_designations").delete().eq("id", designationId);
    if (error) { toast.error(error.message); return; }
    await fetchDesignations();
  };

  const activeWings = wings.filter((w) => w.active);

  const handleCreateWing = async () => {
    const name = newWing.name.trim();
    const code = (newWing.code.trim() || name.slice(0, 4)).toUpperCase();
    if (!name) { toast.error("Wing name is required"); return; }
    setSavingWing(true);
    try {
      const { data, error } = await supabase.from("company_wings").insert({ name, code, active: true }).select("id, name, code, active").single();
      if (error) { toast.error(error.message); return; }
      const created = data as WingRow;
      setWings((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewWing({ name: "", code: "" });
      setAddWingOpen(false);
      toast.success(`Wing "${created.name}" created`);
    } finally {
      setSavingWing(false);
    }
  };

  const removeWing = async (wingId: string) => {
    const { error } = await supabase.from("company_wings").delete().eq("id", wingId);
    if (error) { toast.error(error.message || "Couldn't delete this wing — it may still be assigned to employees."); return; }
    setWings((prev) => prev.filter((w) => w.id !== wingId));
    toast.success("Wing removed");
  };

  const goBack = () => {
    if (window.history.length > 1) navigate(-1); else navigate("/employees");
  };

  const handlePhotoSelect = async (file: File) => {
    if (!id) return;
    if (!file.type.startsWith("image/")) { toast.error("Please select an image"); return; }
    if (file.size > 3 * 1024 * 1024) { toast.error("Image must be under 3MB"); return; }
    setUploadingPhoto(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      setOverviewForm((f) => ({ ...f, photo_url: pub.publicUrl }));
      await supabase.from("profiles").update({ photo_url: pub.publicUrl }).eq("id", id);
      setProfile((p) => (p ? { ...p, photo_url: pub.publicUrl } : p));
      toast.success("Photo uploaded");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Block marking an employee Resigned while they still owe an outstanding
  // Personal Advance (remaining_balance > 0) or have an unsettled Expense
  // Advance (pending/approved, not yet settled or converted) — the balance
  // must be cleared first.
  const checkOutstandingAdvance = async (): Promise<boolean> => {
    if (!id) return false;
    const [{ data: pa }, { data: ea }] = await Promise.all([
      supabase.from("personal_advances").select("id").eq("user_id", id).eq("status", "approved").gt("remaining_balance", 0).limit(1),
      supabase.from("expense_advances").select("id").eq("user_id", id).in("status", ["pending", "approved"]).limit(1),
    ]);
    return !!(pa && pa.length > 0) || !!(ea && ea.length > 0);
  };

  const saveOverview = async (): Promise<boolean> => {
    if (!id || !overviewForm.full_name.trim()) { toast.error("Name is required"); return false; }
    if (isAdmin && !overviewForm.email.trim()) { toast.error("Email is required"); return false; }
    if (overviewForm.employee_status === "Resigned" && profile?.employee_status !== "Resigned") {
      if (await checkOutstandingAdvance()) {
        toast.error("Cannot mark as Resigned: this employee has an outstanding Personal or Expense Advance. Settle it under Payment first.");
        return false;
      }
    }
    setSavingOverview(true);
    try {
      const newEmail = overviewForm.email.trim().toLowerCase();
      if (isAdmin && newEmail && newEmail !== (profile?.email || "").toLowerCase()) {
        const { data, error: emailErr } = await invokeAdminUserManagement({
          body: { action: "update_email", user_id: id, email: newEmail },
        });
        if (emailErr || (data as { error?: string } | null)?.error) {
          toast.error(await edgeErrorMessage(emailErr, data, "Email update failed"), { duration: 8000 });
          return false;
        }
      }
      const selectedWing = wings.find((w) => w.id === overviewForm.wing_id);
      const profilePayload: any = {
        full_name: overviewForm.full_name,
        phone: overviewForm.phone || null,
        department: overviewForm.department || null,
        designation: overviewForm.designation || null,
        photo_url: overviewForm.photo_url || null,
        wing_id: overviewForm.wing_id || null,
        company_wing: (selectedWing?.name || overviewForm.company_wing) as any,
        service_status: overviewForm.service_status as any,
        employee_status: overviewForm.employee_status as any,
        joining_date: overviewForm.joining_date || null,
        promotion_date: overviewForm.promotion_date || null,
        resign_date: overviewForm.resign_date || null,
        daily_ot_cap: parseFloat(overviewForm.daily_ot_cap) || 4,
        monthly_ot_cap: parseFloat(overviewForm.monthly_ot_cap) || 40,
        overtime_scaling: parseFloat(overviewForm.overtime_scaling) || 1,
        due_time_scaling: parseFloat(overviewForm.due_time_scaling) || 1,
        office_start_time: `${overviewForm.office_start_time}:00`,
        office_end_time: `${overviewForm.office_end_time}:00`,
        standard_daily_hours: parseFloat(overviewForm.standard_daily_hours) || 8,
        unpaid_break_minutes: parseInt(overviewForm.unpaid_break_minutes, 10) || 0,
        late_grace_minutes: parseInt(overviewForm.late_grace_minutes, 10) || 0,
        working_days: overviewForm.working_days.length ? [...overviewForm.working_days].sort((a, b) => a - b) : [...DEFAULT_WORKING_DAYS],
      };
      if (isAdmin) {
        profilePayload.reporting_manager_id = overviewForm.reporting_manager_ids[0] || null;
        profilePayload.reporting_manager_ids = overviewForm.reporting_manager_ids;
      }
      const { error } = await supabase.from("profiles").update(profilePayload).eq("id", id);
      if (error) { toast.error(error.message); return false; }
      if (isAdmin) {
        const { data: existing } = await supabase.from("user_roles").select("id").eq("user_id", id).maybeSingle();
        if (existing) await supabase.from("user_roles").update({ role: overviewForm.role as any }).eq("user_id", id);
        else await supabase.from("user_roles").insert({ user_id: id, role: overviewForm.role as any });
      }
      // Re-sync the extra Joining/Promotion dates — admin only (RLS also
      // enforces this; the client check just avoids a pointless round trip
      // for a manager/self save, since they can't add or remove these).
      // Simplest consistent approach is replace-all rather than diffing.
      if (isAdmin) {
        await supabase.from("employee_date_history").delete().eq("user_id", id).in("date_type", ["joining", "promotion"]);
        const extraRows = [
          ...extraJoiningDates.filter(Boolean).map((date) => ({ user_id: id, date_type: "joining", date, created_by: user?.id })),
          ...extraPromotionDates.filter(Boolean).map((date) => ({ user_id: id, date_type: "promotion", date, created_by: user?.id })),
        ];
        if (extraRows.length) await supabase.from("employee_date_history").insert(extraRows);

        // Re-sync wing memberships — admin only (RLS also enforces this).
        await supabase.from("profile_wings").delete().eq("profile_id", id);
        if (wingIds.length) {
          await supabase.from("profile_wings").insert(wingIds.map((wing_id) => ({ profile_id: id, wing_id })));
        }
      }
      toast.success("Profile updated");
      setReloadKey((k) => k + 1);
      return true;
    } finally {
      setSavingOverview(false);
    }
  };

  const saveGrossSalary = async (): Promise<boolean> => {
    if (!id || !isAdmin) return true;
    const amount = parseFloat(grossSalaryInput);
    if (!Number.isFinite(amount) || amount < 0) { toast.error("Enter a valid gross salary"); return false; }
    setSavingGrossSalary(true);
    try {
      const { error } = await supabase.from("profiles").update({ base_salary: amount }).eq("id", id);
      if (error) { toast.error(error.message); return false; }
      setProfile((p) => (p ? { ...p, base_salary: amount } : p));
      toast.success("Gross salary updated");
      return true;
    } finally {
      setSavingGrossSalary(false);
    }
  };

  const saveProjectAssignment = async (): Promise<boolean> => {
    if (!id) return false;
    setSavingProjects(true);
    try {
      const added = selectedProjectIds.filter((pid) => !memberProjectIds.includes(pid));
      const removed = memberProjectIds.filter((pid) => !selectedProjectIds.includes(pid));
      if (added.length) {
        const { error } = await supabase
          .from("project_members")
          .upsert(added.map((project_id) => ({ project_id, user_id: id })), { onConflict: "project_id,user_id" });
        if (error) { toast.error(`Project assignment failed: ${error.message}`); return false; }
      }
      if (removed.length) {
        const { error } = await supabase
          .from("project_members")
          .delete()
          .eq("user_id", id)
          .in("project_id", removed);
        if (error) { toast.error(`Project removal failed: ${error.message}`); return false; }
      }
      setMemberProjectIds(selectedProjectIds);
      toast.success("Project assignment updated");
      return true;
    } finally {
      setSavingProjects(false);
    }
  };

  const updateLeaveType = (ltId: string, patch: Partial<LeaveType>) => {
    setLeaveTypes((prev) => prev.map((lt) => (lt.id === ltId ? { ...lt, ...patch } : lt)));
  };

  const saveLeaveDefaults = async (): Promise<boolean> => {
    if (!id || !user) return true;
    setSavingLeave(true);
    const updates = leaveTypes.map((lt) =>
      supabase.from("leave_types").update({
        annual_quota: Number(lt.annual_quota) || 0,
        half_day_allowed: lt.half_day_allowed,
        is_paid: lt.is_paid,
        color: lt.color,
        sandwich_leave: lt.sandwich_leave,
      }).eq("id", lt.id)
    );
    const overrideOps = leaveTypes.map((lt) => {
      const raw = quotaOverrides[lt.id];
      if (raw === undefined || raw === "") {
        return supabase.from("employee_leave_quotas" as any).delete().eq("user_id", id).eq("leave_type_id", lt.id);
      }
      return supabase.from("employee_leave_quotas" as any).upsert({
        user_id: id, leave_type_id: lt.id, annual_quota: Number(raw) || 0, updated_by: user.id,
      }, { onConflict: "user_id,leave_type_id" });
    });
    const results = await Promise.all([...updates, ...overrideOps]);
    const firstErr = results.find((r) => r.error);
    setSavingLeave(false);
    if (firstErr?.error) { toast.error(firstErr.error.message); return false; }
    toast.success("Leave defaults updated");
    return true;
  };

  const handleChangePassword = async () => {
    if (!id || !profile) return;
    if (!newPassword || newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setChangingPassword(true);
    try {
      const { data, error } = await invokeAdminUserManagement({
        body: { action: "reset_password", user_id: id, new_password: newPassword },
      });
      if (error || (data as any)?.error) {
        toast.error(await edgeErrorMessage(error, data, "Password change failed"), { duration: 8000 });
        return;
      }
      toast.success("Password changed");
      setChangePasswordOpen(false);
      setNewPassword("");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    if (await checkOutstandingAdvance()) {
      toast.error("Cannot delete: this employee has an outstanding Personal or Expense Advance. Settle it under Payment first.");
      return;
    }
    setDeleting(true);
    try {
      const { data, error } = await invokeAdminUserManagement({
        body: { action: "delete_user", user_id: id },
      });
      if (error || (data as any)?.error) {
        toast.error(await edgeErrorMessage(error, data, "Delete failed"), { duration: 8000 });
        return;
      }
      toast.success(isSelf ? "Your account has been deleted" : "Employee deleted");
      if (isSelf) {
        await signOut();
        navigate("/login");
      } else {
        navigate(isAdmin ? "/employees" : "/profile");
      }
    } finally {
      setDeleting(false);
    }
  };

  const salaryBreakdown = useMemo(
    () => salaryBreakdownOf(Number(profile?.base_salary || 0)),
    [profile],
  );

  if (loading) {
    // Keep the back button in place instead of blanking the whole panel to
    // a lone centered message — less jarring when switching into a profile
    // from the sidebar.
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={goBack}><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        <Card>
          <CardContent className="p-8 flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading profile…
          </CardContent>
        </Card>
      </div>
    );
  }
  if (error || !profile) {
    return (
      <Card>
        <CardContent className="p-8 text-center space-y-3">
          <p className="text-destructive">{error || "Employee not found"}</p>
          <Button variant="outline" onClick={goBack}><ArrowLeft className="h-4 w-4 mr-1" /> Back to Directory</Button>
        </CardContent>
      </Card>
    );
  }

  const initials = initialsOf(profile.full_name, profile.email);
  const statusClass =
    profile.employee_status === "Active"
      ? "bg-green-100 text-green-700 border-green-300"
      : profile.employee_status === "Resigned"
      ? "bg-red-100 text-red-700 border-red-300"
      : "bg-gray-100 text-gray-700 border-gray-300";

  const reportCount = reports.length;

  return (
    <div className="space-y-4">
      <div>
        <Button variant="outline" size="sm" onClick={goBack}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Directory
        </Button>
      </div>

      {/* Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Avatar className="h-24 w-24">
              <AvatarImage src={profile.photo_url || undefined} />
              <AvatarFallback className="text-2xl">{initials}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-bold truncate">{fmt(profile.full_name)}</h1>
              <p className="text-muted-foreground">{fmt(profile.designation)}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {profile.department && <Badge variant="outline">{profile.department}</Badge>}
                {/* Shows the Overview tab's own live Wing selection, not the
                    last-saved profile.company_wing — so ticking a different
                    Wing checkbox below is reflected here immediately instead
                    of only after Save, which otherwise looked like the two
                    disagreed. */}
                {overviewForm.company_wing && <Badge variant="secondary">{overviewForm.company_wing}</Badge>}
                <Badge variant="outline" className={statusClass}>{fmt(profile.employee_status)}</Badge>
                <Badge>{role}</Badge>
              </div>
            </div>

            {reportCount > 0 && (
              <button
                type="button"
                onClick={() => setShowReports(true)}
                className="rounded-lg border bg-card hover:bg-accent transition-colors p-4 text-left min-w-[180px] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-2 text-muted-foreground text-xs">
                  <UserCog className="h-4 w-4" /> Employees Reporting
                </div>
                <div className="text-3xl font-bold mt-1">{reportCount}</div>
                <div className="text-xs text-primary mt-1">Click to view list →</div>
              </button>
            )}

            {canManageThisEmployee && (
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" onClick={saveAllInfo} disabled={savingAll}>
                  {savingAll ? "Saving..." : "Save"}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="grid h-auto grid-cols-2 gap-1 sm:grid-cols-7 w-full sm:w-auto">
          <TabsTrigger value="overview" className="whitespace-normal">Overview</TabsTrigger>
          <TabsTrigger value="personal" className="whitespace-normal">Personal Info</TabsTrigger>
          <TabsTrigger value="financial" className="whitespace-normal">Financial</TabsTrigger>
          <TabsTrigger value="tasks" className="whitespace-normal">Projects & Tasks</TabsTrigger>
          <TabsTrigger value="team" className="whitespace-normal">Team</TabsTrigger>
          <TabsTrigger value="setup" className="whitespace-normal">Setup</TabsTrigger>
          <TabsTrigger value="documents" className="whitespace-normal">Contract Documents</TabsTrigger>
        </TabsList>

        {/* OVERVIEW */}
        <TabsContent value="overview" className="mt-4 space-y-4">
          {canManageThisEmployee && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2"><Pencil className="h-4 w-4" /> {t("Edit Profile")}</CardTitle>
                    <CardDescription>Basic info, role &amp; reporting. Work schedule is under the Setup tab.</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16">
                    <AvatarImage src={overviewForm.photo_url || undefined} />
                    <AvatarFallback>{(overviewForm.full_name || "?").slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div>
                    <input
                      id="profile-photo-input"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handlePhotoSelect(f); }}
                    />
                    <Button size="sm" variant="outline" disabled={uploadingPhoto}
                      onClick={() => document.getElementById("profile-photo-input")?.click()}>
                      <Camera className="mr-1 h-4 w-4" />
                      {uploadingPhoto ? "Uploading…" : "Upload Photo"}
                    </Button>
                    <p className="text-xs text-muted-foreground mt-1">JPG / PNG, up to 3MB</p>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <Label className="text-xs">Full Name *</Label>
                    <Input className="mt-1" value={overviewForm.full_name} onChange={(e) => setOverviewForm((f) => ({ ...f, full_name: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Email</Label>
                    <Input
                      type="email"
                      className="mt-1"
                      value={overviewForm.email}
                      disabled={!isAdmin}
                      onChange={(e) => setOverviewForm((f) => ({ ...f, email: e.target.value }))}
                    />
                    {!isAdmin && <p className="text-xs text-muted-foreground mt-1">Only an admin can change the login email.</p>}
                  </div>
                  <div>
                    <Label className="text-xs">Phone</Label>
                    <Input className="mt-1" value={overviewForm.phone} onChange={(e) => setOverviewForm((f) => ({ ...f, phone: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Department</Label>
                    <Input className="mt-1" value={overviewForm.department} onChange={(e) => setOverviewForm((f) => ({ ...f, department: e.target.value }))} />
                  </div>

                  <div className="md:col-span-2">
                    <Label className="text-xs">Wing &amp; Designation</Label>
                    <div className="grid gap-3 md:grid-cols-2 mt-1">
                      <div>
                        <Label className="text-xs">Wing</Label>
                        <div className="relative">
                        <div className={`flex flex-wrap gap-3 rounded-md border p-2 mt-1 ${isAdmin ? "pr-16" : ""}`}>
                          {activeWings.length === 0 ? (
                            <span className="text-xs text-muted-foreground">No wings yet — use Manage to add one.</span>
                          ) : (
                            activeWings.map((w) => (
                              <label key={w.id} className="flex items-center gap-1.5 text-sm">
                                <Checkbox
                                  checked={wingIds.includes(w.id)}
                                  disabled={!isAdmin}
                                  onCheckedChange={() => {
                                    if (!isAdmin) return;
                                    const nextIds = wingIds.includes(w.id)
                                      ? wingIds.filter((x) => x !== w.id)
                                      : [...wingIds, w.id];
                                    setWingIds(nextIds);
                                    // The first checked wing is the primary one — it
                                    // keeps driving attendance/payroll/overtime/holiday
                                    // calculations unchanged.
                                    const primaryId = nextIds[0] || "";
                                    const selectedWing = wings.find((x) => x.id === primaryId);
                                    const validTitles = wingDesignations.filter((d) => d.wing_id === primaryId).map((d) => d.title);
                                    setOverviewForm((f) => ({
                                      ...f,
                                      wing_id: primaryId,
                                      company_wing: selectedWing?.name || f.company_wing,
                                      designation: validTitles.length === 0 || validTitles.includes(f.designation) ? f.designation : "",
                                    }));
                                  }}
                                />
                                {w.name}
                              </label>
                            ))
                          )}
                        </div>
                        {isAdmin && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="absolute right-2 top-2 h-auto p-0 text-xs"
                            onClick={() => setManageWingsOpen(true)}
                          >
                            Manage
                          </Button>
                        )}
                        </div>
                        {!isAdmin && <p className="text-xs text-muted-foreground mt-1">Only an admin can change wing membership.</p>}
                      </div>
                      <div>
                        <Label className="text-xs">Designation</Label>
                        <div className="relative">
                          {(() => {
                            const designationOptions = wingDesignations.filter((d) => d.wing_id === overviewForm.wing_id);
                            const showManage = isAdmin && overviewForm.wing_id;
                            return designationOptions.length > 0 ? (
                              <Select

                                value={overviewForm.designation || ""}
                                onValueChange={(v) => setOverviewForm((f) => ({ ...f, designation: v }))}
                              >
                                <SelectTrigger className={showManage ? "pr-16" : undefined}>
                                  <SelectValue placeholder="Select designation" />
                                </SelectTrigger>
                                <SelectContent>
                                  {designationOptions.map((d) => (
                                    <SelectItem key={d.id} value={d.title}>{d.title}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                className={showManage ? "pr-16" : undefined}
                                value={overviewForm.designation}
                                onChange={(e) => setOverviewForm((f) => ({ ...f, designation: e.target.value }))}
                              />
                            );
                          })()}
                          {isAdmin && overviewForm.wing_id && (
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              className="absolute right-2 top-1/2 -translate-y-1/2 h-auto p-0 text-xs"
                              onClick={() => setManageDesignationsOpen(true)}
                            >
                              Manage
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {
                    <div className="md:col-span-2">
                      <Label className="text-xs">Role &amp; Reporting To {!isAdmin && <span className="text-muted-foreground">(admin only)</span>}</Label>
                      {isAdmin ? (
                        <div className="grid gap-3 md:grid-cols-2 mt-1">
                          <div>
                            <Label className="text-xs">Role</Label>
                            <Select

                              value={overviewForm.role}
                              onValueChange={(v) => setOverviewForm((f) => ({ ...f, role: v, reporting_manager_ids: v === "admin" ? [] : f.reporting_manager_ids }))}
                            >
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="admin">Admin</SelectItem>
                                <SelectItem value="manager">Manager / Reporting Boss</SelectItem>
                                <SelectItem value="employee">Employee</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-xs">Reporting To</Label>
                            {overviewForm.role === "admin" ? (
                              <p className="text-xs text-muted-foreground rounded-md border p-2">Admins have no reporting manager.</p>
                            ) : (
                              <div className="rounded-md border p-2 max-h-32 overflow-y-auto space-y-1">
                                {managers.filter((m) => m.id !== id).length === 0 ? (
                                  <p className="text-xs text-muted-foreground px-1">No managers/admins available</p>
                                ) : managers.filter((m) => m.id !== id).map((m) => (
                                  <label key={m.id} className="flex items-center gap-2 text-sm px-1 py-0.5">
                                    <Checkbox

                                      checked={overviewForm.reporting_manager_ids.includes(m.id)}
                                      onCheckedChange={() =>
                                        setOverviewForm((f) => ({
                                          ...f,
                                          reporting_manager_ids: f.reporting_manager_ids.includes(m.id)
                                            ? f.reporting_manager_ids.filter((x) => x !== m.id)
                                            : [...f.reporting_manager_ids, m.id],
                                        }))
                                      }
                                    />
                                    {m.full_name || m.email}
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2 mt-1">
                          <div className="text-sm font-medium py-2 min-h-[2.25rem] flex items-center capitalize">{fmt(role)}</div>
                          <div>
                            <Label className="text-xs">Reporting To</Label>
                            {role === "admin" ? (
                              <p className="text-xs text-muted-foreground rounded-md border p-2">Admins have no reporting manager.</p>
                            ) : (
                              <div className="rounded-md border p-2 max-h-32 overflow-y-auto space-y-1">
                                {managers.filter((m) => m.id !== id).length === 0 ? (
                                  <p className="text-xs text-muted-foreground px-1">No managers/admins available</p>
                                ) : managers.filter((m) => m.id !== id).map((m) => (
                                  <label key={m.id} className="flex items-center gap-2 text-sm px-1 py-0.5">
                                    <Checkbox
                                      checked={(profile.reporting_manager_ids?.length
                                        ? profile.reporting_manager_ids
                                        : (profile.reporting_manager_id ? [profile.reporting_manager_id] : [])
                                      ).includes(m.id)}
                                      disabled
                                    />
                                    {m.full_name || m.email}
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  }
                  <div>
                    <Label className="text-xs">Service Status</Label>
                    <Select value={overviewForm.service_status} onValueChange={(v) => setOverviewForm((f) => ({ ...f, service_status: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{SERVICE_STATUS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Employee Status</Label>
                    <Select value={overviewForm.employee_status} onValueChange={(v) => setOverviewForm((f) => ({ ...f, employee_status: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{EMPLOYEE_STATUS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Joining Date</Label>
                      {isAdmin && (
                        <Button type="button" variant="ghost" size="icon" className="h-5 w-5" title="Add another joining date" onClick={() => setExtraJoiningDates((d) => [...d, ""])}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                    <Input type="date" value={overviewForm.joining_date} onChange={(e) => setOverviewForm((f) => ({ ...f, joining_date: e.target.value }))} />
                    {extraJoiningDates.map((d, idx) => (
                      <div key={idx} className="flex items-center gap-1 mt-1">
                        {isAdmin ? (
                          <>
                            <Input
                              type="date"
                              value={d}
                              onChange={(e) => setExtraJoiningDates((arr) => arr.map((v, i) => (i === idx ? e.target.value : v)))}
                            />
                            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Remove this joining date" onClick={() => setExtraJoiningDates((arr) => arr.filter((_, i) => i !== idx))}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </>
                        ) : (
                          <Input type="date" value={d} disabled />
                        )}
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Promotion Date</Label>
                      {isAdmin && (
                        <Button type="button" variant="ghost" size="icon" className="h-5 w-5" title="Add another promotion date" onClick={() => setExtraPromotionDates((d) => [...d, ""])}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                    <Input type="date" value={overviewForm.promotion_date} onChange={(e) => setOverviewForm((f) => ({ ...f, promotion_date: e.target.value }))} />
                    {extraPromotionDates.map((d, idx) => (
                      <div key={idx} className="flex items-center gap-1 mt-1">
                        {isAdmin ? (
                          <>
                            <Input
                              type="date"
                              value={d}
                              onChange={(e) => setExtraPromotionDates((arr) => arr.map((v, i) => (i === idx ? e.target.value : v)))}
                            />
                            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Remove this promotion date" onClick={() => setExtraPromotionDates((arr) => arr.filter((_, i) => i !== idx))}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </>
                        ) : (
                          <Input type="date" value={d} disabled />
                        )}
                      </div>
                    ))}
                  </div>
                  <div>
                    <Label className="text-xs">Resign Date</Label>
                    <Input type="date" value={overviewForm.resign_date} onChange={(e) => setOverviewForm((f) => ({ ...f, resign_date: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Daily OT Cap (hrs)</Label>
                    <Input type="number" step="0.5" value={overviewForm.daily_ot_cap} onChange={(e) => setOverviewForm((f) => ({ ...f, daily_ot_cap: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Monthly OT Cap (hrs)</Label>
                    <Input type="number" step="1" value={overviewForm.monthly_ot_cap} onChange={(e) => setOverviewForm((f) => ({ ...f, monthly_ot_cap: e.target.value }))} />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader><CardTitle className="text-base">{t("Contact")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Row icon={Mail} label="Email" value={fmt(profile.email)} />
                <Row icon={Phone} label="Phone" value={fmt(profile.phone)} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">{t("Employment")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Row icon={IdCard} label="Employee ID" value={<span className="font-mono text-xs">{profile.id}</span>} />
                <Row icon={Briefcase} label="Designation" value={fmt(profile.designation)} />
                <Row icon={Calendar} label="Joining Date" value={
                  extraJoiningDates.length
                    ? [profile.joining_date, ...extraJoiningDates].filter(Boolean).map((d) => fmtDate(d)).join(", ")
                    : fmtDate(profile.joining_date)
                } />
                <Row icon={UserCheck} label="Date of Permanency" value={
                  extraPromotionDates.length
                    ? [profile.promotion_date, ...extraPromotionDates].filter(Boolean).map((d) => fmtDate(d)).join(", ")
                    : fmtDate(profile.promotion_date)
                } />
                <Row icon={Briefcase} label="Employment Type" value={fmt(profile.service_status)} />
                <Row icon={Users} label="Reporting To" value={
                  manager
                    ? <Link to={`/employees/${manager.id}`} className="text-primary hover:underline">{manager.name}</Link>
                    : "—"
                } />
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">{t("Location")}</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Row icon={Building2} label="Wing" value={
                  wingIds.length > 1
                    ? wingIds.map((wid) => wings.find((w) => w.id === wid)?.name).filter(Boolean).join(", ")
                    : fmt(profile.company_wing)
                } />
                <Row icon={MapPin} label="Department" value={fmt(profile.department)} />
              </CardContent>
            </Card>
          </div>

          {canManageThisEmployee && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2"><ShieldAlert className="h-4 w-4" /> {t("Account Actions")}</CardTitle>
                    <CardDescription>{t("Change password or permanently remove this account.")}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2">
                <Dialog open={changePasswordOpen} onOpenChange={(o) => { setChangePasswordOpen(o); if (!o) setNewPassword(""); }}>
                  <DialogTrigger asChild>
                    <Button size="sm" variant="outline" >
                      <KeyRound className="h-4 w-4 mr-1" /> Change Password
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Change password</DialogTitle>
                      <DialogDescription>
                        Set a new password for <strong>{profile.email}</strong>.
                      </DialogDescription>
                    </DialogHeader>
                    <div>
                      <Label>New Password</Label>
                      <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} />
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setChangePasswordOpen(false)}>Cancel</Button>
                      <Button onClick={handleChangePassword} disabled={changingPassword}>
                        {changingPassword ? "Saving…" : "Save"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="outline" >
                      <Trash2 className="h-4 w-4 mr-1 text-destructive" /> Delete
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{isSelf ? "Delete your account?" : "Delete employee?"}</AlertDialogTitle>
                      <AlertDialogDescription>
                        {isSelf
                          ? "This permanently removes your account and login. You'll be signed out immediately. This cannot be undone."
                          : <>This permanently removes <strong>{fmt(profile.full_name)}</strong> and their login. This cannot be undone.</>}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDelete} disabled={deleting}>
                        {deleting ? "Deleting…" : "Delete"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* PERSONAL INFO */}
        <TabsContent value="personal" className="mt-4">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <CardTitle className="text-base flex items-center gap-2"><ClipboardList className="h-4 w-4" /> {t("Personal Information")}</CardTitle>
                  <CardDescription>
                    {(isSelf || isAdmin)
                      ? "Personal Email, Official Gmail, Official OneDrive and Phone Number also appear in Team Member Details."
                      : "Filled in by the account holder or an admin. Read-only here."}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2">
                {PERSONAL_INFO_FIELDS.map(({ key, label, type }) => (
                  <div key={key} className={type === "textarea" ? "md:col-span-2" : undefined}>
                    <Label className="text-xs">{label}</Label>
                    {type === "textarea" ? (
                      <Textarea
                        className="mt-1"
                        rows={2}
                        disabled={!(isSelf || isAdmin)}
                        value={(personalForm[key] as string) || ""}
                        onChange={(e) => setPersonalForm((f) => ({ ...f, [key]: e.target.value }))}
                      />
                    ) : (
                      <Input
                        className="mt-1"
                        type={type === "date" ? "date" : type === "number" ? "number" : "text"}
                        disabled={!(isSelf || isAdmin)}
                        value={(personalForm[key] as string | number) ?? ""}
                        onChange={(e) => setPersonalForm((f) => ({ ...f, [key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* FINANCIAL */}
        <TabsContent value="financial" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground flex items-center gap-2"><DollarSign className="h-4 w-4" /> {t("Gross Salary")}</CardTitle>
            </CardHeader>
            <CardContent>
              {isAdmin ? (
                <div className="flex items-end gap-2">
                  <div>
                    <Label className="text-xs">Monthly Gross Salary (BDT)</Label>
                    <Input
                      type="number" step="0.01" min="0" className="w-48"
                      value={grossSalaryInput}
                      onChange={(e) => setGrossSalaryInput(e.target.value)}
                    />
                  </div>
                  <Button size="sm" onClick={saveGrossSalary} disabled={savingGrossSalary}>
                    {savingGrossSalary ? "Saving…" : "Save"}
                  </Button>
                </div>
              ) : (
                <div className="text-2xl font-bold">{fmtMoney(salaryBreakdown.gross)}</div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">{t("Salary Breakdown")}</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-2 list-decimal list-inside">
                <li className="flex items-center justify-between gap-4">
                  <span>Basic Salary: 50% of total salary</span>
                  <span className="font-semibold shrink-0">{fmtMoney(salaryBreakdown.basic)}</span>
                </li>
                <li className="flex items-center justify-between gap-4">
                  <span>House Rent Allowance: 35% of total salary</span>
                  <span className="font-semibold shrink-0">{fmtMoney(salaryBreakdown.houseRent)}</span>
                </li>
                <li className="flex items-center justify-between gap-4">
                  <span>Conveyance Allowance: 10% of total salary</span>
                  <span className="font-semibold shrink-0">{fmtMoney(salaryBreakdown.conveyance)}</span>
                </li>
                <li className="flex items-center justify-between gap-4">
                  <span>Medical Allowance: 5% of total salary</span>
                  <span className="font-semibold shrink-0">{fmtMoney(salaryBreakdown.medical)}</span>
                </li>
              </ol>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4" /> {t("Promotion & Increment History")}</CardTitle>
            </CardHeader>
            <CardContent>
              {increments.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No increment history recorded.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("Effective Date")}</TableHead>
                        <TableHead>{t("Effective Month")}</TableHead>
                        <TableHead>{t("Cycle")}</TableHead>
                        <TableHead className="text-right">Previous Basic</TableHead>
                        <TableHead className="text-right">Increment %</TableHead>
                        <TableHead className="text-right">Increment Amount</TableHead>
                        <TableHead className="text-right">Main %</TableHead>
                        <TableHead className="text-right">Main Amount</TableHead>
                        <TableHead className="text-right">Retention %</TableHead>
                        <TableHead className="text-right">Retention Amount</TableHead>
                        <TableHead className="text-right">New Basic</TableHead>
                        <TableHead className="text-right">New Gross</TableHead>
                        <TableHead>{t("Reason")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {increments.map((inc) => {
                        const prev = Number(inc.base_salary) || 0;
                        const incAmt = Number(inc.increment_amount) || 0;
                        const incPct = Number(inc.increment_pct) || 0;
                        // New Basic = New Gross / 2 when gross is tracked (Increment
                        // Evaluation Form entries); a plain manual entry without a
                        // tracked gross falls back to Previous Basic + Increment.
                        const newSal = inc.gross_salary_after != null ? Number(inc.gross_salary_after) / 2 : prev + incAmt;
                        const retentionPct = Number(inc.retention_pct) || 0;
                        const retentionAmount = Number(inc.retention_amount) || 0;
                        const mainPct = Math.round((incPct - retentionPct) * 100) / 100;
                        const mainAmount = Math.round((incAmt - retentionAmount) * 100) / 100;
                        return (
                          <TableRow key={inc.id}>
                            <TableCell>{fmtDate(inc.effective_from)}</TableCell>
                            <TableCell>{format(new Date(inc.effective_from), "MMMM yyyy")}</TableCell>
                            <TableCell>{fmt(inc.cycle_label)}</TableCell>
                            <TableCell className="text-right">{fmtMoney(prev)}</TableCell>
                            <TableCell className="text-right">{incPct.toFixed(2)}%</TableCell>
                            <TableCell className="text-right text-green-600 font-medium">+{fmtMoney(incAmt)}</TableCell>
                            <TableCell className="text-right">{mainPct.toFixed(2)}%</TableCell>
                            <TableCell className="text-right">{fmtMoney(mainAmount)}</TableCell>
                            <TableCell className="text-right">{retentionPct > 0 ? `${retentionPct.toFixed(2)}%` : "—"}</TableCell>
                            <TableCell className="text-right">{retentionAmount > 0 ? fmtMoney(retentionAmount) : "—"}</TableCell>
                            <TableCell className="text-right font-semibold">{fmtMoney(newSal)}</TableCell>
                            <TableCell className="text-right font-semibold">
                              {inc.gross_salary_after != null ? fmtMoney(Number(inc.gross_salary_after)) : "—"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{fmt(inc.reason)}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TASKS */}
        <TabsContent value="tasks" className="mt-4 space-y-4">
          {isAdmin && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base">{t("Assigned Projects")}</CardTitle>
                    <CardDescription>{t("Which projects this employee is a member of.")}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {projects.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No active boards yet — create one on the Tasks page to assign it here.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2 rounded-md border p-2 max-h-32 overflow-y-auto">
                    {projects.map((p) => {
                      const checked = selectedProjectIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center gap-2 rounded-md border px-2 py-1 text-sm cursor-pointer ${checked ? "bg-primary/10 border-primary/40" : ""}`}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() =>
                              setSelectedProjectIds((ids) =>
                                checked ? ids.filter((x) => x !== p.id) : [...ids, p.id]
                              )
                            }
                          />
                          {p.name}
                        </label>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><FolderKanban className="h-4 w-4" /> {t("Assigned Projects & Tasks")}</CardTitle>
            </CardHeader>
            <CardContent>
              {tasks.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No tasks assigned.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("Task")}</TableHead>
                        <TableHead>{t("Project")}</TableHead>
                        <TableHead>{t("Priority")}</TableHead>
                        <TableHead>{t("Due Date")}</TableHead>
                        <TableHead>{t("Status")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tasks.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell className="font-medium max-w-[320px] truncate">{t.title}</TableCell>
                          <TableCell>
                            {t.projects?.name ? (
                              <Link to={`/tasks/${t.project_id}`} className="text-primary hover:underline">
                                {t.projects.name}
                              </Link>
                            ) : "—"}
                          </TableCell>
                          <TableCell><Badge variant="outline">{t.priority}</Badge></TableCell>
                          <TableCell>{fmtDate(t.due_date)}</TableCell>
                          <TableCell><Badge variant={statusVariant(t.status)}>{t.status.replace("_", " ")}</Badge></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TEAM */}
        <TabsContent value="team" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><UserCog className="h-4 w-4" /> {t("Direct Reports")} ({reportCount})</CardTitle>
            </CardHeader>
            <CardContent>
              {reportCount === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No direct reports.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {reports.map((r) => (
                    <Link
                      key={r.id}
                      to={`/employees/${r.id}`}
                      className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent transition-colors"
                    >
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={r.photo_url || undefined} />
                        <AvatarFallback>{initialsOf(r.full_name, r.email)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="font-medium truncate">{fmt(r.full_name)}</div>
                        <div className="text-xs text-muted-foreground truncate">{fmt(r.designation)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SETUP */}
        <TabsContent value="setup" className="mt-4 space-y-4">
          {canManageThisEmployee && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Clock3 className="h-4 w-4" /> {t("Office Hours & Work Schedule")}</CardTitle>
                <CardDescription>
                  Attendance, late arrival, due time, overtime and leave are all calculated against these values.
                  {!isAdmin && " Admin only can edit — you can view these settings."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <Label className="text-xs">Office Start</Label>
                    <Input type="time" disabled={!isAdmin} value={overviewForm.office_start_time} onChange={(e) => setOverviewForm((f) => ({ ...f, office_start_time: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Office End</Label>
                    <Input type="time" disabled={!isAdmin} value={overviewForm.office_end_time} onChange={(e) => setOverviewForm((f) => ({ ...f, office_end_time: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Standard Shift Hours</Label>
                    <Input type="number" step="0.5" min="0.5" max="24" disabled={!isAdmin} value={overviewForm.standard_daily_hours} onChange={(e) => setOverviewForm((f) => ({ ...f, standard_daily_hours: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Daily Break Allowance (minutes)</Label>
                    <Input type="number" step="5" min="0" disabled={!isAdmin} value={overviewForm.unpaid_break_minutes} onChange={(e) => setOverviewForm((f) => ({ ...f, unpaid_break_minutes: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Late Grace (minutes)</Label>
                    <Input type="number" step="1" min="0" disabled={!isAdmin} value={overviewForm.late_grace_minutes} onChange={(e) => setOverviewForm((f) => ({ ...f, late_grace_minutes: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Overtime Scaling</Label>
                    <Input type="number" step="0.1" min="0.1" disabled={!isAdmin} value={overviewForm.overtime_scaling} onChange={(e) => setOverviewForm((f) => ({ ...f, overtime_scaling: e.target.value }))} />
                  </div>
                  <div>
                    <Label className="text-xs">Due Time Scaling</Label>
                    <Input type="number" step="0.1" min="0.1" disabled={!isAdmin} value={overviewForm.due_time_scaling} onChange={(e) => setOverviewForm((f) => ({ ...f, due_time_scaling: e.target.value }))} />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-xs">Working Days (unchecked days count as weekend)</Label>
                    <div className="flex flex-wrap gap-3 mt-1">
                      {DOW.map((d) => (
                        <label key={d.v} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            disabled={!isAdmin}
                            checked={overviewForm.working_days.includes(d.v)}
                            onCheckedChange={() =>
                              setOverviewForm((f) => ({
                                ...f,
                                working_days: f.working_days.includes(d.v)
                                  ? f.working_days.filter((x) => x !== d.v)
                                  : [...f.working_days, d.v].sort((a, b) => a - b),
                              }))
                            }
                          />
                          {d.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {canManageThisEmployee && (
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base">{t("Leave Defaults")}</CardTitle>
                    <CardDescription>
                      Applies to every employee for each leave type — not just this one.
                      {!isAdmin && " Admin only can edit — you can view these settings."}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3">
                  {leaveTypes.map((lt) => (
                    <div key={lt.id} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-lg border p-3 bg-card">
                      <div className="md:col-span-5 flex items-center gap-3">
                        <input
                          type="color"
                          value={lt.color}
                          disabled={!isAdmin}
                          onChange={(e) => updateLeaveType(lt.id, { color: e.target.value })}
                          className="h-8 w-8 rounded border cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                        />
                        <div>
                          <div className="font-medium text-sm">{lt.name}</div>
                          <div className="text-xs text-muted-foreground">{lt.code}</div>
                        </div>
                      </div>
                      <div className="md:col-span-4 space-y-1">
                        <Label className="text-xs">Annual Quota (days)</Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.5"
                          disabled={!isAdmin}
                          value={lt.annual_quota}
                          onChange={(e) => updateLeaveType(lt.id, { annual_quota: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                      <div className="md:col-span-3 flex items-center gap-2" title="Charge weekends/holidays adjacent (either side) to leave days">
                        <Switch disabled={!isAdmin} checked={!!lt.sandwich_leave} onCheckedChange={(v) => updateLeaveType(lt.id, { sandwich_leave: v })} />
                        <Label className="text-xs">Sandwich</Label>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {canManageThisEmployee && isAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("Individual Leave Quota")}</CardTitle>
                <CardDescription>
                  Overrides the default above for {fmt(profile.full_name)} only. Leave blank to use the organization default.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3">
                  {leaveTypes.map((lt) => (
                    <div key={lt.id} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-lg border p-3 bg-card">
                      <div className="md:col-span-5">
                        <div className="font-medium text-sm">{lt.name}</div>
                        <div className="text-xs text-muted-foreground">Default: {lt.annual_quota} days</div>
                      </div>
                      <div className="md:col-span-4 space-y-1">
                        <Label className="text-xs">Override (days)</Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.5"
                          placeholder="Use default"
                          value={quotaOverrides[lt.id] ?? ""}
                          onChange={(e) =>
                            setQuotaOverrides((prev) => ({ ...prev, [lt.id]: e.target.value }))
                          }
                        />
                      </div>
                      {quotaOverrides[lt.id] !== undefined && quotaOverrides[lt.id] !== "" && (
                        <div className="md:col-span-3">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setQuotaOverrides((prev) => ({ ...prev, [lt.id]: "" }))}
                          >
                            Use default
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* CONTRACT DOCUMENTS */}
        <TabsContent value="documents" className="mt-4 space-y-4">
          <EmployeeDocumentsTab userId={id!} canManage={isSelf || isAdmin} editing={true} />
        </TabsContent>
      </Tabs>

      {/* Direct reports modal */}
      <Dialog open={showReports} onOpenChange={setShowReports}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><UserCog className="h-5 w-5" /> Employees Reporting to {fmt(profile.full_name)}</DialogTitle>
            <DialogDescription>{reportCount} direct {reportCount === 1 ? "report" : "reports"}. Click a row to open their profile.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {reports.map((r) => (
              <Link
                key={r.id}
                to={`/employees/${r.id}`}
                onClick={() => setShowReports(false)}
                className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent transition-colors"
              >
                <Avatar className="h-12 w-12">
                  <AvatarImage src={r.photo_url || undefined} />
                  <AvatarFallback>{initialsOf(r.full_name, r.email)}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{fmt(r.full_name)}</div>
                  <div className="text-sm text-muted-foreground truncate">{fmt(r.designation)}</div>
                  <div className="text-xs text-muted-foreground font-mono truncate">{r.id}</div>
                </div>
              </Link>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage designations for the selected wing */}
      <Dialog open={manageDesignationsOpen} onOpenChange={(v) => { setManageDesignationsOpen(v); if (!v) setNewDesignationTitle(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage Designations</DialogTitle>
            <DialogDescription>
              Add or remove designation options for {wings.find((w) => w.id === overviewForm.wing_id)?.name || "this wing"}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {wingDesignations.filter((d) => d.wing_id === overviewForm.wing_id).length === 0 ? (
                <p className="text-sm text-muted-foreground">No designations added yet.</p>
              ) : (
                wingDesignations
                  .filter((d) => d.wing_id === overviewForm.wing_id)
                  .map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded-md border px-3 py-2">
                      <span className="text-sm">{d.title}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => removeDesignation(d.id)}
                        aria-label={`Remove ${d.title}`}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))
              )}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="New designation title"
                value={newDesignationTitle}
                onChange={(e) => setNewDesignationTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addDesignation(); } }}
              />
              <Button type="button" onClick={addDesignation} disabled={savingDesignation || !newDesignationTitle.trim()}>
                Add
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={addWingOpen} onOpenChange={(o) => { setAddWingOpen(o); if (!o) setNewWing({ name: "", code: "" }); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add New Wing</DialogTitle>
            <DialogDescription>Create a company wing — it's added to this employee's memberships too.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Wing Name *</Label>
              <Input value={newWing.name} onChange={(e) => setNewWing((w) => ({ ...w, name: e.target.value }))} placeholder="e.g. Logistics" />
            </div>
            <div>
              <Label>Short Code</Label>
              <Input value={newWing.code} onChange={(e) => setNewWing((w) => ({ ...w, code: e.target.value }))} placeholder="e.g. LOG" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddWingOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateWing} disabled={savingWing}>{savingWing ? "Saving…" : "Create Wing"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={manageWingsOpen} onOpenChange={setManageWingsOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Manage Wings</DialogTitle>
            <DialogDescription>Add or remove company wings.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {wings.length === 0 ? (
                <p className="text-sm text-muted-foreground">No wings yet.</p>
              ) : (
                wings.map((w) => (
                  <div key={w.id} className="flex items-center justify-between rounded-md border px-3 py-2">
                    <span className="text-sm">{w.name} <span className="text-xs text-muted-foreground">({w.code})</span></span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => removeWing(w.id)}
                      aria-label={`Remove ${w.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="New wing name"
                value={newWing.name}
                onChange={(e) => setNewWing((w) => ({ ...w, name: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleCreateWing(); } }}
              />
              <Button type="button" onClick={handleCreateWing} disabled={savingWing || !newWing.name.trim()}>
                Add
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default EmployeeProfile;
