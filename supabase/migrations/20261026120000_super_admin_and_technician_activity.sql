-- Super Admin role + append-only technician activity log.
-- Does NOT change get_my_role() — Flutter and CMMS admin RLS stay stable.

-- ═══ 1. admin_users.is_super_admin ═══
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.admin_users.is_super_admin IS
  'Platform Super Admin. Independent of get_my_role(); only this flag gates the Super Admin portal and forensic activity feed.';

-- ═══ 2. is_super_admin() ═══
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users a
    JOIN auth.users au ON lower(au.email) = lower(a.email)
    LEFT JOIN public.users u ON u.id = au.id::text
    WHERE au.id = auth.uid()
      AND a.is_super_admin = true
      AND COALESCE(u."isActive", true) = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- ═══ 3. get_admin_by_email also returns is_super_admin ═══
DROP FUNCTION IF EXISTS public.get_admin_by_email(text);

CREATE FUNCTION public.get_admin_by_email(p_email text)
RETURNS TABLE(is_admin boolean, is_manager boolean, is_super_admin boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF public.get_my_role() IN ('admin', 'manager')
    OR lower(trim(p_email)) = lower(coalesce(public.get_my_email(), ''))
  THEN
    RETURN QUERY
    SELECT a.is_admin, a.is_manager, a.is_super_admin
    FROM public.admin_users a
    WHERE lower(a.email) = lower(trim(p_email))
    LIMIT 1;
  ELSE
    RAISE EXCEPTION 'Forbidden';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_by_email(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_by_email(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_admin_by_email(text) TO authenticated;

-- ═══ 4. Only a Super Admin may flip is_super_admin ═══
CREATE OR REPLACE FUNCTION public.protect_super_admin_flag()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.is_super_admin IS DISTINCT FROM NEW.is_super_admin
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: only a Super Admin can grant or revoke Super Admin';
  END IF;
  IF TG_OP = 'INSERT'
     AND NEW.is_super_admin = true
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: only a Super Admin can grant Super Admin';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_super_admin_flag ON public.admin_users;
CREATE TRIGGER protect_super_admin_flag
  BEFORE INSERT OR UPDATE ON public.admin_users
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_super_admin_flag();

CREATE OR REPLACE FUNCTION public.set_super_admin(p_email text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required';
  END IF;
  IF p_email IS NULL OR trim(p_email) = '' THEN
    RAISE EXCEPTION 'Email is required';
  END IF;

  INSERT INTO public.admin_users (email, is_admin, is_manager, is_super_admin, updated_at)
  VALUES (lower(trim(p_email)), true, true, COALESCE(p_enabled, false), now())
  ON CONFLICT (email) DO UPDATE
    SET is_super_admin = EXCLUDED.is_super_admin,
        is_admin = true,
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_super_admin(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_super_admin(text, boolean) TO authenticated;

-- ═══ 5. technician_activity_events ═══
CREATE TABLE IF NOT EXISTS public.technician_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  client_occurred_at timestamptz,
  actor_user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  company_id text,
  work_order_id text,
  event_type text NOT NULL,
  entity_type text,
  entity_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  client jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS technician_activity_events_actor_occurred_idx
  ON public.technician_activity_events (actor_user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS technician_activity_events_type_occurred_idx
  ON public.technician_activity_events (event_type, occurred_at DESC);

CREATE INDEX IF NOT EXISTS technician_activity_events_wo_idx
  ON public.technician_activity_events (work_order_id, occurred_at DESC)
  WHERE work_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS technician_activity_events_idempotency_uidx
  ON public.technician_activity_events (
    actor_user_id,
    event_type,
    COALESCE(entity_id, ''),
    (client->>'idempotency_key')
  )
  WHERE NULLIF(client->>'idempotency_key', '') IS NOT NULL;

COMMENT ON TABLE public.technician_activity_events IS
  'Append-only technician mobile activity. Super Admin SELECT only; technicians INSERT own rows.';

ALTER TABLE public.technician_activity_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Technicians insert own activity events" ON public.technician_activity_events;
CREATE POLICY "Technicians insert own activity events"
  ON public.technician_activity_events
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_user_id = auth.uid()::text
    AND public.get_my_role() = 'technician'
  );

DROP POLICY IF EXISTS "Super admins read activity events" ON public.technician_activity_events;
CREATE POLICY "Super admins read activity events"
  ON public.technician_activity_events
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

REVOKE ALL ON public.technician_activity_events FROM PUBLIC;
REVOKE ALL ON public.technician_activity_events FROM anon;
GRANT SELECT, INSERT ON public.technician_activity_events TO authenticated;

-- ═══ 6. list_technician_activity (Super Admin only) ═══
CREATE OR REPLACE FUNCTION public.list_technician_activity(
  p_actor_user_id text DEFAULT NULL,
  p_company_id text DEFAULT NULL,
  p_event_type text DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_work_order_id text DEFAULT NULL,
  p_since timestamptz DEFAULT NULL,
  p_until timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS SETOF public.technician_activity_events
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super Admin required';
  END IF;

  RETURN QUERY
  SELECT e.*
  FROM public.technician_activity_events e
  WHERE (p_actor_user_id IS NULL OR e.actor_user_id = p_actor_user_id)
    AND (p_company_id IS NULL OR e.company_id = p_company_id)
    AND (p_event_type IS NULL OR e.event_type = p_event_type)
    AND (p_entity_type IS NULL OR e.entity_type = p_entity_type)
    AND (p_work_order_id IS NULL OR e.work_order_id = p_work_order_id)
    AND (p_since IS NULL OR e.occurred_at >= p_since)
    AND (p_until IS NULL OR e.occurred_at <= p_until)
  ORDER BY e.occurred_at DESC, e.id DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 500))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
END;
$$;

REVOKE ALL ON FUNCTION public.list_technician_activity(
  text, text, text, text, text, timestamptz, timestamptz, integer, integer
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_technician_activity(
  text, text, text, text, text, timestamptz, timestamptz, integer, integer
) TO authenticated;

-- ═══ 7. Realtime ═══
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'technician_activity_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.technician_activity_events;
  END IF;
END $$;

ALTER TABLE public.technician_activity_events REPLICA IDENTITY FULL;

-- ═══ 8. Seed first Super Admin (bootstrap email) ═══
-- Trigger would block this for a non-super-admin session; disable for seed only.
ALTER TABLE public.admin_users DISABLE TRIGGER protect_super_admin_flag;

INSERT INTO public.admin_users (email, is_admin, is_manager, is_super_admin, updated_at)
VALUES ('beelectric@q-auto.com', true, true, true, now())
ON CONFLICT (email) DO UPDATE
  SET is_super_admin = true,
      is_admin = true,
      is_manager = true,
      updated_at = now();

ALTER TABLE public.admin_users ENABLE TRIGGER protect_super_admin_flag;
