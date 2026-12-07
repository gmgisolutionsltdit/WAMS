import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { ArrowLeft, MessageSquare, Loader2, AlertCircle, CheckSquare, UserPlus, Tag, CalendarClock, ChevronDown, Paperclip } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRealtimeSubscription } from "@/hooks/useRealtimeSubscription";
import { EmployeePicker } from "@/components/EmployeePicker";
import { TaskAssigneesPopover } from "@/components/tasks/TaskAssigneesPopover";
import { ProjectMemberSelector } from "@/components/ProjectMemberSelector";
import { BoardMenu } from "@/components/tasks/BoardMenu";
import { TaskDatesPopover } from "@/components/tasks/TaskDatesPopover";
import { TaskLabelsPopover } from "@/components/tasks/TaskLabelsPopover";
import { MoveCardDialog } from "@/components/tasks/MoveCardDialog";
import { CopyCardDialog } from "@/components/tasks/CopyCardDialog";
import { MirrorCardDialog } from "@/components/tasks/MirrorCardDialog";
import { DEFAULT_BOARD_LABEL_COLORS, type TaskLabel } from "@/lib/taskLabels";
import { useBoardAssignableProfiles } from "@/hooks/useBoardAssignableProfiles";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  DragOverEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, horizontalListSortingStrategy } from "@dnd-kit/sortable";
import { KanbanColumn, KanbanColumnData } from "@/components/kanban/KanbanColumn";
import { KanbanCard, KanbanTask, Profile } from "@/components/kanban/KanbanCard";
import { BoardSearchCreate } from "@/components/tasks/BoardSearchCreate";
import { AddChecklistPopover } from "@/components/tasks/AddChecklistPopover";
import { AddListInline } from "@/components/tasks/AddListInline";
import { TaskChecklist } from "@/components/tasks/TaskChecklist";
import { AddAttachmentPopover, TaskAttachmentsList, type TaskAttachment } from "@/components/tasks/TaskAttachments";
import { uploadAttachments } from "@/lib/attachments";
import { cn } from "@/lib/utils";
import { recordRecentBoard } from "@/lib/boardPrefs";

const PRIORITIES = ["low", "medium", "high", "urgent"];

type TaskChecklistRow = { id: string; task_id: string; title: string; position: number; created_by: string; created_at: string };
type TaskChecklistItemRow = { id: string; task_id: string; checklist_id: string; text: string; done: boolean; position: number; created_by: string; created_at: string };

