import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type MemberOption = { id: string; full_name: string | null; email: string | null; photo_url: string | null };

interface Props {
  /** Board members only — a card's own assignees are drawn from whoever
   * already has access to this board (project_members), not every
   * employee in the company. */
  members: MemberOption[];
  selectedIds: string[];
  onToggle: (userId: string) => void;
  className?: string;
}

/** Trello-style multi-select card "Members" picker — a checkbox list
 * instead of a single-value dropdown, since a card can be assigned to more
 * than one person (each gets the card's own due-date reminder). */
export const TaskAssigneesPopover = ({ members, selectedIds, onToggle, className }: Props) => {
  const [open, setOpen] = useState(false);
  const selected = members.filter((m) => selectedIds.includes(m.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between font-normal", className)}
        >
          {selected.length > 0 ? (
            <span className="flex items-center -space-x-1.5 overflow-hidden">
              {selected.slice(0, 4).map((m) => (
                <Avatar key={m.id} className="h-5 w-5 border border-background">
                  <AvatarImage src={m.photo_url || undefined} />
                  <AvatarFallback className="text-[9px]">{(m.full_name || m.email || "?")[0]}</AvatarFallback>
                </Avatar>
              ))}
              {selected.length > 4 && <span className="text-xs text-muted-foreground pl-2">+{selected.length - 4}</span>}
            </span>
          ) : (
            <span className="text-muted-foreground">Unassigned</span>
          )}
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1" align="start">
        <div className="max-h-64 overflow-y-auto">
          {members.length === 0 ? (
            <p className="text-xs text-muted-foreground px-2 py-3 text-center">No board members yet</p>
          ) : (
            members.map((m) => {
              const checked = selectedIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onToggle(m.id)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-sm text-sm hover:bg-accent text-left"
                >
                  <Checkbox checked={checked} className="pointer-events-none" />
                  <Avatar className="h-5 w-5">
                    <AvatarImage src={m.photo_url || undefined} />
                    <AvatarFallback className="text-[9px]">{(m.full_name || m.email || "?")[0]}</AvatarFallback>
                  </Avatar>
                  <span className="truncate flex-1">{m.full_name || m.email}</span>
                  {checked && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default TaskAssigneesPopover;
