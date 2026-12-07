import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Check, X, Pencil } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { useRealtimeSubscription } from "@/hooks/useRealtimeSubscription";
import { notifyManagersAndAdmins, notifyEmployee } from "@/lib/notifications";
import { applyOTFulfillment } from "@/lib/otFulfillment";
import TimeWithMeridiem from "@/components/TimeWithMeridiem";
import LateTimeRequestDialog from "@/components/LateTimeRequestDialog";
import LeaveManagement from "@/pages/LeaveManagement";
import { max2DaysAheadISO, canBypass48h } from "@/lib/dateRules";
import {
  OT_EMPLOYEE_MIN_HOURS_BEFORE, OT_MANAGER_MAX_WORKING_DAYS_AFTER,
  isOtRequestTimelyForEmployee, isOtRequestTimelyForManager,
} from "@/lib/otTiming";
import type { WorkSchedule } from "@/lib/workSchedule";
import AttachmentsInput from "@/components/AttachmentsInput";
import AttachmentThumbnails from "@/components/AttachmentThumbnails";
import { uploadAttachments } from "@/lib/attachments";

/** RLS blocks a disallowed update without an error — it just matches 0 rows,
 *  which would otherwise look like silent success. */
const NOT_ALLOWED = "You're not assigned as this employee's approver, so this action didn't go through.";

/** Color helper for request status badges */
const otStatusStyle = (status: string) => {
  if (status === "approved") return "bg-lime-500 text-white hover:bg-lime-600 border-lime-500";
  if (status === "rejected") return "bg-[#FF6347] text-white hover:bg-[#E5533D] border-[#FF6347]";
  if (status === "modified") return "bg-[#FFD700] text-black hover:bg-[#E6C200] border-[#FFD700]";
  return ""; // pending uses default
};