const TaskBoard = () => {
  const { id: projectId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const { t } = useLanguage();

  const [project, setProject] = useState<any>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [columns, setColumns] = useState<KanbanColumnData[]>([]);
  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [members, setMembers] = useState<{ user_id: string; role: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTask, setActiveTask] = useState<KanbanTask | null>(null);
  const { profiles: allAssignableProfiles } = useBoardAssignableProfiles(!!activeTask);
  const [draggingTask, setDraggingTask] = useState<KanbanTask | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");
  const [checklists, setChecklists] = useState<TaskChecklistRow[]>([]);
  const [checklistItems, setChecklistItems] = useState<TaskChecklistItemRow[]>([]);
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [taskAssigneeIds, setTaskAssigneeIds] = useState<string[]>([]);
  const [checklistCounts, setChecklistCounts] = useState<Record<string, { done: number; total: number }>>({});
  const addChecklistTriggerRef = useRef<HTMLButtonElement>(null);
  // Trello's description is a collapsed "Add a more detailed description..."
  // box until clicked, then becomes a textarea with its own Save/Cancel.
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const labelsTriggerRef = useRef<HTMLButtonElement>(null);
  const datesWrapperRef = useRef<HTMLDivElement>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createColId, setCreateColId] = useState<string | null>(null);
  const [taskCounter, setTaskCounter] = useState(0);
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", assignee_id: "", due_date: "" });

  const [membersOpen, setMembersOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  /**
   * Ensure the project has a board with default columns.
   * This fixes the "blank screen" bug for projects created before
   * board auto-creation, or when a previous insert failed under RLS.
   */
  const ensureBoard = useCallback(async (pjId: string): Promise<string | null> => {
    const { data: existing } = await supabase
      .from("task_boards")
      .select("id")
      .eq("project_id", pjId)
      .order("position")
      .limit(1)
      .maybeSingle();
    if (existing) return existing.id;

    // No seeded columns — a freshly created board starts completely empty,
    // same as Trello's own "+ Add a list" blank board, rather than
    // pre-filled with a default To Do/In Progress/Done set.
    const { data: created, error } = await supabase
      .from("task_boards")
      .insert({ project_id: pjId, name: "Main Board", position: 0 })
      .select("id")
      .single();
    if (error || !created) {
      console.error("[TaskBoard] failed to create board:", error);
      return null;
    }
    // Seed the same 6 unnamed labels Trello starts every new board with,
    // ready to rename/use immediately from the Labels popover.
    const { error: labelErr } = await supabase.from("task_labels").insert(
      DEFAULT_BOARD_LABEL_COLORS.map((color, i) => ({ board_id: created.id, name: "", color, position: i })),
    );
    if (labelErr) console.error("[TaskBoard] failed to seed labels:", labelErr);
    return created.id;
  }, []);

  const fetchAll = useCallback(async () => {
    if (!projectId) return;
    setLoadError(null);
    try {
      const [{ data: pj, error: pjErr }, { data: pf }, { data: mem }] = await Promise.all([
        supabase.from("projects").select("*").eq("id", projectId).maybeSingle(),
        supabase.from("profiles").select("id, full_name, email, photo_url"),
        supabase.from("project_members").select("user_id, role").eq("project_id", projectId),
      ]);
      if (pjErr) throw pjErr;
      if (!pj) {
        setLoadError("Board not found or you don't have access.");
        setLoading(false);
        return;
      }
      if (pj.archived) {
        setLoadError("This board has been closed.");
        setLoading(false);
        return;
      }
      setProject(pj);
      recordRecentBoard(projectId);
      setProfiles((pf || []) as Profile[]);
      setMembers((mem || []) as any);

      const bId = await ensureBoard(projectId);
      if (!bId) {
        setLoadError("Could not load or create this board.");
        setLoading(false);
        return;
      }
      setBoardId(bId);

      const [{ data: cols }, { data: tks }, { count: totalCount }] = await Promise.all([
        supabase.from("task_columns").select("*").eq("board_id", bId).eq("archived", false).order("position"),
        supabase.from("tasks").select("*").eq("project_id", projectId).eq("archived", false).order("position"),
        // Ticket keys must stay unique even once a task is archived (it keeps
        // its key), so count all tasks here, not just the active ones above.
        supabase.from("tasks").select("id", { count: "exact", head: true }).eq("project_id", projectId),
      ]);
      setColumns((cols || []) as KanbanColumnData[]);

      // A mirror card's own row only really holds project_id/column_id/
      // position/mirror_of_task_id — its title/description/labels/priority/
      // due date/assignee on the board face always reflect the original
      // card live, same as Trello's own Mirror cards, so overlay those
      // fields from the original before this board ever renders it.
      let effectiveTasks = (tks || []) as KanbanTask[];
      const mirrorIds = effectiveTasks.filter((t) => t.mirror_of_task_id).map((t) => t.mirror_of_task_id as string);
      if (mirrorIds.length > 0) {
        const { data: originals } = await supabase.from("tasks").select("*").in("id", mirrorIds);
        const originalById = new Map((originals || []).map((o: any) => [o.id, o]));
        effectiveTasks = effectiveTasks.map((t) => {
          if (!t.mirror_of_task_id) return t;
          const original = originalById.get(t.mirror_of_task_id);
          if (!original) return t;
          return {
            ...t,
            title: original.title,
            description: original.description,
            priority: original.priority,
            due_date: original.due_date,
            start_date: original.start_date,
            assignee_id: original.assignee_id,
            labels: original.labels,
            completed_at: original.completed_at,
          };
        });
      }
      setTasks(effectiveTasks);
      setTaskCounter(totalCount || 0);

      // Checklist progress shown on a mirror card is the original's own
      // checklist, so look its counts up under the original's id but store
      // them keyed by the mirror's own id (what KanbanColumn looks up by).
      const effectiveIdForChecklist = new Map(effectiveTasks.map((t) => [t.id, t.mirror_of_task_id || t.id]));
      const checklistLookupIds = Array.from(new Set(Array.from(effectiveIdForChecklist.values())));
      if (checklistLookupIds.length > 0) {
        const { data: items } = await supabase
          .from("task_checklist_items")
          .select("task_id, done")
          .in("task_id", checklistLookupIds);
        const rawCounts: Record<string, { done: number; total: number }> = {};
        (items || []).forEach((it: any) => {
          if (!rawCounts[it.task_id]) rawCounts[it.task_id] = { done: 0, total: 0 };
          rawCounts[it.task_id].total += 1;
          if (it.done) rawCounts[it.task_id].done += 1;
        });
        const counts: Record<string, { done: number; total: number }> = {};
        effectiveIdForChecklist.forEach((lookupId, ownId) => {
          if (rawCounts[lookupId]) counts[ownId] = rawCounts[lookupId];
        });
        setChecklistCounts(counts);
      } else {
        setChecklistCounts({});
      }
    } catch (e: any) {
      console.error("[TaskBoard] fetchAll error:", e);
      setLoadError(e.message || "Failed to load project.");
    } finally {
      setLoading(false);
    }
  }, [projectId, ensureBoard]);

  // Switching boards (e.g. via the BoardSearchCreate bar) changes projectId
  // but keeps this same TaskBoard instance mounted — without this, the old
  // board's columns/tasks stay rendered and interactive while the new
  // project's data is still loading, so a task created in that window could
  // get the new project_id but the previous board's stale column/board ids.
  useEffect(() => {
    setLoading(true);
    setProject(null);
    setBoardId(null);
    setColumns([]);
    setTasks([]);
  }, [projectId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useRealtimeSubscription("tasks", fetchAll, `tasks-${projectId}`);
  useRealtimeSubscription("task_columns", fetchAll, `cols-${projectId}`);
  useRealtimeSubscription("task_checklist_items", fetchAll, `checklist-${projectId}`);
  useRealtimeSubscription("task_checklists", fetchAll, `checklists-${projectId}`);

  const [boardLabels, setBoardLabels] = useState<TaskLabel[]>([]);
  const fetchBoardLabels = useCallback(async () => {
    if (!boardId) { setBoardLabels([]); return; }
    const { data } = await supabase.from("task_labels").select("*").eq("board_id", boardId).order("position");
    setBoardLabels((data || []) as TaskLabel[]);
  }, [boardId]);
  useEffect(() => { fetchBoardLabels(); }, [fetchBoardLabels]);
  useRealtimeSubscription("task_labels", fetchBoardLabels, `labels-${projectId}`);

  const toggleTaskLabel = async (task: KanbanTask, labelId: string) => {
    const current = task.labels || [];
    const next = current.includes(labelId) ? current.filter((l) => l !== labelId) : [...current, labelId];
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, labels: next } : t)));
    if (activeTask?.id === task.id) setActiveTask((at) => (at ? { ...at, labels: next } : at));
    const { error } = await supabase.from("tasks").update({ labels: next }).eq("id", task.id);
    if (error) { toast.error(error.message); fetchAll(); }
  };

  const memberProfiles = useMemo(() => {
    const ids = new Set(members.map((m) => m.user_id));
    if (project?.owner_id) ids.add(project.owner_id);
    return profiles.filter((p) => ids.has(p.id));
  }, [members, profiles, project]);

  const tasksByColumn = useMemo(() => {
    const map: Record<string, KanbanTask[]> = {};
    columns.forEach((c) => { map[c.id] = []; });
    tasks.forEach((t) => {
      if (t.column_id && map[t.column_id]) map[t.column_id].push(t);
    });
    Object.keys(map).forEach((k) => map[k].sort((a, b) => a.position - b.position));
    return map;
  }, [tasks, columns]);

  const profileFor = (id: string | null) => (id ? profiles.find((p) => p.id === id) || null : null);

  /* ---------- DnD handlers ---------- */
  const findColumnIdForTask = (taskId: string) => tasks.find((t) => t.id === taskId)?.column_id || null;

  const handleDragStart = (e: DragStartEvent) => {
    if (e.active.data.current?.type === "column") return; // KanbanColumn styles its own drag state
    const t = tasks.find((x) => x.id === e.active.id);
    if (t) setDraggingTask(t);
  };

  const handleDragOver = (e: DragOverEvent) => {
    const { active, over } = e;
    if (!over) return;
    if (active.data.current?.type === "column") return; // columns reorder on drop only
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const activeColId = findColumnIdForTask(activeId);
    const overIsColumn = columns.some((c) => c.id === overId);
    const overColId = overIsColumn ? overId : findColumnIdForTask(overId);
    if (!activeColId || !overColId || activeColId === overColId) return;

    // Move between columns optimistically
    setTasks((prev) => prev.map((t) => (t.id === activeId ? { ...t, column_id: overColId } : t)));
  };

  const handleDragEnd = async (e: DragEndEvent) => {
    const { active, over } = e;
    setDraggingTask(null);
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    if (active.data.current?.type === "column") {
      // closestCorners can resolve `over` to a card nested inside a column
      // (not the column itself) when dragging across a taller column —
      // fall back to that card's own column so the drop still lands.
      const overColumnId = columns.some((c) => c.id === overId) ? overId : findColumnIdForTask(overId);
      if (!overColumnId || activeId === overColumnId) return;
      const oldIndex = columns.findIndex((c) => c.id === activeId);
      const newIndex = columns.findIndex((c) => c.id === overColumnId);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = arrayMove(columns, oldIndex, newIndex);
      setColumns(reordered);
      const results = await Promise.all(
        reordered.map((c, idx) => supabase.from("task_columns").update({ position: idx }).eq("id", c.id)),
      );
      const firstErr = results.find((r) => r.error);
      if (firstErr?.error) {
        toast.error(firstErr.error.message);
        fetchAll();
      }
      return;
    }

    const activeTaskRow = tasks.find((t) => t.id === activeId);
    if (!activeTaskRow) return;

    const overIsColumn = columns.some((c) => c.id === overId);
    const targetColId = overIsColumn ? overId : findColumnIdForTask(overId);
    if (!targetColId) return;
    const targetCol = columns.find((c) => c.id === targetColId);
    if (!targetCol) return;

    // Reorder within target column
    const inCol = tasks.filter((t) => t.column_id === targetColId);
    const oldIndex = inCol.findIndex((t) => t.id === activeId);
    const newIndex = overIsColumn
      ? inCol.length - 1
      : inCol.findIndex((t) => t.id === overId);
    const reordered = arrayMove(inCol, Math.max(oldIndex, 0), Math.max(newIndex, 0));

    // Optimistic local positions
    setTasks((prev) =>
      prev.map((t) => {
        if (t.column_id !== targetColId) return t;
        const idx = reordered.findIndex((r) => r.id === t.id);
        return { ...t, position: idx };
      }),
    );

    // Persist position + status/column for moved card
    const updates = reordered.map((t, idx) =>
      supabase
        .from("tasks")
        .update({
          column_id: targetColId,
          status: targetCol.status as any,
          position: idx,
          ...(t.id === activeId && targetCol.status === "done"
            ? { completed_at: new Date().toISOString() }
            : {}),
        })
        .eq("id", t.id),
    );
    const results = await Promise.all(updates);
    const firstErr = results.find((r) => r.error);
    if (firstErr?.error) {
      toast.error(firstErr.error.message);
      fetchAll();
    }
  };

  /* ---------- Task CRUD ---------- */
  const openCreate = (colId: string) => {
    setCreateColId(colId);
    setForm({ title: "", description: "", priority: "medium", assignee_id: "", due_date: "" });
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (!form.title || !createColId || !boardId) { toast.error("Title required"); return; }
    const col = columns.find((c) => c.id === createColId);
    const ticketKey = `${project?.key}-${taskCounter + 1}`;
    // Generate the id client-side and add the card to local state right
    // away instead of waiting on the realtime refetch — if that channel is
    // ever slow or drops the event, the card would otherwise look like it
    // was never created even though the insert succeeded.
    const newId = crypto.randomUUID();
    const position = tasksByColumn[createColId]?.length || 0;
    const { error } = await supabase.from("tasks").insert({
      id: newId,
      project_id: projectId!,
      board_id: boardId,
      column_id: createColId,
      ticket_key: ticketKey,
      title: form.title,
      description: form.description || null,
      status: (col?.status || "todo") as any,
      priority: form.priority as any,
      assignee_id: form.assignee_id || null,
      reporter_id: user!.id,
      due_date: form.due_date || null,
      position,
    });
    if (error) { toast.error(error.message); return; }
    setTasks((prev) => [...prev, {
      id: newId, ticket_key: ticketKey, title: form.title, description: form.description || null,
      priority: form.priority, assignee_id: form.assignee_id || null, due_date: form.due_date || null,
      column_id: createColId, status: col?.status || "todo", position, labels: null,
    } as KanbanTask]);
    setTaskCounter((c) => c + 1);
    toast.success("Task created");
    setCreateOpen(false);
  };

  // Trello-style inline "+ Add a card" — just a title, created directly
  // without the full Create Task dialog; the rest (description, assignee,
  // due date, priority) gets filled in later by opening the card. Returns
  // whether it succeeded so the inline form can keep/restore the draft on
  // failure instead of silently dropping what was typed.
  //
  // `atIndex` is the UI-visible slot within this column's cards (0 = top;
  // omitted/past the end = append at the bottom), matching the hover "+"
  // gaps shown above each card. It's resolved to the *actual* stored
  // position of the card currently at that slot rather than used as a raw
  // position value — drag-and-drop only renumbers the destination column
  // on a move, so a column a card was dragged out of can have gaps, and
  // treating the slot index as a position would shift the wrong cards.
  const quickCreateTask = async (columnId: string, title: string, atIndex?: number): Promise<boolean> => {
    const trimmed = title.trim();
    if (!trimmed || !boardId) return false;
    const col = columns.find((c) => c.id === columnId);
    const colTasks = tasksByColumn[columnId] || [];
    const insertPos = atIndex === undefined || atIndex >= colTasks.length
      ? Math.max(-1, ...colTasks.map((t) => t.position)) + 1
      : colTasks[atIndex].position;
    const toShift = colTasks.filter((t) => t.position >= insertPos);
    if (toShift.length) {
      const shiftResults = await Promise.all(
        toShift.map((t) => supabase.from("tasks").update({ position: t.position + 1 }).eq("id", t.id)),
      );
      const shiftErr = shiftResults.find((r) => r.error);
      if (shiftErr?.error) { toast.error(shiftErr.error.message); return false; }
      const shiftedIds = new Set(toShift.map((t) => t.id));
      setTasks((prev) => prev.map((t) => (shiftedIds.has(t.id) ? { ...t, position: t.position + 1 } : t)));
    }
    const ticketKey = `${project?.key}-${taskCounter + 1}`;
    // Generate the id client-side and add the card to local state right
    // away instead of waiting on the realtime refetch — if that channel is
    // ever slow or drops the event, the card would otherwise look like it
    // was never created even though the insert succeeded.
    const newId = crypto.randomUUID();
    const { error } = await supabase.from("tasks").insert({
      id: newId,
      project_id: projectId!,
      board_id: boardId,
      column_id: columnId,
      ticket_key: ticketKey,
      title: trimmed,
      status: (col?.status || "todo") as Database["public"]["Enums"]["task_status"],
      priority: "medium" as Database["public"]["Enums"]["task_priority"],
      reporter_id: user!.id,
      position: insertPos,
    });
    if (error) { toast.error(error.message); fetchAll(); return false; }
    setTasks((prev) => [...prev, {
      id: newId, ticket_key: ticketKey, title: trimmed, description: null,
      priority: "medium", assignee_id: null, due_date: null,
      column_id: columnId, status: col?.status || "todo", position: insertPos, labels: null,
    } as KanbanTask]);
    // Advance locally rather than wait for the realtime refetch — the
    // inline form stays open for back-to-back submits, and two quick
    // creates before that refetch lands would otherwise reuse the same
    // ticket_key.
    setTaskCounter((c) => c + 1);
    return true;
  };

  const openTaskIdRef = useRef<string | null>(null);

  const openTask = async (clicked: KanbanTask) => {
    // A mirror card has no content of its own — opening one opens the real
    // original card's detail dialog instead, same as Trello's own Mirror
    // cards ("view and edit the original card's details without leaving
    // the board you're on").
    let t = clicked;
    if (clicked.mirror_of_task_id) {
      const { data: original } = await supabase.from("tasks").select("*").eq("id", clicked.mirror_of_task_id).maybeSingle();
      if (!original) { toast.error("Original card could not be found"); return; }
      t = original as KanbanTask;
    }
    setActiveTask(t);
    setEditingDescription(false);
    openTaskIdRef.current = t.id;
    const [{ data }, { data: cls }, { data: items }, { data: attach }, { data: assignees }] = await Promise.all([
      supabase.from("task_comments").select("*").eq("task_id", t.id).order("created_at"),
      supabase.from("task_checklists").select("*").eq("task_id", t.id).order("position"),
      supabase.from("task_checklist_items").select("*").eq("task_id", t.id).order("position"),
      supabase.from("task_card_attachments" as any).select("*").eq("task_id", t.id).order("created_at"),
      supabase.from("task_assignees" as any).select("user_id").eq("task_id", t.id),
    ]);
    if (openTaskIdRef.current !== t.id) return;
    setComments(data || []);
    setChecklists(cls || []);
    setChecklistItems(items || []);
    setAttachments((attach || []) as unknown as TaskAttachment[]);
    setTaskAssigneeIds(((assignees || []) as { user_id: string }[]).map((a) => a.user_id));
  };

  const toggleAssignee = async (userId: string) => {
    if (!activeTask || !user) return;
    const isSelected = taskAssigneeIds.includes(userId);
    setTaskAssigneeIds((prev) => (isSelected ? prev.filter((id) => id !== userId) : [...prev, userId]));
    const taskId = activeTask.id;
    if (isSelected) {
      const { error } = await supabase.from("task_assignees" as any).delete().eq("task_id", taskId).eq("user_id", userId);
      if (error) { toast.error(error.message); setTaskAssigneeIds((prev) => [...prev, userId]); }
    } else {
      const { error } = await supabase.from("task_assignees" as any).insert({ task_id: taskId, user_id: userId, assigned_by: user.id });
      if (error) { toast.error(error.message); setTaskAssigneeIds((prev) => prev.filter((id) => id !== userId)); }
    }
  };

  const refreshAttachments = async (taskId: string) => {
    const { data } = await supabase.from("task_card_attachments" as any).select("*").eq("task_id", taskId).order("created_at");
    if (openTaskIdRef.current !== taskId) return;
    setAttachments((data || []) as unknown as TaskAttachment[]);
  };

  const addAttachmentLink = async (url: string, name: string) => {
    if (!activeTask || !user) return;
    const { error } = await supabase.from("task_card_attachments" as any).insert({
      task_id: activeTask.id, kind: "link", url, name, created_by: user.id,
    });
    if (error) { toast.error(error.message); return; }
    refreshAttachments(activeTask.id);
  };

  const addAttachmentFile = async (file: File) => {
    if (!activeTask || !user) return;
    try {
      const [url] = await uploadAttachments([file], user.id);
      const { error } = await supabase.from("task_card_attachments" as any).insert({
        task_id: activeTask.id, kind: "file", url, name: file.name, created_by: user.id,
      });
      if (error) { toast.error(error.message); return; }
      refreshAttachments(activeTask.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload file");
    }
  };

  const deleteAttachment = async (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    const { error } = await supabase.from("task_card_attachments" as any).delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      if (activeTask) refreshAttachments(activeTask.id);
    }
  };

  const refreshChecklists = async (taskId: string) => {
    const { data } = await supabase.from("task_checklists").select("*").eq("task_id", taskId).order("position");
    if (openTaskIdRef.current !== taskId) return;
    setChecklists(data || []);
  };

  const refreshChecklistItems = async (taskId: string) => {
    const { data } = await supabase
      .from("task_checklist_items")
      .select("*")
      .eq("task_id", taskId)
      .order("position");
    if (openTaskIdRef.current !== taskId) return;
    setChecklistItems(data || []);
  };

  const itemsByChecklist = useMemo(() => {
    const map: Record<string, TaskChecklistItemRow[]> = {};
    checklistItems.forEach((it) => {
      if (!map[it.checklist_id]) map[it.checklist_id] = [];
      map[it.checklist_id].push(it);
    });
    return map;
  }, [checklistItems]);

  const addChecklist = async (title: string, copyFromId: string | null) => {
    if (!activeTask) return;
    const { data: created, error } = await supabase.from("task_checklists").insert({
      task_id: activeTask.id,
      title,
      position: checklists.length,
      created_by: user!.id,
    }).select("id").single();
    if (error || !created) { toast.error(error?.message || "Could not add checklist"); return; }
    if (copyFromId) {
      const sourceItems = checklistItems.filter((it) => it.checklist_id === copyFromId);
      if (sourceItems.length > 0) {
        const { error: copyErr } = await supabase.from("task_checklist_items").insert(
          sourceItems.map((it, idx) => ({
            task_id: activeTask.id,
            checklist_id: created.id,
            text: it.text,
            position: idx,
            created_by: user!.id,
          })),
        );
        if (copyErr) toast.error(copyErr.message);
      }
    }
    refreshChecklists(activeTask.id);
    refreshChecklistItems(activeTask.id);
  };

  const renameChecklist = async (checklistId: string, title: string) => {
    setChecklists((prev) => prev.map((c) => (c.id === checklistId ? { ...c, title } : c)));
    const { error } = await supabase.from("task_checklists").update({ title }).eq("id", checklistId);
    if (error) { toast.error(error.message); if (activeTask) refreshChecklists(activeTask.id); }
  };

  const deleteChecklist = async (checklistId: string) => {
    const { error } = await supabase.from("task_checklists").delete().eq("id", checklistId);
    if (error) { toast.error(error.message); return; }
    if (activeTask) { refreshChecklists(activeTask.id); refreshChecklistItems(activeTask.id); }
  };

  const addChecklistItem = async (checklistId: string, text: string) => {
    if (!activeTask) return;
    const { error } = await supabase.from("task_checklist_items").insert({
      task_id: activeTask.id,
      checklist_id: checklistId,
      text,
      position: (itemsByChecklist[checklistId] || []).length,
      created_by: user!.id,
    });
    if (error) { toast.error(error.message); return; }
    refreshChecklistItems(activeTask.id);
  };

  const toggleChecklistItem = async (itemId: string, done: boolean) => {
    const { error } = await supabase.from("task_checklist_items").update({ done }).eq("id", itemId);
    if (error) { toast.error(error.message); return; }
    if (activeTask) refreshChecklistItems(activeTask.id);
  };

  const deleteChecklistItem = async (itemId: string) => {
    const { error } = await supabase.from("task_checklist_items").delete().eq("id", itemId);
    if (error) { toast.error(error.message); return; }
    if (activeTask) refreshChecklistItems(activeTask.id);
  };

  const editChecklistItem = async (itemId: string, text: string) => {
    const { error } = await supabase.from("task_checklist_items").update({ text }).eq("id", itemId);
    if (error) { toast.error(error.message); return; }
    if (activeTask) refreshChecklistItems(activeTask.id);
  };

  // Trello's "Convert to card": the item's text becomes a new card at the
  // bottom of this task's own column, and the checklist item is removed.
  const convertChecklistItemToCard = async (itemId: string, text: string) => {
    if (!activeTask?.column_id) { toast.error("This task has no column to add the card to"); return; }
    const ok = await quickCreateTask(activeTask.column_id, text);
    if (ok) await deleteChecklistItem(itemId);
  };

  const updateTask = async (patch: Partial<KanbanTask> & { reminder_sent_at?: string | null }) => {
    if (!activeTask) return;
    const { error } = await supabase.from("tasks").update(patch as any).eq("id", activeTask.id);
    if (error) { toast.error(error.message); return; }
    setActiveTask({ ...activeTask, ...patch } as KanbanTask);
    fetchAll();
  };

  const addComment = async () => {
    if (!activeTask || !newComment.trim()) return;
    const { error } = await supabase.from("task_comments").insert({
      task_id: activeTask.id, user_id: user!.id, body: newComment.trim(),
    });
    if (error) { toast.error(error.message); return; }
    setNewComment("");
    const { data } = await supabase.from("task_comments").select("*").eq("task_id", activeTask.id).order("created_at");
    setComments(data || []);
  };

  // Trello-style "mark complete" toggle on a card — independent of which
  // column/status the task is in, unlike moving it to a "Done" column.
  const toggleComplete = async (task: KanbanTask) => {
    const next = task.completed_at ? null : new Date().toISOString();
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed_at: next } : t)));
    // A mirror card's completion state is the original's own — toggling it
    // here updates the real original task, not the mirror row itself.
    const targetId = task.mirror_of_task_id || task.id;
    const { error } = await supabase.from("tasks").update({ completed_at: next }).eq("id", targetId);
    if (error) { toast.error(error.message); fetchAll(); }
  };

  // Trello-style "archive" on a completed card — hides it from the board
  // without deleting it, so comments/checklist/attachments/activity stay
  // intact. A soft update (not delete) also goes through the same "Members
  // update tasks" RLS policy as the complete-toggle, so a board member or
  // the task's own assignee (not just the owner/admin) can archive it too.
  const archiveTask = async (task: KanbanTask) => {
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    const { error } = await supabase.from("tasks").update({ archived: true }).eq("id", task.id);
    if (error) { toast.error(error.message); fetchAll(); return; }
    toast.success("Card archived");
  };

  // Opens the Trello-style "Copy card" dialog (Name, Keep labels, Board →
  // List → Position); the dialog itself performs the insert once confirmed.
  const [copyDialogTask, setCopyDialogTask] = useState<KanbanTask | null>(null);

  // Opens the Trello-style "Move card" dialog (Board → List → Position);
  // the dialog itself performs the update once the user confirms.
  const [moveDialogTask, setMoveDialogTask] = useState<KanbanTask | null>(null);

  // Opens the Trello-style "Mirror card" dialog (Board → List → Position);
  // the dialog itself inserts the mirror row once the user confirms.
  const [mirrorDialogTask, setMirrorDialogTask] = useState<KanbanTask | null>(null);

  /* ---------- Column CRUD ---------- */
  const addColumn = async (name: string) => {
    if (!name.trim() || !boardId) return;
    const { error } = await supabase.from("task_columns").insert({
      board_id: boardId,
      name: name.trim(),
      status: "todo",
      position: columns.length,
    });
    if (error) { toast.error(error.message); return; }
  };

  const deleteColumn = async (colId: string) => {
    if ((tasksByColumn[colId] || []).length > 0) {
      toast.error("Move or delete tasks in this column first.");
      return;
    }
    const { error } = await supabase.from("task_columns").delete().eq("id", colId);
    if (error) { toast.error(error.message); return; }
    toast.success("Column deleted");
  };

  // Trello's "Archive this list" — hides the list (and its cards stay put,
  // just no longer shown on the board) without deleting anything, same
  // soft-archive approach as archiveTask above.
  const archiveColumn = async (colId: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== colId));
    const { error } = await supabase.from("task_columns").update({ archived: true }).eq("id", colId);
    if (error) { toast.error(error.message); fetchAll(); return; }
    toast.success("List archived");
  };

  // Trello's "Copy list" — creates a new, empty list with the given name
  // immediately to the right of the one copied (cards aren't duplicated,
  // matching the simple Name-only copy dialog this board offers).
  const copyColumn = async (colId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || !boardId) return;
    const source = columns.find((c) => c.id === colId);
    if (!source) return;
    const toShift = columns.filter((c) => c.position > source.position);
    if (toShift.length) {
      await Promise.all(toShift.map((c) =>
        supabase.from("task_columns").update({ position: c.position + 1 }).eq("id", c.id),
      ));
    }
    const { error } = await supabase.from("task_columns").insert({
      board_id: boardId,
      name: trimmed,
      status: source.status,
      position: source.position + 1,
    });
    if (error) { toast.error(error.message); fetchAll(); return; }
    toast.success("List copied");
    fetchAll();
  };

  const renameColumn = async (colId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setColumns((prev) => prev.map((c) => (c.id === colId ? { ...c, name: trimmed } : c)));
    const { error } = await supabase.from("task_columns").update({ name: trimmed }).eq("id", colId);
    if (error) { toast.error(error.message); fetchAll(); }
  };

  /* ---------- Render ---------- */
  if (loading) {
    // Keep the same page shell (back button, search bar) in place instead of
    // blanking the whole panel to a bare spinner — less jarring when
    // switching into a board from the sidebar.
    return (
      <div className="flex flex-col gap-4">
        <div className="flex justify-center shrink-0">
          <BoardSearchCreate />
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Button size="icon" variant="ghost" aria-label={t("Back to boards")} onClick={() => navigate("/tasks")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2 text-muted-foreground text-sm py-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading board…
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="max-w-md mx-auto py-16 text-center">
        <AlertCircle className="h-10 w-10 mx-auto text-destructive mb-3" />
        <h3 className="font-semibold mb-1">Couldn't open this board</h3>
        <p className="text-sm text-muted-foreground mb-4">{loadError || "Unknown error"}</p>
        <Button variant="outline" onClick={() => navigate("/tasks")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Tasks
        </Button>
      </div>
    );
  }

  const isOwnerOrAdmin = project.owner_id === user?.id || role === "admin";
  // A board member explicitly promoted to the "Owner" member-role (Share
  // dialog) can change Visibility too — same as the actual project owner
  // or a global admin — without taking over projects.owner_id itself or
  // gaining the board-owner-only actions (Close board, delete a list).
  const canEditVisibility = isOwnerOrAdmin || members.some((m) => m.user_id === user?.id && m.role === "owner");
  // A Public-visibility board can be viewed by non-members, but the
  // "Members view tasks"/"Members manage boards" RLS policies only let
  // members, admins, or Workspace-visibility viewers mutate it — gate the
  // column drag and card-complete toggle the same way so read-only
  // viewers aren't offered actions that will just be rejected.
  const canEditBoard = isOwnerOrAdmin
    || members.some((m) => m.user_id === user?.id)
    || project.visibility === "workspace";

  // Trello-style inline-editable board title: click the title to edit it in place.
  const saveTitle = async () => {
    setEditingTitle(false);
    const name = titleDraft.trim();
    if (!name || name === project.name) return;
    const { error } = await supabase.from("projects").update({ name }).eq("id", project.id);
    if (error) { toast.error(error.message); return; }
    setProject((p) => ({ ...p, name }));
  };

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-3.5rem-1.5rem)] sm:h-[calc(100vh-3.5rem-2rem)] md:h-[calc(100vh-3.5rem-3rem)]">
      {/* Same search-boards / create-board bar as the Tasks home screen, so you
          can jump to or create another board without leaving this one. */}
      <div className="flex justify-center shrink-0">
        <BoardSearchCreate />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Button size="icon" variant="ghost" aria-label={t("Back to boards")} onClick={() => navigate("/tasks")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            {editingTitle ? (
              <Input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.currentTarget.blur(); }
                  else if (e.key === "Escape") { setEditingTitle(false); }
                }}
                className="text-2xl font-semibold h-auto py-0.5 px-1 -mx-1 w-auto min-w-[12rem]"
              />
            ) : (
              <h2
                className={cn(
                  "text-2xl font-semibold truncate rounded px-1 -mx-1",
                  canEditBoard && "cursor-text hover:bg-accent"
                )}
                onClick={() => { if (!canEditBoard) return; setTitleDraft(project.name); setEditingTitle(true); }}
              >
                {project.name}
              </h2>
            )}
            {project.description && !editingTitle && (
              <p className="text-sm text-muted-foreground">{project.description}</p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {project.visibility !== "private" && (
            <Button variant="outline" size="sm" onClick={() => setMembersOpen(true)}>
              <UserPlus className="mr-1 h-4 w-4" /> Share ({members.length})
            </Button>
          )}
          <ProjectMemberSelector
            projectId={projectId!}
            project={project}
            members={members}
            onChanged={fetchAll}
            open={membersOpen}
            onOpenChange={setMembersOpen}
          />
          <BoardMenu
            project={project}
            canEdit={isOwnerOrAdmin}
            canEditVisibility={canEditVisibility}
            onOpenMembers={() => setMembersOpen(true)}
            onProjectUpdated={(patch) => setProject((p) => ({ ...p, ...patch }))}
            onTaskRestored={fetchAll}
            onColumnRestored={fetchAll}
          />
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        {/* flex-1 + min-h-0 lets this row fill the rest of the viewport
            (instead of stopping wherever the cards end), so the
            horizontal scrollbar sits at the bottom of the page like
            Trello's board view. items-start keeps each column sized to
            its own cards (not stretched to the row's full height) —
            KanbanColumn caps itself at max-h-full and scrolls internally
            once a column's own cards exceed that. */}
        <SortableContext items={columns.map((c) => c.id)} strategy={horizontalListSortingStrategy}>
          <div className="flex-1 min-h-0 flex items-start gap-3 overflow-x-auto pb-4 -mx-1 px-1">
            {columns.map((col) => (
              <KanbanColumn
                key={col.id}
                column={col}
                tasks={tasksByColumn[col.id] || []}
                profiles={profiles}
                onQuickCreateTask={quickCreateTask}
                onOpenTask={openTask}
                onDeleteColumn={deleteColumn}
                onArchiveColumn={archiveColumn}
                onCopyColumn={copyColumn}
                onRenameColumn={renameColumn}
                onToggleComplete={toggleComplete}
                onArchiveTask={archiveTask}
                onCopyTask={setCopyDialogTask}
                onMoveTask={setMoveDialogTask}
                onMirrorTask={setMirrorDialogTask}
                boardId={boardId || undefined}
                boardLabels={boardLabels}
                onToggleTaskLabel={toggleTaskLabel}
                canDelete={isOwnerOrAdmin}
                canDrag={canEditBoard}
                canEditBoard={canEditBoard}
                currentUserId={user?.id}
                checklistCounts={checklistCounts}
              />
            ))}
            {canEditBoard && (
              <AddListInline
                label={columns.length === 0 ? "Add a list" : "Add another list"}
                onAdd={addColumn}
              />
            )}
          </div>
        </SortableContext>

        <DragOverlay>
          {draggingTask && (
            <KanbanCard
              task={draggingTask}
              assignee={profileFor(draggingTask.assignee_id)}
              onClick={() => {}}
              isOverlay
            />
          )}
        </DragOverlay>
      </DndContext>

      {/* Create Task Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Create Task")}</DialogTitle>
            <DialogDescription>{t("Add a new ticket to this column.")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t("Title")}</Label>
              <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <Label>{t("Description")}</Label>
              <Textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("Priority")}</Label>
                <Select value={form.priority} onValueChange={(v) => setForm((f) => ({ ...f, priority: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("Due Date")}</Label>
                <Input type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>{t("Assignee")}</Label>
              <EmployeePicker
                value={form.assignee_id || null}
                onChange={(id) => setForm((f) => ({ ...f, assignee_id: id || "" }))}
                placeholder={t("Select assignee")}
                restrictToIds={memberProfiles.map((p) => p.id)}
              />
            </div>
          </div>
          <DialogFooter><Button onClick={submitCreate}>{t("Create")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task Detail Dialog */}
      <Dialog open={!!activeTask} onOpenChange={(o) => { if (!o) { setActiveTask(null); openTaskIdRef.current = null; } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto top-8 translate-y-0">
          {activeTask && (
            <>
              <div className="-mt-1 -mx-1 mb-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto gap-1.5 px-2 py-1 text-sm font-medium"
                  onClick={() => setMoveDialogTask(activeTask)}
                >
                  {columns.find((c) => c.id === activeTask.column_id)?.name || "Move"}
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
              <DialogHeader>
                <DialogTitle>
                  <Input
                    value={activeTask.title}
                    onChange={(e) => setActiveTask({ ...activeTask, title: e.target.value })}
                    onBlur={(e) => updateTask({ title: e.target.value })}
                    className="border-0 shadow-none px-1 -ml-1 text-lg font-semibold focus-visible:ring-1 focus-visible:ring-primary/40 focus-visible:bg-accent/50"
                  />
                </DialogTitle>
              </DialogHeader>
              {/* Trello's row of quick-add shortcuts under the title: direct
                  Labels / Dates / Checklist buttons (no "+ Add" menu or
                  Members here — assignees are managed from the board/card
                  menu instead). */}
              <div className="flex items-center gap-2 flex-wrap -mt-1">
                {boardId && (
                  <TaskLabelsPopover
                    boardId={boardId}
                    selectedIds={activeTask.labels || []}
                    onToggle={(labelId) => toggleTaskLabel(activeTask, labelId)}
                    trigger={
                      <Button ref={labelsTriggerRef} variant="outline" size="sm" className="h-auto py-1.5">
                        <Tag className="h-4 w-4 mr-1.5" /> Labels
                      </Button>
                    }
                  />
                )}
                <div ref={datesWrapperRef}>
                  <TaskDatesPopover
                    startDate={activeTask.start_date || null}
                    dueDate={activeTask.due_date || null}
                    recurring={activeTask.recurring || null}
                    reminder={activeTask.reminder || null}
                    onSave={(patch) => updateTask({ ...patch, reminder_sent_at: null })}
                  />
                </div>
                <AddChecklistPopover
                  nextDefaultTitle={checklists.length === 0 ? "Checklist" : `Checklist ${checklists.length + 1}`}
                  existingChecklists={checklists.map((c) => ({ id: c.id, title: c.title }))}
                  onAdd={addChecklist}
                  trigger={
                    <Button ref={addChecklistTriggerRef} variant="outline" size="sm" className="h-auto py-1.5">
                      <CheckSquare className="h-4 w-4 mr-1.5" /> Checklist
                    </Button>
                  }
                />
                <AddAttachmentPopover
                  onAddLink={addAttachmentLink}
                  onAddFile={addAttachmentFile}
                  trigger={
                    <Button variant="outline" size="sm" className="h-auto py-1.5">
                      <Paperclip className="h-4 w-4 mr-1.5" /> Attachment
                    </Button>
                  }
                />
              </div>
              <div className="max-w-xs">
                <Label className="text-xs text-muted-foreground">{t("Assignee")}</Label>
                {/* Everyone checked here gets this card's own due-date
                    reminder notification — board "Share" only grants board
                    access, it doesn't assign the card to anyone. Options
                    are this board's own members (whoever Share added, plus
                    its owner — already a member on every board), not every
                    employee in the company. */}
                <TaskAssigneesPopover
                  members={members.map((m) => profileFor(m.user_id)).filter((p): p is Profile => !!p)}
                  selectedIds={taskAssigneeIds}
                  onToggle={toggleAssignee}
                  className="h-8 mt-1"
                />
              </div>
              {(activeTask.labels?.length || 0) > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTask.labels!.map((id) => {
                    const l = boardLabels.find((bl) => bl.id === id);
                    if (!l) return null;
                    return (
                      <span
                        key={id}
                        className="h-6 min-w-[2.5rem] px-2 rounded-md flex items-center justify-center text-xs font-medium text-white"
                        style={{ backgroundColor: l.color }}
                      >
                        {l.name}
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="sm:flex-[3] min-w-0 space-y-4">
                  <div>
                    <Label>{t("Description")}</Label>
                    {editingDescription ? (
                      <div className="space-y-2 mt-1">
                        <Textarea
                          autoFocus
                          value={descriptionDraft}
                          onChange={(e) => setDescriptionDraft(e.target.value)}
                          rows={5}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => { updateTask({ description: descriptionDraft }); setEditingDescription(false); }}
                          >
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditingDescription(false)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setDescriptionDraft(activeTask.description || ""); setEditingDescription(true); }}
                        className={cn(
                          "w-full min-h-[64px] mt-1 rounded-md border border-input bg-muted/40 hover:bg-muted/60 transition-colors",
                          "text-left text-sm px-3 py-2 whitespace-pre-wrap break-words",
                          !activeTask.description && "text-muted-foreground",
                        )}
                      >
                        {activeTask.description || "Add a more detailed description..."}
                      </button>
                    )}
                  </div>

                  <TaskAttachmentsList
                    attachments={attachments}
                    onAddLink={addAttachmentLink}
                    onAddFile={addAttachmentFile}
                    onDelete={deleteAttachment}
                  />

                  {checklists.map((cl) => (
                    <TaskChecklist
                      key={cl.id}
                      id={cl.id}
                      title={cl.title}
                      items={itemsByChecklist[cl.id] || []}
                      onRename={(title) => renameChecklist(cl.id, title)}
                      onDelete={() => deleteChecklist(cl.id)}
                      onToggleItem={toggleChecklistItem}
                      onDeleteItem={deleteChecklistItem}
                      onConvertItem={convertChecklistItemToCard}
                      onEditItem={editChecklistItem}
                      onAddItem={(text) => addChecklistItem(cl.id, text)}
                    />
                  ))}
                </div>

                <div className="sm:flex-[2] min-w-0 space-y-2 sm:border-l sm:pl-4">
                  <Label className="flex items-center gap-1"><MessageSquare className="h-3 w-3" /> Comments and activity</Label>
                  <div className="flex gap-2">
                    <Input
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder={t("Write a comment...")}
                      className="bg-muted/40 border-0 focus-visible:bg-background"
                      onKeyDown={(e) => e.key === "Enter" && addComment()}
                    />
                    <Button size="sm" onClick={addComment}>Post</Button>
                  </div>
                  <div className="space-y-2 max-h-[28rem] overflow-y-auto">
                    {comments.map((c) => {
                      const cp = profileFor(c.user_id);
                      return (
                        <div key={c.id} className="flex gap-2 text-sm">
                          <Avatar className="h-6 w-6">
                            <AvatarImage src={cp?.photo_url || undefined} />
                            <AvatarFallback className="text-[10px]">{(cp?.full_name || "?").slice(0, 2)}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <div className="text-xs text-muted-foreground">
                              {cp?.full_name || cp?.email} · {new Date(c.created_at).toLocaleString()}
                            </div>
                            <div>{c.body}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {projectId && boardId && (
        <>
          <MoveCardDialog
            task={moveDialogTask}
            currentProjectId={projectId}
            currentTaskBoardId={boardId}
            onClose={() => setMoveDialogTask(null)}
            onMoved={() => {
              fetchAll();
              // Moving the task that's open in the detail dialog would
              // otherwise leave activeTask.column_id stale (wrong list shown
              // on the dropdown, checklist-to-card actions targeting the old
              // list) — closing is simplest and safe since the move already
              // succeeded.
              if (activeTask && moveDialogTask && activeTask.id === moveDialogTask.id) {
                setActiveTask(null);
                openTaskIdRef.current = null;
              }
            }}
          />
          <CopyCardDialog
            task={copyDialogTask}
            currentProjectId={projectId}
            currentTaskBoardId={boardId}
            onClose={() => setCopyDialogTask(null)}
            onCopied={fetchAll}
          />
          <MirrorCardDialog
            task={mirrorDialogTask}
            currentProjectId={projectId}
            onClose={() => setMirrorDialogTask(null)}
            onMirrored={fetchAll}
          />
        </>
      )}
    </div>
  );
};

export default TaskBoard;
