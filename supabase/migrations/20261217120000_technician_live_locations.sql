-- Live technician locations for the Super Admin map.
--
-- One row per technician holding their latest position only (no history).
-- Technicians write through two SECURITY DEFINER functions:
--   report_technician_location(...)  while on shift
--   end_technician_shift()           when the shift ends or they log out
-- Ending a shift clears the coordinates, so no off-duty position is kept.
-- Only Super Admins can read. The table is published to Supabase Realtime
-- so the Super Admin map receives updates live.
--
-- Depends on: public.is_super_admin() (20261026120000), public.get_my_role().

-- ═══ 1. Table ═══
CREATE TABLE IF NOT EXISTS public.technician_locations (
  technician_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  company_id text,
  latitude double precision CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  accuracy_m real CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  heading_deg real CHECK (heading_deg IS NULL OR (heading_deg >= 0 AND heading_deg < 360)),
  speed_mps real CHECK (speed_mps IS NULL OR speed_mps >= 0),
  is_mocked boolean NOT NULL DEFAULT false,
  on_duty boolean NOT NULL DEFAULT true,
  shift_started_at timestamptz,
  shift_ended_at timestamptz,
  recorded_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  client jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT technician_locations_position_when_on_duty CHECK (
    NOT on_duty OR (latitude IS NOT NULL AND longitude IS NOT NULL)
  )
);

COMMENT ON TABLE public.technician_locations IS
  'Latest position per technician while on shift. Written only via report_technician_location / end_technician_shift; Super Admin SELECT only.';
COMMENT ON COLUMN public.technician_locations.recorded_at IS
  'When the device took the fix (clamped to the server clock).';
COMMENT ON COLUMN public.technician_locations.received_at IS
  'When the server stored the fix.';
COMMENT ON COLUMN public.technician_locations.is_mocked IS
  'Device reported a mock/fake GPS provider (Android).';

-- ═══ 2. RLS: Super Admins read; nobody writes directly ═══
ALTER TABLE public.technician_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins read technician locations" ON public.technician_locations;
CREATE POLICY "Super admins read technician locations"
  ON public.technician_locations
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

REVOKE ALL ON public.technician_locations FROM PUBLIC;
REVOKE ALL ON public.technician_locations FROM anon;
REVOKE ALL ON public.technician_locations FROM authenticated;
GRANT SELECT ON public.technician_locations TO authenticated;

-- ═══ 3. report_technician_location (technicians, own row only) ═══
-- Returns true when the fix was stored, false when it was ignored
-- (out of order, too old, too inaccurate, or arriving too fast).
CREATE OR REPLACE FUNCTION public.report_technician_location(
  p_latitude double precision,
  p_longitude double precision,
  p_recorded_at timestamptz,
  p_accuracy_m real DEFAULT NULL,
  p_heading_deg real DEFAULT NULL,
  p_speed_mps real DEFAULT NULL,
  p_is_mocked boolean DEFAULT false,
  p_shift_started_at timestamptz DEFAULT NULL,
  p_client jsonb DEFAULT '{}'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_uid text;
  v_company text;
  v_recorded timestamptz;
  v_shift_started timestamptz;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF public.get_my_role() IS DISTINCT FROM 'technician' THEN
    RAISE EXCEPTION 'Forbidden: technicians only';
  END IF;
  IF p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude NOT BETWEEN -90 AND 90
     OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Invalid coordinates';
  END IF;
  IF p_recorded_at IS NULL THEN
    RAISE EXCEPTION 'p_recorded_at is required';
  END IF;

  v_uid := auth.uid()::text;
  -- Devices whose clock runs ahead must not push recorded_at into the future.
  v_recorded := LEAST(p_recorded_at, now());
  v_shift_started := LEAST(COALESCE(p_shift_started_at, now()), now());

  IF v_recorded < now() - interval '12 hours' THEN
    RETURN false;
  END IF;
  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > 500 THEN
    RETURN false;
  END IF;

  SELECT u."companyId" INTO v_company
  FROM public.users u
  WHERE u.id = v_uid;

  INSERT INTO public.technician_locations AS t (
    technician_id, company_id, latitude, longitude, accuracy_m, heading_deg,
    speed_mps, is_mocked, on_duty, shift_started_at, shift_ended_at,
    recorded_at, received_at, client
  ) VALUES (
    v_uid,
    v_company,
    p_latitude,
    p_longitude,
    CASE WHEN p_accuracy_m >= 0 THEN p_accuracy_m END,
    CASE WHEN p_heading_deg >= 0 AND p_heading_deg < 360 THEN p_heading_deg END,
    CASE WHEN p_speed_mps >= 0 THEN p_speed_mps END,
    COALESCE(p_is_mocked, false),
    true,
    v_shift_started,
    NULL,
    v_recorded,
    now(),
    COALESCE(p_client, '{}'::jsonb)
  )
  ON CONFLICT (technician_id) DO UPDATE SET
    company_id = EXCLUDED.company_id,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    accuracy_m = EXCLUDED.accuracy_m,
    heading_deg = EXCLUDED.heading_deg,
    speed_mps = EXCLUDED.speed_mps,
    is_mocked = EXCLUDED.is_mocked,
    on_duty = true,
    shift_started_at = EXCLUDED.shift_started_at,
    shift_ended_at = NULL,
    recorded_at = EXCLUDED.recorded_at,
    received_at = now(),
    client = EXCLUDED.client
  WHERE
    -- Newest fix wins; late offline fixes never move the marker backwards.
    t.recorded_at <= EXCLUDED.recorded_at
    -- A fix taken before the last shift ended must not reopen that shift.
    AND (t.on_duty OR t.shift_ended_at IS NULL OR t.shift_ended_at < EXCLUDED.recorded_at)
    -- Basic flood guard while on shift (the app sends about once a minute).
    AND (NOT t.on_duty OR t.received_at <= now() - interval '5 seconds');

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.report_technician_location(
  double precision, double precision, timestamptz, real, real, real, boolean, timestamptz, jsonb
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.report_technician_location(
  double precision, double precision, timestamptz, real, real, real, boolean, timestamptz, jsonb
) FROM anon;
GRANT EXECUTE ON FUNCTION public.report_technician_location(
  double precision, double precision, timestamptz, real, real, real, boolean, timestamptz, jsonb
) TO authenticated;

-- ═══ 4. end_technician_shift (own row; works even if the account was deactivated) ═══
CREATE OR REPLACE FUNCTION public.end_technician_shift()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.technician_locations
  SET on_duty = false,
      shift_ended_at = now(),
      received_at = now(),
      latitude = NULL,
      longitude = NULL,
      accuracy_m = NULL,
      heading_deg = NULL,
      speed_mps = NULL
  WHERE technician_id = auth.uid()::text
    AND on_duty;
END;
$$;

REVOKE ALL ON FUNCTION public.end_technician_shift() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.end_technician_shift() FROM anon;
GRANT EXECUTE ON FUNCTION public.end_technician_shift() TO authenticated;

-- ═══ 5. Realtime (Super Admin map) ═══
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'technician_locations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.technician_locations;
  END IF;
END $$;
