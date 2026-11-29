import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link2, Paperclip, MoreHorizontal, Trash2, ExternalLink, Upload, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type TaskAttachment = {
  id: string;
  kind: "link" | "file";
  url: string;
  name: string | null;
  created_at: string;
};

const fileExt = (nameOrUrl: string) => {
  const m = /\.([a-zA-Z0-9]+)(?:\?|#|$)/.exec(nameOrUrl);
  return m ? m[1].toUpperCase() : "FILE";
};

interface AddProps {
  onAddLink: (url: string, name: string) => void;
  onAddFile: (file: File) => Promise<void>;
  trigger: React.ReactNode;
}

/** The quick-add row's "Attachment" button — Trello's own popover for
 * pasting a link or uploading a file (any format). */
export const AddAttachmentPopover = ({ onAddLink, onAddFile, trigger }: AddProps) => {
  const [open, setOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const submitLink = () => {
    const url = linkUrl.trim();
    if (!url) return;
    onAddLink(/^https?:\/\//i.test(url) ? url : `https://${url}`, linkName.trim() || url);
    setLinkUrl("");
    setLinkName("");
    setOpen(false);
  };

  const pickFile = () => fileInputRef.current?.click();

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      await onAddFile(file);
      setOpen(false);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-72 space-y-3" align="start">
        <p className="text-sm font-semibold text-center">Attach</p>
        <input ref={fileInputRef} type="file" className="hidden" onChange={handleFile} />
        <Button variant="outline" className="w-full" size="sm" onClick={pickFile} disabled={uploading}>
          {uploading ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <Upload className="h-3.5 w-3.5 mr-2" />}
          Upload a file
        </Button>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Paste a link</Label>
          <Input
            autoFocus
            placeholder="https://example.com"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitLink()}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Display text (optional)</Label>
          <Input
            placeholder="Link name"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitLink()}
          />
        </div>
        <Button className="w-full" size="sm" onClick={submitLink} disabled={!linkUrl.trim()}>
          <Link2 className="h-3.5 w-3.5 mr-2" /> Insert
        </Button>
      </PopoverContent>
    </Popover>
  );
};

interface ListProps {
  attachments: TaskAttachment[];
  onAddLink: (url: string, name: string) => void;
  onAddFile: (file: File) => Promise<void>;
  onDelete: (id: string) => void;
}

/** Trello's "Attachments" section — shown once a card has at least one,
 * grouped Links / Files, each with its own remove control. */
export const TaskAttachmentsList = ({ attachments, onAddLink, onAddFile, onDelete }: ListProps) => {
  const links = attachments.filter((a) => a.kind === "link");
  const files = attachments.filter((a) => a.kind === "file");
  if (attachments.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" /> Attachments</Label>
        <AddAttachmentPopover
          onAddLink={onAddLink}
          onAddFile={onAddFile}
          trigger={<Button variant="outline" size="sm" className="h-7 text-xs">Add</Button>}
        />
      </div>

      {links.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Links</p>
          {links.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
              <Link2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <a href={a.url} target="_blank" rel="noreferrer" className="flex-1 min-w-0 truncate text-primary hover:underline">
                {a.name || a.url}
              </a>
              <AttachmentMenu onDelete={() => onDelete(a.id)} />
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Files</p>
          {files.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm">
              <span className={cn("shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground")}>
                {fileExt(a.name || a.url)}
              </span>
              <span className="flex-1 min-w-0 truncate">{a.name || a.url}</span>
              <a href={a.url} target="_blank" rel="noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Open file">
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <AttachmentMenu onDelete={() => onDelete(a.id)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const AttachmentMenu = ({ onDelete }: { onDelete: () => void }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className="shrink-0 p-0.5 rounded hover:bg-muted text-muted-foreground" aria-label="Attachment menu">
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive">
        <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
