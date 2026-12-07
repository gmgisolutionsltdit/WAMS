-- WhatsApp-style Community feature: a Community groups several separate
-- Groups under one umbrella, each Group has its own members and a simple
-- text message feed. "New community" -> "Manage community" (add/remove
-- community-level members) -> "Create group" under it -> "Add members" to
-- that group -> chat in the group.

CREATE TABLE IF NOT EXISTS public.communities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID NOT NULL,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_members (
  community_id UUID NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  added_by UUID,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id UUID NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_by UUID NOT NULL,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_group_members (
  group_id UUID NOT NULL REFERENCES public.community_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  added_by UUID,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_group_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.community_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_group_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_community_member(_user_id UUID, _community_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_members WHERE community_id = _community_id AND user_id = _user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_community_owner(_user_id UUID, _community_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_members WHERE community_id = _community_id AND user_id = _user_id AND role = 'owner'
  ) OR EXISTS (
    SELECT 1 FROM public.communities WHERE id = _community_id AND created_by = _user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(_user_id UUID, _group_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_group_members WHERE group_id = _group_id AND user_id = _user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_group(_user_id UUID, _group_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.community_groups g
    WHERE g.id = _group_id AND (public.is_community_owner(_user_id, g.community_id) OR g.created_by = _user_id)
  );
$$;

-- Communities: visible to its own members (or admin); any authenticated
-- user may create one (becomes its owner); only the owner/admin updates or
-- deletes it.
DROP POLICY IF EXISTS "View own communities" ON public.communities;
CREATE POLICY "View own communities" ON public.communities FOR SELECT TO authenticated USING (
  public.is_community_member(auth.uid(), id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Create communities" ON public.communities;
CREATE POLICY "Create communities" ON public.communities FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid()
);
DROP POLICY IF EXISTS "Owner manages community" ON public.communities;
CREATE POLICY "Owner manages community" ON public.communities FOR UPDATE TO authenticated USING (
  public.is_community_owner(auth.uid(), id) OR public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.is_community_owner(auth.uid(), id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Owner deletes community" ON public.communities;
CREATE POLICY "Owner deletes community" ON public.communities FOR DELETE TO authenticated USING (
  public.is_community_owner(auth.uid(), id) OR public.has_role(auth.uid(), 'admin')
);

-- Auto-add the creator as 'owner' — same pattern as add_project_owner_member.
CREATE OR REPLACE FUNCTION public.add_community_owner_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.community_members (community_id, user_id, role, added_by)
  VALUES (NEW.id, NEW.created_by, 'owner', NEW.created_by)
  ON CONFLICT (community_id, user_id) DO UPDATE SET role = 'owner';
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_community_owner_member ON public.communities;
CREATE TRIGGER trg_community_owner_member AFTER INSERT ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.add_community_owner_member();

-- Community members ("Manage community" -> add/remove participants).
DROP POLICY IF EXISTS "View community members" ON public.community_members;
CREATE POLICY "View community members" ON public.community_members FOR SELECT TO authenticated USING (
  public.is_community_member(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Owner manages community members" ON public.community_members;
CREATE POLICY "Owner manages community members" ON public.community_members FOR ALL TO authenticated USING (
  public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
);
-- A member may remove themself (leave).
DROP POLICY IF EXISTS "Leave community" ON public.community_members;
CREATE POLICY "Leave community" ON public.community_members FOR DELETE TO authenticated USING (
  user_id = auth.uid()
);

-- Groups under a community ("Create group" -> visible to community members,
-- created/managed by the community owner or admin).
DROP POLICY IF EXISTS "View community groups" ON public.community_groups;
CREATE POLICY "View community groups" ON public.community_groups FOR SELECT TO authenticated USING (
  public.is_community_member(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Owner creates groups" ON public.community_groups;
CREATE POLICY "Owner creates groups" ON public.community_groups FOR INSERT TO authenticated WITH CHECK (
  created_by = auth.uid()
  AND (public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin'))
);
DROP POLICY IF EXISTS "Owner manages groups" ON public.community_groups;
CREATE POLICY "Owner manages groups" ON public.community_groups FOR UPDATE TO authenticated USING (
  public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Owner deletes groups" ON public.community_groups;
CREATE POLICY "Owner deletes groups" ON public.community_groups FOR DELETE TO authenticated USING (
  public.is_community_owner(auth.uid(), community_id) OR public.has_role(auth.uid(), 'admin')
);

-- Group members ("Add members" under a specific group).
DROP POLICY IF EXISTS "View group members" ON public.community_group_members;
CREATE POLICY "View group members" ON public.community_group_members FOR SELECT TO authenticated USING (
  public.is_group_member(auth.uid(), group_id) OR public.can_manage_group(auth.uid(), group_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Manager manages group members" ON public.community_group_members;
CREATE POLICY "Manager manages group members" ON public.community_group_members FOR ALL TO authenticated USING (
  public.can_manage_group(auth.uid(), group_id) OR public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.can_manage_group(auth.uid(), group_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Leave group" ON public.community_group_members;
CREATE POLICY "Leave group" ON public.community_group_members FOR DELETE TO authenticated USING (
  user_id = auth.uid()
);

-- Group chat — a simple text feed, visible/postable only to that group's
-- own members.
DROP POLICY IF EXISTS "View group messages" ON public.community_group_messages;
CREATE POLICY "View group messages" ON public.community_group_messages FOR SELECT TO authenticated USING (
  public.is_group_member(auth.uid(), group_id) OR public.has_role(auth.uid(), 'admin')
);
DROP POLICY IF EXISTS "Post group messages" ON public.community_group_messages;
CREATE POLICY "Post group messages" ON public.community_group_messages FOR INSERT TO authenticated WITH CHECK (
  user_id = auth.uid() AND public.is_group_member(auth.uid(), group_id)
);
DROP POLICY IF EXISTS "Delete own group message" ON public.community_group_messages;
CREATE POLICY "Delete own group message" ON public.community_group_messages FOR DELETE TO authenticated USING (
  user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')
);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_groups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_group_members TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.community_group_messages TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'communities','community_members','community_groups','community_group_members','community_group_messages'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END$$;
