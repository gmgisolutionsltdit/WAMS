import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Users, Settings, Hash, Send, Trash2, X } from "lucide-react";
import { EmployeePicker } from "@/components/EmployeePicker";
import { useRealtimeSubscription } from "@/hooks/useRealtimeSubscription";
import { formatDistanceToNow } from "date-fns";

type Community = { id: string; name: string; description: string | null; created_by: string };
type CommunityMember = { community_id: string; user_id: string; role: "owner" | "member" };
type Group = { id: string; community_id: string; name: string; created_by: string };
type GroupMember = { group_id: string; user_id: string };
type Message = { id: string; group_id: string; user_id: string; body: string; created_at: string };
type Profile = { id: string; full_name: string | null; email: string | null; photo_url: string | null };

const Community = () => {
  const { user } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityMembers, setCommunityMembers] = useState<CommunityMember[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);

  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const [newCommunityOpen, setNewCommunityOpen] = useState(false);
  const [newCommunityName, setNewCommunityName] = useState("");
  const [newCommunityDesc, setNewCommunityDesc] = useState("");

  const [manageOpen, setManageOpen] = useState(false);
  const [addMemberId, setAddMemberId] = useState<string | null>(null);

  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [addGroupMemberOpen, setAddGroupMemberOpen] = useState(false);
  const [addGroupMemberId, setAddGroupMemberId] = useState<string | null>(null);

  const [newMessage, setNewMessage] = useState("");

  const fetchAll = async () => {
    const [{ data: pf }, { data: comms }, { data: cm }, { data: grps }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email, photo_url"),
      supabase.from("communities" as any).select("*").eq("archived", false).order("name"),
      supabase.from("community_members" as any).select("*"),
      supabase.from("community_groups" as any).select("*").eq("archived", false).order("name"),
    ]);
    setProfiles((pf || []) as Profile[]);
    setCommunities((comms || []) as unknown as Community[]);
    setCommunityMembers((cm || []) as unknown as CommunityMember[]);
    setGroups((grps || []) as unknown as Group[]);
  };

  useEffect(() => { fetchAll(); }, []);
  useRealtimeSubscription("communities", fetchAll, "community-list");
  useRealtimeSubscription("community_members", fetchAll, "community-members");
  useRealtimeSubscription("community_groups", fetchAll, "community-groups");

  const myCommunities = useMemo(
    () => communities.filter((c) => communityMembers.some((m) => m.community_id === c.id && m.user_id === user?.id)),
    [communities, communityMembers, user],
  );

  const selectedCommunity = myCommunities.find((c) => c.id === selectedCommunityId) || null;
  const thisCommunityMembers = communityMembers.filter((m) => m.community_id === selectedCommunityId);
  const isOwner = thisCommunityMembers.some((m) => m.user_id === user?.id && m.role === "owner");
  const communityGroups = groups.filter((g) => g.community_id === selectedCommunityId);
  const selectedGroup = communityGroups.find((g) => g.id === selectedGroupId) || null;

  const profileFor = (id: string) => profiles.find((p) => p.id === id) || null;

  const fetchGroupDetail = async (groupId: string) => {
    const [{ data: gm }, { data: msgs }] = await Promise.all([
      supabase.from("community_group_members" as any).select("*").eq("group_id", groupId),
      supabase.from("community_group_messages" as any).select("*").eq("group_id", groupId).order("created_at"),
    ]);
    setGroupMembers((gm || []) as unknown as GroupMember[]);
    setMessages((msgs || []) as unknown as Message[]);
  };

  useEffect(() => {
    if (!selectedGroupId) { setGroupMembers([]); setMessages([]); return; }
    fetchGroupDetail(selectedGroupId);
  }, [selectedGroupId]);

  useRealtimeSubscription("community_group_members", () => { if (selectedGroupId) fetchGroupDetail(selectedGroupId); }, "group-members");
  useRealtimeSubscription("community_group_messages", () => { if (selectedGroupId) fetchGroupDetail(selectedGroupId); }, "group-messages");

  const createCommunity = async () => {
    const name = newCommunityName.trim();
    if (!name || !user) return;
    const { error } = await supabase.from("communities" as any).insert({
      name, description: newCommunityDesc.trim() || null, created_by: user.id,
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Community created");
    setNewCommunityOpen(false);
    setNewCommunityName("");
    setNewCommunityDesc("");
    fetchAll();
  };

  const addCommunityMember = async (userId: string | null) => {
    if (!userId || !selectedCommunityId || !user) return;
    const { error } = await supabase.from("community_members" as any).insert({
      community_id: selectedCommunityId, user_id: userId, added_by: user.id,
    });
    if (error) { toast.error(error.message); return; }
    setAddMemberId(null);
    fetchAll();
  };

  const removeCommunityMember = async (userId: string) => {
    if (!selectedCommunityId) return;
    const { error } = await supabase.from("community_members" as any).delete().eq("community_id", selectedCommunityId).eq("user_id", userId);
    if (error) { toast.error(error.message); return; }
    fetchAll();
  };

  const createGroup = async () => {
    const name = newGroupName.trim();
    if (!name || !selectedCommunityId || !user) return;
    const { data, error } = await supabase.from("community_groups" as any).insert({
      community_id: selectedCommunityId, name, created_by: user.id,
    }).select().single();
    if (error) { toast.error(error.message); return; }
    // Creator joins their own new group automatically.
    await supabase.from("community_group_members" as any).insert({ group_id: (data as any).id, user_id: user.id, added_by: user.id });
    toast.success("Group created");
    setNewGroupOpen(false);
    setNewGroupName("");
    fetchAll();
  };

  const addGroupMember = async (userId: string | null) => {
    if (!userId || !selectedGroupId || !user) return;
    const { error } = await supabase.from("community_group_members" as any).insert({
      group_id: selectedGroupId, user_id: userId, added_by: user.id,
    });
    if (error) { toast.error(error.message); return; }
    setAddGroupMemberId(null);
    fetchGroupDetail(selectedGroupId);
  };

  const removeGroupMember = async (userId: string) => {
    if (!selectedGroupId) return;
    const { error } = await supabase.from("community_group_members" as any).delete().eq("group_id", selectedGroupId).eq("user_id", userId);
    if (error) { toast.error(error.message); return; }
    fetchGroupDetail(selectedGroupId);
  };

  const sendMessage = async () => {
    const body = newMessage.trim();
    if (!body || !selectedGroupId || !user) return;
    setNewMessage("");
    const { error } = await supabase.from("community_group_messages" as any).insert({
      group_id: selectedGroupId, user_id: user.id, body,
    });
    if (error) { toast.error(error.message); return; }
    fetchGroupDetail(selectedGroupId);
  };

  const deleteMessage = async (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    const { error } = await supabase.from("community_group_messages" as any).delete().eq("id", id);
    if (error) { toast.error(error.message); if (selectedGroupId) fetchGroupDetail(selectedGroupId); }
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] gap-4">
      {/* Communities */}
      <div className="w-56 shrink-0 border rounded-lg flex flex-col">
        <div className="p-3 border-b flex items-center justify-between">
          <h3 className="font-semibold text-sm">Communities</h3>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setNewCommunityOpen(true)} aria-label="New community">
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {myCommunities.length === 0 ? (
            <p className="text-xs text-muted-foreground p-3 text-center">No communities yet</p>
          ) : (
            myCommunities.map((c) => (
              <button
                key={c.id}
                onClick={() => { setSelectedCommunityId(c.id); setSelectedGroupId(null); }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-accent ${selectedCommunityId === c.id ? "bg-accent font-medium" : ""}`}
              >
                {c.name}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Groups */}
      {selectedCommunity && (
        <div className="w-56 shrink-0 border rounded-lg flex flex-col">
          <div className="p-3 border-b">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm truncate">{selectedCommunity.name}</h3>
              {isOwner && (
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setManageOpen(true)} aria-label="Manage community">
                  <Settings className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">{thisCommunityMembers.length} members</p>
          </div>
          <div className="flex-1 overflow-y-auto">
            {communityGroups.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedGroupId(g.id)}
                className={`w-full text-left px-3 py-2 text-sm flex items-center gap-1.5 hover:bg-accent ${selectedGroupId === g.id ? "bg-accent font-medium" : ""}`}
              >
                <Hash className="h-3.5 w-3.5 text-muted-foreground shrink-0" /> <span className="truncate">{g.name}</span>
              </button>
            ))}
          </div>
          {isOwner && (
            <div className="p-2 border-t">
              <Button size="sm" variant="outline" className="w-full" onClick={() => setNewGroupOpen(true)}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Create group
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Group chat */}
      <div className="flex-1 border rounded-lg flex flex-col min-w-0">
        {!selectedGroup ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            {selectedCommunity ? "Select a group" : "Select or create a community"}
          </div>
        ) : (
          <>
            <div className="p-3 border-b flex items-center justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <Hash className="h-4 w-4 text-muted-foreground shrink-0" />
                <h3 className="font-semibold text-sm truncate">{selectedGroup.name}</h3>
              </div>
              {isOwner && (
                <Button size="sm" variant="outline" onClick={() => setAddGroupMemberOpen(true)}>
                  <Users className="h-3.5 w-3.5 mr-1" /> Add members ({groupMembers.length})
                </Button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {messages.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No messages yet</p>
              ) : (
                messages.map((m) => {
                  const p = profileFor(m.user_id);
                  const mine = m.user_id === user?.id;
                  return (
                    <div key={m.id} className="group flex items-start gap-2">
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarImage src={p?.photo_url || undefined} />
                        <AvatarFallback className="text-[10px]">{(p?.full_name || p?.email || "?")[0]}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium">{p?.full_name || p?.email || "Unknown"}</span>
                          <span className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(m.created_at), { addSuffix: true })}</span>
                        </div>
                        <p className="text-sm break-words">{m.body}</p>
                      </div>
                      {mine && (
                        <button onClick={() => deleteMessage(m.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive shrink-0">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="p-3 border-t flex items-center gap-2">
              <Input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") sendMessage(); }}
                placeholder="Write a message..."
              />
              <Button size="icon" onClick={sendMessage} disabled={!newMessage.trim()} aria-label="Send">
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </div>

      {/* New community dialog */}
      <Dialog open={newCommunityOpen} onOpenChange={setNewCommunityOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New community</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Name</Label><Input value={newCommunityName} onChange={(e) => setNewCommunityName(e.target.value)} /></div>
            <div><Label>Description</Label><Textarea value={newCommunityDesc} onChange={(e) => setNewCommunityDesc(e.target.value)} /></div>
          </div>
          <DialogFooter><Button onClick={createCommunity} disabled={!newCommunityName.trim()}>Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage community dialog */}
      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Manage community</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Add a member</Label>
                <EmployeePicker value={addMemberId} onChange={setAddMemberId} placeholder="Select employee" />
              </div>
              <Button onClick={() => addCommunityMember(addMemberId)} disabled={!addMemberId}>Add</Button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {thisCommunityMembers.map((m) => {
                const p = profileFor(m.user_id);
                return (
                  <div key={m.user_id} className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-accent">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar className="h-6 w-6">
                        <AvatarImage src={p?.photo_url || undefined} />
                        <AvatarFallback className="text-[10px]">{(p?.full_name || p?.email || "?")[0]}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm truncate">{p?.full_name || p?.email}</span>
                      {m.role === "owner" && <Badge variant="outline" className="text-[10px]">Owner</Badge>}
                    </div>
                    {m.role !== "owner" && (
                      <button onClick={() => removeCommunityMember(m.user_id)} className="text-muted-foreground hover:text-destructive">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New group dialog */}
      <Dialog open={newGroupOpen} onOpenChange={setNewGroupOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create group</DialogTitle></DialogHeader>
          <div><Label>Name</Label><Input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} /></div>
          <DialogFooter><Button onClick={createGroup} disabled={!newGroupName.trim()}>Create</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add group member dialog */}
      <Dialog open={addGroupMemberOpen} onOpenChange={setAddGroupMemberOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add members to {selectedGroup?.name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Add from community members</Label>
                <EmployeePicker
                  value={addGroupMemberId}
                  onChange={setAddGroupMemberId}
                  placeholder="Select employee"
                  restrictToIds={thisCommunityMembers.map((m) => m.user_id)}
                />
              </div>
              <Button onClick={() => addGroupMember(addGroupMemberId)} disabled={!addGroupMemberId}>Add</Button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {groupMembers.map((m) => {
                const p = profileFor(m.user_id);
                return (
                  <div key={m.user_id} className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-accent">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar className="h-6 w-6">
                        <AvatarImage src={p?.photo_url || undefined} />
                        <AvatarFallback className="text-[10px]">{(p?.full_name || p?.email || "?")[0]}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm truncate">{p?.full_name || p?.email}</span>
                    </div>
                    <button onClick={() => removeGroupMember(m.user_id)} className="text-muted-foreground hover:text-destructive">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Community;
