import { ReactNode, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { ChevronLeft, LayoutGrid, X } from "lucide-react";
import { DEFAULT_BOARD_LABEL_COLORS } from "@/lib/taskLabels";

type Visibility = "private" | "workspace";

// Trello-style visibility: who can see the board, and (for "workspace") who
// can edit it too.
const VISIBILITY_OPTIONS: Record<Visibility, { label: string; description: string }> = {
  private: { label: "Private", description: "Only board members can see and edit this board." },
  workspace: { label: "Workspace", description: "Everyone in the company can see and edit this board." },
};

// projects.key must be a unique, short identifier (it prefixes every ticket,
// e.g. "ENG-1") but Trello's own create form has no such field — derive one
// from the title instead, so the person only ever types a title.
const slugKey = (title: string) => {
  const letters = title.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (letters || "BRD").slice(0, 5);
};

// Shared "Create board" popover (menu -> form) used both by the header
// Create button and the dashed "Create new board" tile, so the board
// creation flow — including visibility — only needs to be implemented once.
export const BoardCreatePopover = ({ trigger, align = "end", onCreated }: {
  trigger: ReactNode;
  align?: "start" | "end";
  onCreated?: (projectId: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "form">("menu");
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [creating, setCreating] = useState(false);

  const reset = () => {
    setStep("menu");
    setTitle("");
    setVisibility("private");
  };

  const create = async () => {
    const name = title.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      // Force the access token to refresh before the insert, then re-fetch
      // the authenticated user from that fresh token, instead of trusting
      // the possibly-stale id already in React context. A long-idle tab can
      // leave supabase-js holding an access token that's already expired;
      // every request built from it gets rejected at the RLS layer before
      // Postgres ever compares auth.uid() to owner_id, surfacing as a raw
      // "new row violates row-level security policy" toast for any role.
      // refreshSession() is a no-op if the current token is still valid, so
      // this costs nothing on the common path.
      await supabase.auth.refreshSession();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const ownerId = authData.user?.id;
      if (authError || !ownerId) {
        toast.error("Your session has expired — please sign out and sign in again, then retry.");
        return;
      }

      const baseKey = slugKey(name);
      // Generate ids client-side and insert with Prefer: return=minimal (no
      // .select() chained) rather than relying on INSERT ... RETURNING. A
      // row freshly inserted in the current command isn't necessarily
      // visible yet to the SELECT-policy check Postgres runs to satisfy
      // RETURNING (a self-referential-lookup RLS gotcha, independent of how
      // permissive the INSERT policy itself is) — skipping RETURNING
      // altogether sidesteps that class of bug entirely instead of relying
      // on getting every RLS function's internals exactly right.
      const projectId = crypto.randomUUID();
      let error: { code?: string; message: string } | null = null;
      // Sequential suffixes (BRD2, BRD3, ...) first, since those read best;
      // after a handful of collisions (e.g. many boards whose titles all
      // reduce to the same short key) fall back to a random suffix so
      // creation can't get permanently stuck for a valid title.
      for (let attempt = 0; attempt < 20; attempt++) {
        const key = attempt === 0 ? baseKey
          : attempt < 5 ? `${baseKey}${attempt + 1}`
          : `${baseKey}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        const res = await supabase
          .from("projects")
          .insert({ id: projectId, key, name, owner_id: ownerId, visibility });
        error = res.error;
        if (!error || error.code !== "23505") break;
      }
      if (error) { toast.error(error.message || "Could not create board"); return; }

      // No default lists — a new board starts empty, same as Trello, and the
      // first list gets added via the board's own "Add a list" control.
      const boardId = crypto.randomUUID();
      const { error: boardError } = await supabase
        .from("task_boards")
        .insert({ id: boardId, project_id: projectId, name: "Main Board", position: 0 });
      if (boardError) { toast.error(boardError.message || "Board row could not be created"); return; }

      // Seed the same 6 unnamed labels Trello starts every new board with,
      // ready to rename/use immediately from the Labels popover.
      await supabase.from("task_labels").insert(
        DEFAULT_BOARD_LABEL_COLORS.map((color, i) => ({ board_id: boardId, name: "", color, position: i })),
      );

      toast.success("Board created");
      setOpen(false);
      reset();
      onCreated?.(projectId);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); reset(); }}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} aria-label="Create board" className={step === "menu" ? "w-56 p-1" : "w-80"}>
        {step === "menu" ? (
          <button
            type="button"
            onClick={() => setStep("form")}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-sm hover:bg-accent text-left"
          >
            <LayoutGrid className="h-4 w-4 text-muted-foreground" /> Create board
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between -mt-1 -mx-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setStep("menu")} aria-label="Back">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium">Create board</span>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setOpen(false); reset(); }} aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div>
              <Label>Board title *</Label>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={title.trim() ? "" : "border-destructive focus-visible:ring-destructive"}
              />
              {!title.trim() && <p className="text-xs text-muted-foreground mt-1">👋 Board title is required</p>}
            </div>
            <div>
              <Label>Visibility</Label>
              <Select value={visibility} onValueChange={(v) => setVisibility(v as Visibility)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(VISIBILITY_OPTIONS) as Visibility[]).map((key) => (
                    <SelectItem key={key} value={key}>{VISIBILITY_OPTIONS[key].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">{VISIBILITY_OPTIONS[visibility].description}</p>
            </div>
            <Button className="w-full" onClick={create} disabled={!title.trim() || creating}>Create</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