const OTRequests = () => {
  const { user, role } = useAuth();
  const { t } = useLanguage();
  const isManagerOrAdmin = ["manager", "admin"].includes(role);

  const [requests, setRequests] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, string>>({});
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [useCurrentTime, setUseCurrentTime] = useState(false);
  const [manualHours, setManualHours] = useState("");
  const [reason, setReason] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);

  const [officeTimes, setOfficeTimes] = useState<{ start: string | null; end: string | null }>({ start: null, end: null });
  // Own schedule + holidays, needed to judge the manager's 2-working-day
  // submission window (see otTiming.ts) — not needed for a plain employee's
  // 3-hours-before-start check, but harmless to fetch for everyone.
  const [schedule, setSchedule] = useState<WorkSchedule | null>(null);
  const [holidays, setHolidays] = useState<Map<string, string>>(new Map());

  // Own late/office-time-change requests, for the Late Time log
  const [myLateRequests, setMyLateRequests] = useState<any[]>([]);

  const [editOpen, setEditOpen] = useState(false);
  const [editReq, setEditReq] = useState<any>(null);
  const [editHours, setEditHours] = useState("");

  const calculatedHours = useMemo(() => {
    if (useCurrentTime) {
      const h = parseFloat(manualHours);
      return h > 0 ? Math.round(h * 100) / 100 : "";
    }
    if (!startTime || !endTime) return "";
    const [sh, sm] = startTime.split(":").map(Number);
    const [eh, em] = endTime.split(":").map(Number);
    const startMin = sh * 60 + sm;
    let endMin = eh * 60 + em;
    if (endMin <= startMin) endMin += 24 * 60;
    const diff = (endMin - startMin) / 60;
    return Math.round(diff * 100) / 100;
  }, [useCurrentTime, manualHours, startTime, endTime]);

  const fetchRequests = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("overtime_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setRequests(data || []);
    // A plain employee's RLS doesn't let them read their manager's/admin's
    // profile row directly — this RPC resolves decider names server-side,
    // scoped to just the requests this caller filed or can approve, so
    // "Modified by" / "Approved by" show a real name instead of falling
    // back to "Manager".
    const { data: deciderNames } = await supabase.rpc("my_request_decider_names");
    const map: Record<string, string> = {};
    (deciderNames || []).forEach((d: { user_id: string; full_name: string | null }) => {
      map[d.user_id] = d.full_name || "—";
    });
    setProfilesMap(map);
  }, [user]);

  const fetchPendingRequests = useCallback(async () => {
    if (!user || !isManagerOrAdmin) return;
    const { data } = await supabase
      .from("overtime_requests")
      .select("*, profiles!overtime_requests_user_id_fkey(full_name, email)")
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    setPendingRequests(data || []);
  }, [user, isManagerOrAdmin]);

  const fetchLateRequests = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("late_time_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setMyLateRequests(data || []);
  }, [user]);

  useEffect(() => {
    fetchRequests();
    fetchPendingRequests();
    fetchLateRequests();
  }, [fetchRequests, fetchPendingRequests, fetchLateRequests]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      supabase.from("profiles")
        .select("office_start_time, office_end_time, working_days, company_wing")
        .eq("id", user.id).maybeSingle(),
      supabase.from("holidays").select("holiday_date, wing_names"),
    ]).then(([{ data: prof }, { data: holidayRows }]) => {
      if (prof) {
        setOfficeTimes({ start: prof.office_start_time, end: prof.office_end_time });
        setSchedule(prof as WorkSchedule);
      }
      // A holiday with no wing_names applies to everyone; otherwise only to
      // its own wing — same rule the DB trigger applies server-side.
      const wing = (prof as { company_wing?: string } | null)?.company_wing;
      const map = new Map<string, string>();
      (holidayRows || []).forEach((h: { holiday_date: string; wing_names: string[] | null }) => {
        if (!h.wing_names?.length || !wing || h.wing_names.includes(wing)) map.set(h.holiday_date, "");
      });
      setHolidays(map);
    });
  }, [user]);

  useRealtimeSubscription("overtime_requests", () => {
    fetchRequests();
    fetchPendingRequests();
  }, "ot-requests-page");
  useRealtimeSubscription("late_time_requests", fetchLateRequests, "requests-page-late");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!calculatedHours || calculatedHours <= 0) {
      toast.error(useCurrentTime ? "Please enter valid hours" : "Please enter valid start and end times");
      return;
    }
    // Overtime's own submission window, replacing the flat 48h retro lock:
    // an employee must plan ahead (3h+ before the overtime starts), while a
    // manager gets a 2-*working*-day grace period after it. Admin bypasses
    // both, same as it always bypassed the old rule.
    if (!canBypass48h(role)) {
      if (role === "manager") {
        if (!isOtRequestTimelyForManager(date, holidays, schedule)) {
          toast.error(`Overtime requests must be submitted within ${OT_MANAGER_MAX_WORKING_DAYS_AFTER} working days.`);
          return;
        }
      } else {
        if (useCurrentTime || !startTime) {
          toast.error(`Overtime requests must use Start/End time (not quick entry) and be submitted at least ${OT_EMPLOYEE_MIN_HOURS_BEFORE} hours before overtime begins.`);
          return;
        }
        if (!isOtRequestTimelyForEmployee(date, startTime)) {
          toast.error(`Overtime requests must be submitted at least ${OT_EMPLOYEE_MIN_HOURS_BEFORE} hours before overtime begins.`);
          return;
        }
      }
    }
    setLoading(true);
    try {
      const attachmentUrls = attachments.length ? await uploadAttachments(attachments, user.id) : [];
      const { data, error } = await supabase
        .from("overtime_requests")
        .insert({
          user_id: user.id, date, requested_hours: calculatedHours, original_hours: calculatedHours, reason, attachments: attachmentUrls,
          start_time: !useCurrentTime && startTime ? startTime : null,
          end_time: !useCurrentTime && endTime ? endTime : null,
        } as never)
        .select()
        .single();
      if (error) throw error;
      toast.success("OT request submitted!");
      await notifyManagersAndAdmins(
        "New OT Request",
        `${user.email} requested ${calculatedHours}h overtime for ${date}`,
        data?.id,
        { route: "/approvals", type: "ot_request", requesterId: user.id }
      );
      setStartTime("");
      setEndTime("");
      setManualHours("");
      setReason("");
      setAttachments([]);
      fetchRequests();
    } catch (e: any) {
      toast.error(e.message || "Failed to submit request");
    } finally {
      setLoading(false);
    }
  };

  const handleApproval = async (req: any, status: "approved" | "rejected") => {
    if (!user) return;

    let finalHours = req.requested_hours;
    if (status === "approved") {
      finalHours = await applyOTFulfillment(req.user_id, req.date, req.requested_hours);
    }

    const { data, error } = await supabase
      .from("overtime_requests")
      .update({ status, approved_by: user.id, requested_hours: finalHours })
      .eq("id", req.id)
      .select("id");
    if (error) toast.error(error.message);
    else if (!data?.length) toast.error(NOT_ALLOWED);
    else {
      const detail = status === "approved" && finalHours < req.requested_hours
        ? ` (adjusted from ${req.requested_hours}h to ${finalHours}h after standard hours fulfillment)`
        : "";
      toast.success(`Request ${status}${detail}`);
      await notifyEmployee(
        req.user_id,
        `OT Request ${status.charAt(0).toUpperCase() + status.slice(1)}`,
        `Your ${finalHours}h OT request for ${format(new Date(req.date), "MMM d")} was ${status}.${detail}`,
        req.id,
        { route: "/ot-requests", type: "ot_update" }
      );
      fetchPendingRequests();
    }
  };

  const handleEdit = async () => {
    if (!editReq || !user) return;
    const newHours = parseFloat(editHours);
    if (isNaN(newHours) || newHours <= 0) { toast.error("Invalid hours"); return; }

    // Intelligent OT fulfillment: check worked hours vs standard
    const adjustedHours = await applyOTFulfillment(editReq.user_id, editReq.date, newHours);

    const { data, error } = await supabase
      .from("overtime_requests")
      .update({
        requested_hours: adjustedHours,
        original_hours: editReq.original_hours ?? editReq.requested_hours,
        status: "modified" as any,
        approved_by: user.id,
        modified_by: user.id,
        modified_at: new Date().toISOString(),
      })
      .eq("id", editReq.id)
      .select("id");
    if (error) toast.error(error.message);
    else if (!data?.length) toast.error(NOT_ALLOWED);
    else {
      const msg = adjustedHours < newHours
        ? `Modified to ${newHours}h, adjusted to ${adjustedHours}h after fulfillment rule`
        : `Hours modified to ${adjustedHours}h & approved`;
      toast.success(msg);
      await notifyEmployee(
        editReq.user_id,
        "OT Hours Modified",
        `Your OT request was modified to ${adjustedHours}h (adjusted for standard hours fulfillment).`,
        editReq.id,
        { route: "/ot-requests", type: "ot_update" }
      );
      setEditOpen(false);
      fetchPendingRequests();
      fetchRequests();
    }
  };

  const openEdit = (req: any) => {
    setEditReq(req);
    setEditHours(String(req.requested_hours));
    setEditOpen(true);
  };

  const getDisplayStatus = (req: any) => req.status;

  return (
    <div className="space-y-6">
      <Tabs defaultValue="overtime">
        <TabsList>
          <TabsTrigger value="overtime">Overtime</TabsTrigger>
          <TabsTrigger value="late">Late Time</TabsTrigger>
          <TabsTrigger value="leave">Leave</TabsTrigger>
        </TabsList>

        {/* ===== Overtime segment ===== */}
        <TabsContent value="overtime" className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t("Submit Overtime Request")}</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Date</Label>
                    <Input
                      type="date"
                      value={date}
                      min={
                        canBypass48h(role)
                          ? undefined
                          : role === "manager"
                            // A loose UI bound only — 2 *working* days can span more
                            // than 2 calendar days (weekends/holidays in between), so
                            // this just keeps the picker from scrolling forever back;
                            // isOtRequestTimelyForManager is the real gate at submit.
                            ? format(new Date(Date.now() - 10 * 24 * 60 * 60 * 1000), "yyyy-MM-dd")
                            : format(new Date(), "yyyy-MM-dd")
                      }
                      max={max2DaysAheadISO()}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                    {!canBypass48h(role) && (
                      <p className="text-xs text-muted-foreground">
                        {role === "manager"
                          ? `Must be submitted within ${OT_MANAGER_MAX_WORKING_DAYS_AFTER} working days.`
                          : `Must use Start/End time and be submitted at least ${OT_EMPLOYEE_MIN_HOURS_BEFORE} hours before overtime begins.`}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Calculated Hours</Label>
                    <Input
                      readOnly
                      value={calculatedHours ? `${calculatedHours} hours` : "—"}
                      className="bg-muted"
                      placeholder="Auto-calculated from start & end time"
                    />
                  </div>
                </div>
                {role !== "employee" && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={useCurrentTime}
                      onChange={(e) => setUseCurrentTime(e.target.checked)}
                      className="h-4 w-4"
                    />
                    Send with current time only (skip start/end time, enter hours directly)
                  </label>
                )}
                {useCurrentTime ? (
                  <div className="space-y-2">
                    <Label>Hours</Label>
                    <Input
                      type="number" step="0.5" min="0.5"
                      value={manualHours}
                      onChange={(e) => setManualHours(e.target.value)}
                      placeholder="e.g. 2"
                      required
                    />
                    <p className="text-xs text-muted-foreground">Request timestamped at the current time — no start/end time required.</p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    <TimeWithMeridiem label="Start Time" value={startTime} onChange={setStartTime} required />
                    <TimeWithMeridiem label="End Time" value={endTime} onChange={setEndTime} required />
                  </div>
                )}
                {!useCurrentTime && startTime && endTime && calculatedHours && (
                  <p className="text-sm text-muted-foreground">
                    {startTime} → {endTime}
                    {(() => {
                      const [sh] = startTime.split(":").map(Number);
                      const [eh] = endTime.split(":").map(Number);
                      return eh <= sh ? " (next day)" : "";
                    })()}
                    {" = "}{calculatedHours} hours
                  </p>
                )}
                <div className="space-y-2">
                  <Label>Reason *</Label>
                  <Textarea placeholder="Describe the reason for overtime work..." value={reason} onChange={(e) => setReason(e.target.value)} required rows={3} />
                </div>
                <AttachmentsInput files={attachments} onChange={setAttachments} />
                <Button type="submit" disabled={loading || !calculatedHours}>{loading ? "Submitting..." : "Submit Request"}</Button>
              </form>
            </CardContent>
          </Card>

          {isManagerOrAdmin && (
            <Card>
              <CardHeader><CardTitle>{t("Pending OT Requests")}</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Employee")}</TableHead>
                      <TableHead>{t("Date")}</TableHead>
                      <TableHead>{t("Hours")}</TableHead>
                      <TableHead>{t("Reason")}</TableHead>
                      <TableHead>{t("Actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingRequests.length === 0 ? (
                      <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No pending requests</TableCell></TableRow>
                    ) : pendingRequests.map((req) => (
                      <TableRow key={req.id}>
                        <TableCell className="font-medium">{(req.profiles as any)?.full_name || (req.profiles as any)?.email || "Unknown"}</TableCell>
                        <TableCell>{format(new Date(req.date), "MMM d, yyyy")}</TableCell>
                        <TableCell><Badge>{req.requested_hours}h</Badge></TableCell>
                        <TableCell className="max-w-48 truncate">
                          {req.reason}
                          <AttachmentThumbnails urls={req.attachments} />
                        </TableCell>
                        <TableCell className="space-x-1">
                          <Button size="sm" className="bg-lime-500 hover:bg-lime-600 text-white" onClick={() => handleApproval(req, "approved")}>
                            <Check className="h-4 w-4 mr-1" /> Approve
                          </Button>
                          <Button size="sm" className="bg-[#FF6347] hover:bg-[#E5533D] text-white" onClick={() => handleApproval(req, "rejected")}>
                            <X className="h-4 w-4 mr-1" /> Reject
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => openEdit(req)}>
                            <Pencil className="h-4 w-4 mr-1" /> Modify
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t("Overtime Log")}</CardTitle>
              <CardDescription>{t("Every overtime request you've submitted.")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Date")}</TableHead>
                    <TableHead>{t("Hours")}</TableHead>
                    <TableHead>{t("Reason")}</TableHead>
                    <TableHead>{t("Status")}</TableHead>
                    <TableHead>{t("Submitted")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No requests</TableCell></TableRow>
                  ) : requests.map((req) => (
                    <TableRow key={req.id}>
                      <TableCell>{format(new Date(req.date), "MMM d, yyyy")}</TableCell>
                      <TableCell>
                        {req.requested_hours}h
                        {req.original_hours != null && Number(req.original_hours) !== Number(req.requested_hours) && (
                          <span className="ml-1 text-xs text-muted-foreground line-through">{req.original_hours}h</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-48 truncate">
                        {req.reason}
                        <AttachmentThumbnails urls={req.attachments} />
                      </TableCell>
                      <TableCell>
                        <Badge className={otStatusStyle(getDisplayStatus(req))}>
                          {getDisplayStatus(req)}
                        </Badge>
                        {req.modified_by ? (
                          <div className="text-[10px] text-muted-foreground mt-1">
                            Modified by {profilesMap[req.modified_by] || "Manager"}
                          </div>
                        ) : req.approved_by && (req.status === "approved" || req.status === "rejected") ? (
                          <div className="text-[10px] text-muted-foreground mt-1">
                            {req.status === "approved" ? "Approved" : "Rejected"} by {profilesMap[req.approved_by] || "Manager"}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{format(new Date(req.created_at), "MMM d")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===== Late Time segment ===== */}
        <TabsContent value="late" className="space-y-6">
          <LateTimeRequestDialog officeStartTime={officeTimes.start} officeEndTime={officeTimes.end} onSubmitted={fetchLateRequests} />

          <Card>
            <CardHeader>
              <CardTitle>{t("Late Time Log")}</CardTitle>
              <CardDescription>{t("Every office-time-change request you've submitted.")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Effective")}</TableHead>
                    <TableHead>{t("New Hours")}</TableHead>
                    <TableHead>{t("Reason")}</TableHead>
                    <TableHead>{t("Status")}</TableHead>
                    <TableHead>{t("Submitted")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {myLateRequests.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No requests</TableCell></TableRow>
                  ) : myLateRequests.map((req) => (
                    <TableRow key={req.id}>
                      <TableCell className="whitespace-nowrap">
                        {format(new Date(req.effective_date), "MMM d, yyyy")}
                        {req.effective_to && req.effective_to !== req.effective_date && ` – ${format(new Date(req.effective_to), "MMM d, yyyy")}`}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {String(req.requested_start_time).slice(0, 5)} – {String(req.requested_end_time).slice(0, 5)}
                      </TableCell>
                      <TableCell className="max-w-48 truncate">
                        {req.reason || "—"}
                        <AttachmentThumbnails urls={req.attachments} />
                      </TableCell>
                      <TableCell>
                        <Badge className={otStatusStyle(req.status)}>{req.status}</Badge>
                        {req.approver_note && (
                          <div className="text-[10px] text-muted-foreground mt-1 max-w-40 truncate" title={req.approver_note}>
                            Note: {req.approver_note}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{format(new Date(req.created_at), "MMM d")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===== Leave segment — the full Leave Management page, moved here ===== */}
        <TabsContent value="leave">
          <LeaveManagement />
        </TabsContent>
      </Tabs>

      {/* Edit Hours Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modify OT Hours</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Employee</Label>
              <p className="text-sm text-muted-foreground">{(editReq?.profiles as any)?.full_name || "Unknown"}</p>
            </div>
            <div>
              <Label>Original Hours</Label>
              <p className="text-sm">{editReq?.requested_hours}h</p>
            </div>
            <div>
              <Label>New Hours</Label>
              <Input type="number" step="0.5" min="0.5" value={editHours} onChange={(e) => setEditHours(e.target.value)} />
            </div>
            <Button onClick={handleEdit} className="w-full bg-[#FFD700] hover:bg-[#E6C200] text-black">Save & Approve (Modified)</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OTRequests;
