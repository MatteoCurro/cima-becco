-- Cima Becco — Migration 2: salvati privati per account (28/11/2026)
-- Il client esistente src/lib/saved.ts usa la tabella saved_items.
-- Mai assimilare preferiti personali a route/community dell'Atlante.
CREATE TABLE public.saved_items (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('route','place')),
  slug text NOT NULL CHECK (char_length(slug) BETWEEN 1 AND 160),
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,kind,slug)
);

ALTER TABLE public.saved_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.saved_items TO authenticated;
GRANT INSERT (user_id,kind,slug) ON public.saved_items TO authenticated;
GRANT DELETE ON public.saved_items TO authenticated;

CREATE POLICY saved_items_read_own ON public.saved_items FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY saved_items_insert_own ON public.saved_items FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY saved_items_delete_own ON public.saved_items FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);
-- Non c'è UPDATE né lettura anonima: un preferito è solo proprio.
