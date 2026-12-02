import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import type { KanbanTask } from "@/components/kanban/KanbanCard";

type BoardOption = { id: string; name: string };
type ColumnOption = { id: string; name: string; status: string };

interface Props {
  task: KanbanTask | null;
  /** The task's current board, i.e. projects.id (what the Tasks list calls a "board"). */
  currentProjectId: string;
  onClose: () => void;
  onMirrored: () => void;
}

/** Trello's "Mirror card" dialog: pick a Board → List → Position for a new
 * card that always reflects the original card's title/description/labels/
 * priority/due date/assignee, and opens the original's own detail dialog
 * when clicked, rather than a frozen snapshot like Copy card. */
export const MirrorCardDialog = ({ task, currentProjectId, onClose, onMirrored }: Props) => {
  const [boards, setBoards] = useState<BoardOption[]>([]);
  const [boardId, setBoardId] = useState(currentProjectId);
  const [columns, setColumns] = useState<ColumnOption[]>([]);
  const [columnId, setColumnId] = useState("");
  const [taskBoardId, setTaskBoardId] = useState("");
  const [columnTaskCount, setColumnTaskCount] = useState(0);
  const [position, setPosition] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!task) return;
    setBoardId(currentProjectId);
    (async () => {
      const { data } = await supabase.from("projects").select("id, name").eq("archived", false).order("name");
      setBoards((data || []) as BoardOption[]);
    })();
  }, [task, currentProjectId]);

  useEffect(() => {
    if (!task || !boardId) return;
    (async () => {
      const { data: boardRow } = await supabase.from("task_boards").select("id").eq("project_id", boardId).maybeSingle();
      const tbId = boardRow?.id;
      if (!tbId) { setColumns([]); return; }
      setTaskBoardId(tbId);
      const { data: cols } = await supabase.from("task_columns").select("id, name, status").eq("board_id", tbId).eq("archived", false).order("position");
      setColumns((cols || []) as ColumnOption[]);
      const defaultCol = boardId === currentProjectId ? task.column_id : cols?.[0]?.id;
      setColumnId(defaultCol || cols?.[0]?.id || "");
    })();
  }, [task, boardId, currentProjectId]);

  useEffect(() => {
    if (!columnId) { setColumnTaskCount(0); return; }
    (async () => {
      const { count } = await supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("column_id", columnId)
        .eq("archived", false);
      const n = count || 0;
      setColumnTaskCount(n);
      setPosition(n + 1);
    })();
  }, [columnId]);

  if (!task) return null;

  const mirror = async () => {
    const col = columns.find((c) => c.id === columnId);
    if (!col) return;
    setSaving(true);
    try {
      const { data: toShift } = await supabase
        .from("tasks")
        .select("id, position")
        .eq("column_id", columnId)
        .eq("archived", false)
        .gte("position", position - 1)
        .order("position");
      if (toShift?.length) {
        await Promise.all(toShift.map((t) => supabase.from("tasks").update({ position: t.position + 1 }).eq("id", t.id)));
      }
      const { data: projectRow } = await supabase.from("projects").select("key").eq("id", boardId).maybeSingle();
      const { count: taskCount } = await supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("project_id", boardId);
      const ticketKey = `${projectRow?.key || "TSK"}-${(taskCount || 0) + 1}`;
      const { error } = await supabase.from("tasks").insert({
        project_id: boardId,
        board_id: taskBoardId,
        column_id: columnId,
        ticket_key: ticketKey,
        // The mirror's own title/status only ever matter for ticket-key
        // bookkeeping and satisfying NOT NULL columns — the board always
        // renders this row's title/description/labels/etc. from the
        // original card it mirrors (see TaskBoard's fetchAll).
        title: task.title,
        status: col.status,
        mirror_of_task_id: task.id,
        reporter_id: (await supabase.auth.getUser()).data.user?.id,
        position: position - 1,
      } as never);
      if (error) { toast.error(error.message); return; }
      toast.success("Mirror card created");
      onMirrored();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!task} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xs">
        <DialogHeader><DialogTitle className="text-sm">Mirror card</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Only people with access to this board will be able to view this mirror card.
          </p>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Board</Label>
            <Select value={boardId} onValueChange={setBoardId}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                {boards.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">List</Label>
              <Select value={columnId} onValueChange={setColumnId}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {columns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Position</Label>
              <Select value={String(position)} onValueChange={(v) => setPosition(Number(v))}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: columnTaskCount + 1 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button className="w-full" size="sm" onClick={mirror} disabled={saving || !columnId}>Create mirror card</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default MirrorCardDialog;
